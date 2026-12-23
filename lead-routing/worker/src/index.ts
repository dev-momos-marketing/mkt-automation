// Momos lead routing Worker.
// 1. Spam check and region in microseconds, then a fast Claude call decides ICP fit (max 3s).
// 2. Answers the Framer form: the AE's calendar, unless the lead is spam or a confident not-fit
//    (NOT_FIT_URL).
// 3. Optional: if ZAPIER_HOOK_URL is set, Claude researches the lead after answering and
//    the result goes to Zapier (Salesforce + Slack).
// 4. Beacon posts each demo request to INBOUND_SLACK_CHANNEL itself, after the research, so no
//    lead depends on Zapier's filter to be seen. Daily at 01:00 UTC: a health alert and the
//    turned-away roll-up. See inbound.ts.
// 5. Every 30 minutes (cron in wrangler.toml): new Salesforce leads that reps added by hand go
//    to SLACK_CHANNEL through Beacon. See notify.ts.
// 6. POST /slack/events: answers @Beacon questions in Slack threads. See ask.ts.
// 7. POST /booked: the booking Zap reports each Google Calendar booking, so the lead's Slack post
//    says whether they really booked. The 5-minute cron flags leads not booked after 24 hours.
//    See booking.ts.
// 9. Leads with no calendar (personal email, 1-5 locations): Beacon emails them one question, reads
//    the reply with Claude, and sends the AE's calendar link if they qualify. POST /email/inbound
//    takes the replies from Resend. See followup.ts.
// 10. Existing customers: a daily list from Salesforce. A request from one gets the "already a
//    customer" popup and Beacon tags their account manager. See customers.ts.
import { biggerBucket, guessRegion, instantRoute, locationBucket, PERSONAL_EMAIL_BOOKS, ROUTES, type FormData, type Instant, type IpLocation } from "./route.ts";
import { checkFit, FIT_MIN_CONFIDENCE, type Fit, type Timings } from "./fit.ts";
import { verifyLead, type ResearchModel, type Verification } from "./verify.ts";
import { claudeRoute } from "./claude.ts";
import { inRoundRobin, roundRobinAe } from "./roundrobin.ts";
import { handleSlackEvents } from "./ask.ts";
import { checkUnbooked, handleBooking } from "./booking.ts";
import { claudeReplyClassifier, followUpDigest, followUpOn, handleInboundEmail, readFollowUp, emailSmallLead, sendFollowUp, type FollowUpEnv } from "./followup.ts";
import { dailyCustomerSync, matchCustomer, readCustomers, syncIfStale, type CustomerEnv } from "./customers.ts";
import { notifyLeads, type NotifyEnv } from "./notify.ts";
import { dailyReport, queueResearch, reportInbound, retryResearch, type InboundEnv, type InboundLead } from "./inbound.ts";

// The crons in wrangler.toml: the daily report, the research retries, and the 30-minute notifier.
export const DAILY_CRON = "0 1 * * *";
export const RETRY_CRON = "*/5 * * * *";

export interface Env extends NotifyEnv, InboundEnv, FollowUpEnv, CustomerEnv {
  ANTHROPIC_API_KEY: string;
  ZAPIER_HOOK_URL?: string; // optional: no Zapier, no background research
  JAMES_URL: string;
  JILL_URL: string;
  NOT_FIT_URL: string;
  ALLOWED_ORIGINS: string; // comma separated
  RESEARCH_MODEL?: string; // "haiku" (default) or "opus"
  AI_GATEWAY_URL?: string; // Cloudflare AI Gateway for Claude calls, see claude.ts. Empty: straight to Anthropic
  AI_GATEWAY_TOKEN?: string; // secret, only for an authenticated gateway
  SLACK_SIGNING_SECRET?: string; // secret: lets Beacon answer @mentions (ask.ts)
  BEACON_MODEL?: string; // Claude model for @Beacon answers, default claude-haiku-5-5
  SUBMIT_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> }; // see wrangler.toml
}

type Ctx = { waitUntil(p: Promise<unknown>): void };

// The visitor waits for the fit check, so it gets 3s. After that they go to their AE anyway.
const FIT_BUDGET_MS = 3_000;
// Cloudflare stops background work 30s after the response, so the research gets 25s.
const CLAUDE_BUDGET_MS = 25_000;
// A retry needs at least this much time left to be worth starting.
const MIN_RETRY_MS = 500;
const RESEARCH_RETRY_MIN_MS = 5_000;
const AE_NAMES = { james: "James", jill: "Jill" } as const;

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim());
  const ok = allowed.includes(origin) || /^https:\/\/[a-z0-9-]+\.framer\.(app|website|ai)$/.test(origin);
  return ok
    ? { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", vary: "Origin" }
    : {};
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

export type FitResult = Fit | { icp_fit: "unavailable" | "skipped"; error?: string };

// Every lead that isn't spam books the AE's calendar, whatever Claude says: fit, maybe, not_fit,
// no answer in time or a failed check, and 1-5 locations. A missed lead costs more than a demo
// with a weak one. Claude's answer only labels the lead: the reason goes to Slack and Zapier so
// the AE knows what to expect.
// A personal-email follow-up (1-5 locations) is checked too, so a big brand that answered for its
// own store can still book (see sizeUp). Its reason only changes if it's moved up.
async function gate(form: FormData, instant: Instant, env: Env, timings: Timings): Promise<{ instant: Instant; fit: FitResult }> {
  if (instant.status !== "routed" && instant.status !== "follow_up") return { instant, fit: { icp_fit: "skipped" } };
  // A fast failure (403 Request not allowed, 529 busy) is tried once more inside the same 3 s.
  const deadline = Date.now() + FIT_BUDGET_MS;
  let error = "fit check took too long";
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = deadline - Date.now();
    if (left < MIN_RETRY_MS) break;
    try {
      const fit = await withTimeout(checkFit(env.ANTHROPIC_API_KEY.trim(), form, left, timings, claudeRoute(env)), left, "fit check took too long");
      if (instant.status === "follow_up") return { instant, fit };
      if (fit.icp_fit === "fit" && fit.confidence >= FIT_MIN_CONFIDENCE) return { instant, fit };
      return { instant: { ...instant, reason: `claude ${fit.icp_fit} ${fit.confidence}: ${fit.reason}` }, fit };
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      console.log(JSON.stringify({ fit_attempt: attempt + 1, error }));
    }
  }
  const reason = instant.status === "follow_up" ? instant.reason : "fit check unavailable";
  return { instant: { ...instant, reason }, fit: { icp_fit: "unavailable", error } };
}

// The lead's size: the form's answer, or Claude's size for the brand when Claude knows it's bigger.
export const leadSize = (form: FormData, fit: FitResult): string =>
  biggerBucket(String(form.locations ?? ""), "brand_locations" in fit ? fit.brand_locations : "unknown");

// A personal-email follow-up whose brand Claude knows is 6+ locations books a demo after all.
// The reason keeps Claude's doubt about the company (maybe / not_fit), so the Slack post can
// still ask the AE to check they're a restaurant.
function sizeUp(instant: Instant, form: FormData, size: string, fit: FitResult): Instant {
  if (instant.status !== "follow_up" || !PERSONAL_EMAIL_BOOKS.includes(size)) return instant;
  const said = locationBucket(form.locations) || "no answer";
  const unsure = "confidence" in fit && (fit.icp_fit !== "fit" || fit.confidence < FIT_MIN_CONFIDENCE);
  const doubt = unsure ? `; claude ${fit.icp_fit} ${fit.confidence}: ${fit.reason}` : "";
  return { ...instant, status: "routed", reason: `claude: brand has ${size} locations (form said ${said})${doubt}` };
}

// True when this IP has sent more than the limit in wrangler.toml. Fails open if the limiter is missing or errors.
async function rateLimited(req: Request, env: Env): Promise<boolean> {
  const ip = req.headers.get("cf-connecting-ip");
  if (!env.SUBMIT_LIMIT || !ip) return false;
  try {
    return !(await env.SUBMIT_LIMIT.limit({ key: ip })).success;
  } catch {
    return false;
  }
}

function testTimezone(pageUrl: unknown): string | null {
  try {
    const tz = new URL(String(pageUrl)).searchParams.get("tz");
    return tz && /^[A-Za-z_]+\/[A-Za-z_\/-]+$/.test(tz) ? tz : null;
  } catch {
    return null;
  }
}

// Why this lead takes a turn in the round robin, or null to keep the region's AE.
// Big brands (routed only) and unclear regions (routed, or a follow-up that still needs an AE).
function rrReason(instant: Instant, size: string, regionUnclear: boolean): Instant["roundRobinReason"] | null {
  if (instant.status === "routed" && inRoundRobin(size)) return "50+ locations";
  if (regionUnclear && (instant.status === "routed" || instant.status === "follow_up")) return "region unclear";
  return null;
}

function urlFor(instant: Instant, env: Env): string {
  if (instant.status !== "routed") return env.NOT_FIT_URL;
  if (instant.ae === "james") return env.JAMES_URL;
  if (instant.ae === "jill") return env.JILL_URL;
  return env.NOT_FIT_URL;
}

export function zapierPayload(form: FormData, instant: Instant, url: string, fit: FitResult, v: Verification | null, error?: string) {
  const pick = (k: string) => (typeof form[k] === "string" ? (form[k] as string) : "");
  return {
    lead: {
      first_name: pick("firstName"),
      last_name: pick("lastName"),
      email: pick("email"),
      company: pick("company"),
      job_title: pick("title"),
      country: pick("country"),
      locations: pick("locations"),
    },
    routing: {
      status: instant.status,
      reason: instant.reason,
      ae: instant.ae ? AE_NAMES[instant.ae] : "",
      region: instant.region,
      // True when the region was a best guess (IP location or the company's HQ), not the visitor's own clues.
      region_guessed: instant.status !== "spam" && !instant.regionSure,
      redirect_url: url,
      // Claude may place the company somewhere else than the form did. Worth a look in Slack.
      region_mismatch: !!v && v.region !== "unknown" && v.region !== instant.region,
      round_robin: !!instant.roundRobin,
      // "50+ locations" or "region unclear". Empty when the region's AE got the lead.
      round_robin_reason: instant.roundRobinReason ?? "",
    },
    fit,
    verification: v ?? { verdict: "unavailable", error: error ?? "" },
    utm: {
      utm_source: pick("utm_source"),
      utm_medium: pick("utm_medium"),
      utm_campaign: pick("utm_campaign"),
      utm_term: pick("utm_term"),
      utm_content: pick("utm_content"),
      utm_channel: pick("utm_channel"),
      gclid_c: pick("gclid"),
    },
    meta: {
      timezone: pick("timezone"),
      page_url: pick("pageUrl"),
      referrer: pick("referrer"),
      elapsed_ms: form.elapsedMs ?? null,
      submitted_at: new Date().toISOString(),
    },
  };
}

function researchModel(env: Env): ResearchModel {
  return env.RESEARCH_MODEL?.trim().toLowerCase() === "opus" ? "opus" : "haiku";
}

// The lead as the Slack posts need it.
function inboundLead(form: FormData, instant: Instant, fit: FitResult, research: InboundLead["research"], salesforce: InboundLead["salesforce"]): InboundLead {
  const pick = (k: string) => (typeof form[k] === "string" ? (form[k] as string) : "");
  return {
    firstName: pick("firstName"),
    lastName: pick("lastName"),
    email: pick("email"),
    company: pick("company"),
    title: pick("title"),
    country: pick("country"),
    locations: pick("locations"),
    status: instant.status,
    reason: instant.reason,
    ae: instant.ae ? AE_NAMES[instant.ae] : "",
    region: instant.region,
    roundRobin: !!instant.roundRobin,
    roundRobinReason: instant.roundRobinReason,
    customer: instant.customer,
    fit: { icp_fit: fit.icp_fit, confidence: "confidence" in fit ? fit.confidence : undefined },
    research,
    utm: { source: pick("utm_source"), campaign: pick("utm_campaign") },
    salesforce,
  };
}

// After the visitor has their answer: research the lead (one retry), send it to Zapier for
// Salesforce, then post it to Slack. Each step runs even if the one before failed.
async function afterAnswer(form: FormData, instant: Instant, url: string, fit: FitResult, env: Env) {
  let v: Verification | null = null;
  let error: string | undefined;
  // Customers are in Salesforce already: no research, and no new lead there. Only if Slack can't
  // take the post does it go to Zapier, so the request isn't lost.
  if (instant.status === "customer") {
    const posted = await reportInbound(inboundLead(form, instant, fit, { verdict: "skipped" }, { ok: true }), env);
    if (posted.posted === "none" && env.ZAPIER_HOOK_URL) {
      await fetch(env.ZAPIER_HOOK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(zapierPayload(form, instant, url, fit, null, "skipped for a customer")) }).catch((err) => console.error(JSON.stringify({ zapier: "failed", error: String(err) })));
    }
    return;
  }
  // Obvious spam skips Claude to save time and money. It still goes to Zapier so nothing disappears.
  if (instant.status !== "spam") {
    const deadline = Date.now() + CLAUDE_BUDGET_MS;
    for (let attempt = 0; attempt < 2 && !v; attempt++) {
      const left = deadline - Date.now();
      if (attempt > 0 && left < RESEARCH_RETRY_MIN_MS) break;
      try {
        v = await withTimeout(verifyLead(env.ANTHROPIC_API_KEY.trim(), form, instant, left, researchModel(env), claudeRoute(env)), left, "Claude took too long");
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
    }
  }
  const payload = zapierPayload(form, instant, url, fit, v, error);
  let salesforce: { ok: boolean; error?: string } = { ok: true };
  if (env.ZAPIER_HOOK_URL) {
    try {
      const res = await fetch(env.ZAPIER_HOOK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      if (!res.ok) salesforce = { ok: false, error: `Zapier returned ${res.status}` };
    } catch (err) {
      salesforce = { ok: false, error: `Zapier unreachable: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (!salesforce.ok) console.error(JSON.stringify({ zapier: "failed", error: salesforce.error }));
  } else {
    salesforce = { ok: false, error: "no ZAPIER_HOOK_URL set" };
  }
  const lead = inboundLead(form, instant, fit, v ? { ...v } : { verdict: "unavailable", error: error ?? (instant.status === "spam" ? "skipped for spam" : "") }, salesforce);
  // Research failed on a lead that gets posted: post now, marked pending, and retry from the cron.
  const retry = !v && instant.status === "routed" && !!env.LEADS?.list && !!env.INBOUND_SLACK_CHANNEL;
  if (retry) lead.research = { verdict: "pending", error };
  // No calendar for this lead: Beacon emails them, unless the research calls it spam or they were
  // already asked in the last 14 days. Decided before the post, so the post can say so.
  lead.aiEmail = lead.status === "follow_up" && lead.research.verdict !== "spam" && followUpOn(env) && !(await readFollowUp(env.LEADS, lead.email));
  const posted = await reportInbound(lead, env);
  if (retry && posted.posted === "lead" && posted.ts && posted.channel) {
    await queueResearch(env, { lead, form: form as Record<string, unknown>, instant: instant as unknown as Record<string, unknown>, channel: posted.channel, ts: posted.ts });
  }
  // Small personal-email leads stay out of the channel: one email to SMALL_LEADS_TO.
  if (posted.posted === "email") await emailSmallLead(env, lead);
  if (lead.aiEmail) await sendFollowUp(env, lead, { channel: posted.channel, ts: posted.ts });
}

// One research try for the retry cron, with the full 25 s.
function researcher(env: Env) {
  return async (form: Record<string, unknown>, instant: Record<string, unknown>) => {
    const v = await withTimeout(verifyLead(env.ANTHROPIC_API_KEY.trim(), form as FormData, instant as unknown as Instant, CLAUDE_BUDGET_MS, researchModel(env), claudeRoute(env)), CLAUDE_BUDGET_MS, "Claude took too long");
    return { ...v };
  };
}

export default {
  async scheduled(event: { scheduledTime: number; cron?: string }, env: Env, ctx: Ctx): Promise<void> {
    const when = new Date(event.scheduledTime);
    const name = event.cron === DAILY_CRON ? "daily report" : event.cron === RETRY_CRON ? "research retry" : "notifier";
    const job: Promise<unknown> =
      event.cron === DAILY_CRON ? dailyReport(when, env) : event.cron === RETRY_CRON ? retryResearch(env, researcher(env), when.getTime()) : notifyLeads(when, env);
    ctx.waitUntil(job.catch((err) => console.error(`${name} failed`, err instanceof Error ? err.message : err)));
    // The daily list of Beacon's email follow-ups rides on the daily cron.
    if (event.cron === DAILY_CRON) ctx.waitUntil(followUpDigest(env, when).catch((err) => console.error("follow-up digest failed", err instanceof Error ? err.message : err)));
    // The customer list: every day, and from the 30-minute cron when it's missing or old.
    const customers = event.cron === DAILY_CRON ? dailyCustomerSync(env, when.getTime()) : event.cron === RETRY_CRON ? null : syncIfStale(env, when.getTime());
    if (customers) ctx.waitUntil(customers.catch((err) => console.error("customer sync failed", err instanceof Error ? err.message : err)));
    // The 24-hour "not booked" check rides on the 5-minute cron.
    if (event.cron === RETRY_CRON) ctx.waitUntil(checkUnbooked(env, when.getTime()).catch((err) => console.error("booking check failed", err instanceof Error ? err.message : err)));
  },

  async fetch(req: Request, env: Env, ctx: Ctx): Promise<Response> {
    // Slack events (@Beacon questions) have their own path and their own checks.
    if (new URL(req.url).pathname === "/slack/events" && req.method === "POST") return handleSlackEvents(req, env, ctx, claudeRoute(env));
    // Replies to Beacon's follow-up emails, from Resend, with their own signature.
    if (new URL(req.url).pathname === "/email/inbound" && req.method === "POST") return handleInboundEmail(req, env, claudeReplyClassifier(env.ANTHROPIC_API_KEY.trim(), claudeRoute(env)));
    // Bookings from the Zap, with their own secret.
    if (new URL(req.url).pathname === "/booked" && req.method === "POST") return handleBooking(req, env);
    const headers = cors(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return new Response("POST only", { status: 405, headers });

    if (await rateLimited(req, env)) {
      console.log(JSON.stringify({ status: "spam", reason: "rate limited" }));
      return Response.json({ url: env.NOT_FIT_URL, status: "spam", ae: null, region: null }, { headers });
    }

    let form: FormData;
    try {
      // Read as text so the form can send text/plain and skip the CORS preflight round trip.
      const parsed = JSON.parse(await req.text());
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      form = parsed;
    } catch {
      return Response.json({ url: env.JILL_URL }, { status: 400, headers });
    }

    // Testing: ?tz=America/Los_Angeles on the form's page acts as that time zone. Read from the
    // page URL the form sends, so it works without changing the Framer code.
    const testTz = testTimezone(form.pageUrl);
    if (testTz) form = { ...form, timezone: testTz };

    const cf = (req as Request & { cf?: IpLocation }).cf ?? {};
    const started = Date.now();
    const timings: Timings = { claude_ms: 0 };
    // 1. Spam (instantRoute). 2. Claude's ICP check (gate): only a confident not-fit is turned away.
    // 3. Region: if the visitor's clues weren't enough, try their IP location. If that doesn't
    //    settle it either, the region stays unknown and step 4 takes turns between the AEs.
    const ip: IpLocation = { country: cf.country, regionCode: cf.regionCode };
    const first = instantRoute(form, ip);
    // 1a. Existing customers stop here: the popup, no Claude, no calendar and no turn in the round
    //     robin. Only the company name matching isn't enough, that lead goes on with a note.
    const customer = first.status === "spam" ? null : matchCustomer(form, await readCustomers(env.LEADS));
    // A form without that popup (an old copy in Framer) would show customers the not-a-fit text, so
    // they book as usual and the Slack post says they're a customer.
    if (customer && customer.by !== "name" && form.customerPopup === true) {
      const instant: Instant = { ...first, status: "customer", reason: `existing customer (${customer.by})`, ae: null, customer };
      console.log(JSON.stringify({ company: form.company, status: instant.status, reason: instant.reason, account: customer.account, total_ms: Date.now() - started }));
      ctx.waitUntil(afterAnswer(form, instant, env.NOT_FIT_URL, { icp_fit: "skipped" }, env));
      return Response.json({ url: env.NOT_FIT_URL, status: "customer", ae: null, region: null }, { headers });
    }
    if (customer) first.customer = customer;
    const gated = await gate(form, first, env, timings);
    const fit = gated.fit;
    // 1b. Size: Claude may know the brand is bigger than the form says. A Gmail lead from a big
    //     brand then books, and a big brand joins the round robin.
    const size = leadSize(form, fit);
    let instant: Instant = sizeUp(gated.instant, form, size, fit);
    let regionUnclear = false;
    if (instant.status !== "spam" && !instant.regionSure) {
      const region = guessRegion(String(form.country ?? ""), ip);
      if (region) instant = { ...instant, region, ae: instant.ae ? ROUTES[region] : null };
      else {
        // Jill stays as the backup AE in case the round robin can't run (no KV store).
        instant = { ...instant, region: "unknown", ae: instant.ae ? ROUTES.unknown : null };
        regionUnclear = true;
      }
    }
    // 4. Round robin between Jill and James: big brands (50+ locations) whatever the region, and
    //    any lead whose region is unclear, so neither AE gets those by default.
    const why = rrReason(instant, size, regionUnclear);
    let roundRobin = false;
    if (why) {
      const ae = await roundRobinAe(env.LEADS, String(form.email ?? ""));
      if (ae) {
        instant = { ...instant, ae, roundRobin: true, roundRobinReason: why };
        roundRobin = true;
      }
    }
    const url = urlFor(instant, env);
    // One line per lead in Cloudflare's Logs tab. No email or name, just enough to audit the gate.
    console.log(JSON.stringify({
      company: form.company, status: instant.status, reason: instant.reason, region: instant.region,
      // Why this region: what the form said and where Cloudflare thinks the visitor is.
      form_country: form.country, timezone: form.timezone, ip_country: cf.country ?? null, ip_region: cf.regionCode ?? null,
      region_guessed: !instant.regionSure, round_robin: roundRobin, round_robin_reason: instant.roundRobinReason ?? null,
      form_locations: form.locations ?? null, size, ae: instant.ae, icp_fit: fit.icp_fit, confidence: "confidence" in fit ? fit.confidence : null,
      fit_reason: "reason" in fit ? fit.reason : null, fit_error: "error" in fit ? fit.error : null,
      maybe_customer: instant.customer?.account ?? null,
      total_ms: Date.now() - started, ...timings,
    }));
    if (env.ZAPIER_HOOK_URL || env.INBOUND_SLACK_CHANNEL || env.LEADS || env.SMALL_LEADS_TO) ctx.waitUntil(afterAnswer(form, instant, url, fit, env));
    // ae and region are only for checking tests in the browser console. The form only uses url.
    return Response.json({ url, status: instant.status, ae: instant.status === "routed" ? instant.ae : null, region: instant.region }, { headers });
  },
};
