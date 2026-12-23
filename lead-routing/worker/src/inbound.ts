// Inbound alerts: the Worker posts each demo request to Slack itself, through Beacon, so a lead
// never depends on Zapier's filter to be seen. Zapier only creates the Salesforce lead.
//
// - One post per demo request that isn't spam or a confident not-fit, after the research. One fact
//   per line (company, person, email, country, locations, website), then the AE tag and one plain
//   next step. No scores or verdicts: those stay in Salesforce.
// - A lead the research calls spam doesn't post either. It goes in the daily roll-up, since its
//   demo is still booked.
// - A personal email with under 6 locations (status follow_up) never posts. The first one in 7 days
//   is emailed to SMALL_LEADS_TO (emailSmallLead in followup.ts), repeats are left out.
// - A repeat submission from the same email within 7 days gets one short line, not a new post.
// - "said 1-5, found 70+" shows both numbers, because people often answer for their own store.
// - If Zapier fails, the post says the lead isn't in Salesforce.
// - The AE is tagged (AE_SLACK). If the research fails, the post goes out at once marked
//   "research pending", and the 5-minute cron retries for about 2 hours, then fills it in
//   (retryResearch in index.ts).
// - A lead sent to a calendar shows whether they actually booked: "Not booked yet" until the
//   booking Zap tells the Worker, then "Booked with Jill: <time>". See booking.ts.
// - Once a day: a health alert (no submissions, Zapier errors, Claude failures) and a one-line
//   roll-up of the leads that were turned away, so a wrong not-fit still gets seen. Sent as a
//   DM to DAILY_REPORT_TO (Vincent), or to the inbound channel if nobody is set.
//
// Off until INBOUND_SLACK_CHANNEL and SLACK_BOT_TOKEN are set. Counts and repeats need the LEADS
// KV store; without it, every submission posts and the daily report is skipped.

import type { CustomerMatch } from "./customers.ts";

export type Kv = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete?(key: string): Promise<void>;
  list?(options: { prefix: string; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
};

export interface InboundEnv {
  SLACK_BOT_TOKEN?: string;
  INBOUND_SLACK_CHANNEL?: string; // channel ID (C...) or name. Empty: no inbound posts
  AE_SLACK?: string; // who to tag: "James=U0123,Jill=jill@momos.com" (a Slack ID or an email to look up)
  DAILY_REPORT_TO?: string; // who gets the daily check as a Beacon DM: Slack member IDs or emails, comma separated
  BOOKING_HOOK_SECRET?: string; // secret: the booking Zap sends it, see booking.ts. Empty: bookings aren't tracked
  LEADS?: Kv;
}

// Whether the lead booked a time on the calendar they were sent to. Only for routed leads.
export type Booking =
  | { state: "untracked" } // no booking Zap set up (BOOKING_HOOK_SECRET empty)
  | { state: "waiting" }
  | { state: "booked"; ae: string; when: string; eventId?: string }
  | { state: "no_booking" }
  | { state: "cancelled"; ae: string; when: string };

// One per routed lead post, so the booking Zap and the crons can find and redo the post.
export type BookingRecord = { lead: InboundLead; channel: string; ts: string; sent: number; booking: Booking };

export const bookingTracked = (env: InboundEnv) => !!env.BOOKING_HOOK_SECRET?.trim() && !!env.LEADS;
export const bookingKey = (email: string) => `booking:${email.trim().toLowerCase()}`;

export async function readBooking(kv: Kv | undefined, email: string): Promise<BookingRecord | null> {
  if (!kv || !email) return null;
  try {
    const raw = await kv.get(bookingKey(email));
    return raw ? (JSON.parse(raw) as BookingRecord) : null;
  } catch {
    return null;
  }
}

export type InboundLead = {
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  title: string;
  country: string;
  locations: string; // the form's bucket: 1-5, 6-49, 50-249, 250+
  status: "routed" | "follow_up" | "not_fit" | "spam" | "customer";
  reason: string;
  ae: string; // James, Jill or ""
  region: string;
  roundRobin?: boolean; // Jill and James took turns on this lead
  roundRobinReason?: string; // "50+ locations" or "region unclear"
  customer?: CustomerMatch; // an existing customer (status customer), or maybe one: only the name matched
  aiEmail?: boolean; // no calendar: Beacon emails them a question (followup.ts)
  fit: { icp_fit: string; confidence?: number };
  research: {
    verdict: string; // verified | suspicious | spam | unavailable | pending (being retried)
    icp_fit?: string;
    confidence?: number;
    company_name?: string;
    company_website?: string;
    industry?: string;
    locations_found?: string;
    hq_country?: string;
    person_matches_company?: boolean;
    red_flags?: string[];
    summary?: string;
    error?: string;
  };
  utm: { source: string; campaign: string };
  salesforce: { ok: boolean; error?: string }; // the Zapier send
};

export type DayStats = {
  submissions: number;
  spam: number;
  zapier_errors: number;
  claude_failures: number;
  not_fit: { company: string; reason: string }[];
};


const REPEAT_TTL_S = 7 * 24 * 3600;
const DAY_TTL_S = 14 * 24 * 3600;
const BUCKET_TOP: Record<string, number> = { "1-5": 5, "6-49": 49, "50-249": 249 };

// The first number in what the research found ("About 70-98 brand-wide" -> 70, "6,700+" -> 6700).
export function firstNumber(s = ""): number | null {
  const m = s.replace(/(\d),(\d{3})/g, "$1$2").match(/\d+/);
  return m ? Number(m[0]) : null;
}

// True when the web found far more locations than the form's answer. 250+ can't be undersold.
export function sizeMismatch(bucket: string, found = ""): boolean {
  const top = BUCKET_TOP[bucket];
  const n = firstNumber(found);
  if (!top || n == null) return false;
  return n >= 10 && n >= top * 2;
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const clean = (s = "") => s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!).trim();

const aeLabel = (l: InboundLead, aeSlackId?: string | null) => (aeSlackId ? `<@${aeSlackId}>` : l.ae || "no AE");

const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

// "MY" -> "Malaysia". Anything that isn't a two-letter code is shown as typed.
function countryName(code: string): string {
  const c = clean(code);
  if (!/^[A-Za-z]{2}$/.test(c)) return c;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(c.toUpperCase()) ?? c;
  } catch {
    return c;
  }
}

// "Paris Baguette Malaysia (Berjaya Paris Baguette Sdn Bhd)" -> "Paris Baguette Malaysia".
const shortName = (s = "") => clean(s.replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " "));

// The size line: what the web found when it found something, else the form's answer.
function sizeLine(l: InboundLead): string {
  const found = clean(l.research.locations_found ?? "");
  const said = clean(l.locations);
  if (!found) return said ? `${said} locations` : "";
  const size = /^[~\d,+\-– ]+$/.test(found) ? `${found} locations` : found;
  return said && sizeMismatch(l.locations, found) ? `${size} (form said ${said})` : size;
}

// One plain next step for the AE. Rules, not AI wording, so the line is always short and the same.
function nextStep(l: InboundLead): string {
  const r = l.research;
  if (l.status === "follow_up") {
    const big = r.locations_found && (firstNumber(r.locations_found) ?? 0) >= 6;
    if (l.aiEmail) {
      const size = big ? ` The web shows ${clean(r.locations_found)}.` : "";
      return `No demo booked (personal email, under 6 locations).${size} Beacon emailed them to ask about their brand, and tags you here if they qualify.`;
    }
    return big
      ? `No demo booked (personal email, under 6 locations), but the brand has ${clean(r.locations_found)}. Email them today.`
      : "No demo booked (personal email, under 6 locations). Email them.";
  }
  // Booked only because Claude knows the brand (personal email, form said under 6): anyone can
  // type a famous brand name, so the AE checks they really work there.
  const sized = l.reason.match(/^claude: brand has (\S+) locations \(form said ([^)]*)\)/);
  if (sized) {
    const restaurant = /; claude (not_fit|maybe) /.test(l.reason) ? " and that it's a restaurant" : "";
    return `Personal email: the size is Claude's (${clean(sized[1])}), the form said ${clean(sized[2])}. Confirm they work at this brand${restaurant}.`;
  }
  if (r.locations_found && sizeMismatch(l.locations, r.locations_found)) return "Bigger account than the form says.";
  if (r.verdict === "pending") return "Research is still running. This post updates when it's done.";
  if (r.verdict === "unavailable") return "Check the company before the call.";
  if (/^claude not_fit/.test(l.reason)) return "Check they're a restaurant before the call.";
  if (r.person_matches_company === false) return "Confirm their role early in the call.";
  return "";
}

// The booking line: what the calendar says, never a guess.
export function bookingLine(l: InboundLead, b: Booking): string {
  const ae = clean(l.ae) || "the AE";
  switch (b.state) {
    case "booked":
      return `✅ Booked with ${clean(b.ae)}: ${clean(b.when)}`;
    case "cancelled":
      return `🚫 Cancelled the ${clean(b.when)} call with ${clean(b.ae)}. Email them.`;
    case "no_booking":
      return `❌ Not booked after 24 hours. Email them.`;
    case "waiting":
      return `⏳ Sent to ${ae}'s calendar. Not booked yet.`;
    default:
      return `📅 Sent to ${ae}'s calendar. Bookings aren't tracked.`;
  }
}

// The lead post: one fact per line, then who follows up and what to do. A line with nothing to
// show is left out. No scores, verdicts or AI wording: those stay in Salesforce.
export function inboundMessage(l: InboundLead, aeSlackId?: string | null, booking: Booking = { state: "untracked" }): string {
  const r = l.research;
  const step = nextStep(l);
  const name = clean(`${l.firstName} ${l.lastName}`);
  const person = [name, clean(l.title)].filter(Boolean).join(", ");
  const lines = [
    `*${shortName(r.company_name || l.company) || "Unknown company"}*`,
    person && `👤 ${person}`,
    l.email && `✉️ ${clean(l.email)}`,
    l.country && `🌏 ${countryName(l.country)}`,
    sizeLine(l) && `🏬 ${sizeLine(l)}`,
    r.company_website && `🔗 <${r.company_website}|${clean(host(r.company_website))}>`,
    l.status === "routed" && bookingLine(l, booking),
    l.customer && `⚠️ ${l.customer.by === "name" ? "May already be" : "Already"} a customer: ${clean(l.customer.account)}${l.customer.manager ? ` (account manager ${clean(l.customer.manager)})` : ""}. ${l.customer.by === "name" ? "Only the company name matched, so check first." : "Their email matches the account, so loop in the account manager."}`,
    `👉 ${aeLabel(l, aeSlackId)} follow up.${step ? ` ${step}` : ""}`,
    !l.salesforce.ok && "⚠️ Not in Salesforce yet. Add it by hand.",
  ];
  return lines.filter(Boolean).join("\n");
}

// A customer who asked for a demo: their account manager follows up, not an AE.
export function customerMessage(l: InboundLead, managerSlackId?: string | null): string {
  const c = l.customer!;
  const how = { email: "their email is a contact on the account", domain: "their email domain is the account's", "name and domain": "the company name and email domain match", name: "the company name matches" }[c.by];
  const who = managerSlackId ? `<@${managerSlackId}>` : clean(c.manager);
  return [
    `*${clean(c.account) || "Unknown account"}* is already a customer and asked for a demo`,
    `👤 ${[clean(`${l.firstName} ${l.lastName}`), clean(l.title)].filter(Boolean).join(", ")}`,
    `✉️ ${clean(l.email)}`,
    clean(l.company) && `🏢 Wrote "${clean(l.company)}" on the form`,
    `🔎 Matched in Salesforce: ${how}`,
    "🙋 No calendar shown. They were told their account team will email them.",
    who ? `👉 ${who} email them to set up a call.` : "👉 No active account manager in Salesforce. Customer success, please pick this up.",
  ].filter(Boolean).join("\n");
}

export function repeatMessage(l: InboundLead, count: number, aeSlackId?: string | null): string {
  return `↩️ ${clean(`${l.firstName} ${l.lastName}`) || "Someone"} (${clean(l.company) || "unknown company"}) submitted the demo form again, the ${ordinal(count)} time this week. ${l.status === "customer" ? `Existing customer, account manager: ${aeSlackId ? `<@${aeSlackId}>` : clean(l.customer?.manager) || "none"}` : `AE: ${aeLabel(l, aeSlackId)}`}`;
}

type SlackResult = { ok: boolean; error?: string; ts?: string; channel?: string };

async function slackCall(token: string, method: string, body: Record<string, unknown>): Promise<SlackResult> {
  try {
    const res = await fetch(`https://slack.com/api/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8", authorization: `Bearer ${token.trim()}` },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as SlackResult;
    return json.ok ? { ok: true, ts: json.ts, channel: json.channel } : { ok: false, error: json.error ?? `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export const slackPost = (token: string, channel: string, text: string) =>
  slackCall(token, "chat.postMessage", { channel: channel.trim(), text, unfurl_links: false, unfurl_media: false });

export const slackUpdate = (token: string, channel: string, ts: string, text: string) =>
  slackCall(token, "chat.update", { channel, ts, text });

export const slackReply = (token: string, channel: string, threadTs: string | undefined, text: string) =>
  slackCall(token, "chat.postMessage", { channel: channel.trim(), thread_ts: threadTs, text, unfurl_links: false, unfurl_media: false });

export const slackDelete = (token: string, channel: string, ts: string) => slackCall(token, "chat.delete", { channel, ts });

// The AE's Slack ID from AE_SLACK ("James=U0123,Jill=jill@momos.com"). An email is looked up
// (needs users:read.email). Null when not set up or not found: the post shows the name.
export async function aeSlackId(env: InboundEnv, ae: string): Promise<string | null> {
  if (!ae || !env.AE_SLACK || !env.SLACK_BOT_TOKEN) return null;
  const entry = env.AE_SLACK.split(",").map((x) => x.split("=").map((y) => y.trim())).find(([name]) => name?.toLowerCase() === ae.toLowerCase());
  return entry?.[1] ? slackUserId(env, entry[1]) : null;
}

// A Slack member ID as is, or an email looked up in Slack (needs users:read.email). Null if not found.
export async function slackUserId(env: InboundEnv, value: string): Promise<string | null> {
  if (!value || !env.SLACK_BOT_TOKEN) return null;
  if (!value.includes("@")) return value;
  try {
    const res = await fetch(`https://slack.com/api/users.lookupByEmail?email=${encodeURIComponent(value)}`, { headers: { authorization: `Bearer ${env.SLACK_BOT_TOKEN.trim()}` } });
    const json = (await res.json()) as { ok: boolean; user?: { id: string } };
    return json.ok && json.user ? json.user.id : null;
  } catch {
    return null;
  }
}

// Slack members whose name or email contains the text, for tagging. Needs the users:read scope
// (users:read.email to match emails). At most 5, people only.
export async function findSlackMembers(token: string, text: string): Promise<{ id: string; name: string; title?: string }[] | { error: string }> {
  const q = text.trim().toLowerCase().replace(/^@/, "");
  if (!q) return { error: "Give a name or email." };
  const out: { id: string; name: string; title?: string }[] = [];
  let cursor = "";
  for (let page = 0; page < 5 && out.length < 5; page++) {
    const res = await fetch(`https://slack.com/api/users.list?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers: { authorization: `Bearer ${token.trim()}` } });
    type Member = { id: string; deleted?: boolean; is_bot?: boolean; name?: string; real_name?: string; profile?: { display_name?: string; real_name?: string; email?: string; title?: string } };
    const json = (await res.json()) as { ok: boolean; error?: string; members?: Member[]; response_metadata?: { next_cursor?: string } };
    if (!json.ok) return { error: json.error === "missing_scope" ? "Beacon needs the users:read scope in Slack to find people." : `Slack: ${json.error}` };
    for (const m of json.members ?? []) {
      if (m.deleted || m.is_bot || m.id === "USLACKBOT") continue;
      const hay = [m.name, m.real_name, m.profile?.display_name, m.profile?.real_name, m.profile?.email].filter(Boolean).join(" ").toLowerCase();
      if (hay.includes(q)) out.push({ id: m.id, name: m.profile?.real_name || m.real_name || m.name || m.id, title: m.profile?.title || undefined });
      if (out.length >= 5) break;
    }
    cursor = json.response_metadata?.next_cursor ?? "";
    if (!cursor) break;
  }
  return out;
}

export const dayKey = (d: Date) => `day:${d.toISOString().slice(0, 10)}`;

export async function readDay(kv: Kv, key: string): Promise<DayStats> {
  const empty: DayStats = { submissions: 0, spam: 0, zapier_errors: 0, claude_failures: 0, not_fit: [] };
  try {
    return { ...empty, ...JSON.parse((await kv.get(key)) ?? "{}") };
  } catch {
    return empty;
  }
}

// How many times this email submitted in the last 7 days, this one included. 1 without KV.
async function countSubmission(kv: Kv | undefined, email: string): Promise<number> {
  if (!kv || !email) return 1;
  const key = `sub:${email.trim().toLowerCase()}`;
  const n = Number((await kv.get(key)) ?? 0) + 1;
  await kv.put(key, String(n), { expirationTtl: REPEAT_TTL_S });
  return n;
}

// Called once per form submission, after the research and the Zapier send. Never throws.
export async function reportInbound(l: InboundLead, env: InboundEnv, now = new Date()): Promise<{ posted: "lead" | "repeat" | "email" | "none"; error?: string; ts?: string; channel?: string }> {
  try {
    if (env.LEADS) {
      const key = dayKey(now);
      const day = await readDay(env.LEADS, key);
      day.submissions++;
      if (l.status === "spam") day.spam++;
      if (!l.salesforce.ok) day.zapier_errors++;
      if (l.fit.icp_fit === "unavailable") day.claude_failures++;
      if ((l.research.verdict === "unavailable" || l.research.verdict === "pending") && l.status !== "spam") day.claude_failures++;
      if (l.status === "not_fit" || (l.status !== "spam" && l.research.verdict === "spam")) day.not_fit = [...day.not_fit, { company: l.company || "?", reason: l.status === "not_fit" ? l.reason.replace(/^claude: /, "") : l.status === "follow_up" ? "research says spam (personal email, not booked)" : "research says spam, but the demo is booked" }].slice(-50);
      await env.LEADS.put(key, JSON.stringify(day), { expirationTtl: DAY_TTL_S });
    }
    if (l.status === "follow_up" && l.research.verdict !== "spam") return { posted: (await countSubmission(env.LEADS, l.email)) === 1 ? "email" : "none" };
    if (!env.SLACK_BOT_TOKEN || !env.INBOUND_SLACK_CHANNEL) return { posted: "none" };
    if (l.status === "spam" || l.status === "not_fit" || l.research.verdict === "spam") return { posted: "none" };
    const count = await countSubmission(env.LEADS, l.email);
    const tag = l.status === "customer" ? await slackUserId(env, l.customer?.managerEmail ?? "") : await aeSlackId(env, l.ae);
    const track = count === 1 && l.status === "routed" && bookingTracked(env);
    const booking: Booking = { state: track ? "waiting" : "untracked" };
    const text = count > 1 ? repeatMessage(l, count, tag) : l.status === "customer" ? customerMessage(l, tag) : inboundMessage(l, tag, booking);
    const out = await slackPost(env.SLACK_BOT_TOKEN, env.INBOUND_SLACK_CHANNEL, text);
    if (!out.ok) {
      console.error(JSON.stringify({ inbound: "slack error", error: out.error }));
      return { posted: "none", error: out.error };
    }
    if (track && out.ts && out.channel) await trackBooking(env.LEADS!, { lead: l, channel: out.channel, ts: out.ts, sent: now.getTime(), booking });
    return { posted: count > 1 ? "repeat" : "lead", ts: out.ts, channel: out.channel };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ inbound: "failed", error }));
    return { posted: "none", error };
  }
}

// The daily report for the day before `now` (UTC). Health alert first, then the turned-away roll-up.
export function dailyMessages(day: DayStats, date: string): string[] {
  const out: string[] = [];
  const problems: string[] = [];
  if (day.submissions === 0) problems.push("no demo form submissions at all. Check the form on momos.com/get-started and the Worker logs");
  if (day.zapier_errors > 0) problems.push(`${day.zapier_errors} lead${day.zapier_errors > 1 ? "s" : ""} didn't reach Salesforce (Zapier error). Check Zap History`);
  if (day.claude_failures >= 2) problems.push(`Claude failed ${day.claude_failures} times (timeouts or 403). Check the Anthropic console and the Worker logs`);
  if (problems.length) out.push(`🚨 *Lead routing check for ${date}*\n${problems.map((p) => `• ${p}`).join("\n")}`);
  if (day.not_fit.length) {
    const list = day.not_fit.map((n) => `${clean(n.company)} (${clean(n.reason).slice(0, 60)})`).join("; ");
    out.push(`🚫 ${day.not_fit.length} turned away on ${date}: ${list}. Tell the AE if any of them is a real lead.`);
  }
  return out;
}

async function reportTargets(env: InboundEnv): Promise<string[]> {
  const people = (env.DAILY_REPORT_TO ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const targets = (await Promise.all(people.map((p) => slackUserId(env, p)))).filter((x): x is string => !!x);
  if (!targets.length && env.INBOUND_SLACK_CHANNEL) targets.push(env.INBOUND_SLACK_CHANNEL);
  return targets;
}

// A problem worth a message now, to the same people as the daily check.
export async function alertTeam(env: InboundEnv, text: string): Promise<void> {
  if (!env.SLACK_BOT_TOKEN) return;
  for (const to of await reportTargets(env)) await slackPost(env.SLACK_BOT_TOKEN, to, clean(text));
}

// Goes to each person in DAILY_REPORT_TO as a Beacon DM. Without anyone set (or found), it goes
// to the inbound channel so the check is never lost.
export async function dailyReport(now: Date, env: InboundEnv): Promise<{ sent: number }> {
  if (!env.LEADS || !env.SLACK_BOT_TOKEN) return { sent: 0 };
  const targets = await reportTargets(env);
  if (!targets.length) return { sent: 0 };
  const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);
  const day = await readDay(env.LEADS, dayKey(yesterday));
  let sent = 0;
  for (const text of dailyMessages(day, yesterday.toISOString().slice(0, 10))) {
    for (const to of targets) if ((await slackPost(env.SLACK_BOT_TOKEN, to, text)).ok) sent++;
  }
  console.log(JSON.stringify({ inbound: "daily", date: dayKey(yesterday), ...day, not_fit: day.not_fit.length, sent }));
  return { sent };
}

// Research retries after the visitor's request is long gone. Each failed lead waits in LEADS
// under retry:<id> and the 5-minute cron tries again on this schedule (minutes after the
// first try), then gives up and says so in the post.
export const RETRY_AFTER_MIN = [2, 5, 10, 20, 30, 45, 60, 90, 120];
const RETRY_TTL_S = 24 * 3600;

export type PendingResearch = {
  lead: InboundLead;
  form: Record<string, unknown>;
  instant: Record<string, unknown>;
  channel: string;
  ts: string;
  attempts: number; // research tries so far, the first one included
  next: number; // epoch ms
  first: number; // epoch ms of the first try
};

export async function queueResearch(env: InboundEnv, p: Omit<PendingResearch, "attempts" | "next" | "first">, now = Date.now()): Promise<void> {
  if (!env.LEADS) return;
  const id = `retry:${now}-${Math.random().toString(36).slice(2, 8)}`;
  const item: PendingResearch = { ...p, attempts: 1, first: now, next: now + RETRY_AFTER_MIN[0] * 60_000 };
  await env.LEADS.put(id, JSON.stringify(item), { expirationTtl: RETRY_TTL_S });
}

export type Researcher = (form: Record<string, unknown>, instant: Record<string, unknown>) => Promise<InboundLead["research"]>;

// Runs from the 5-minute cron. At most `max` leads a run, so one run stays short.
export async function retryResearch(env: InboundEnv, research: Researcher, now = Date.now(), max = 5): Promise<{ done: number; failed: number; gave_up: number }> {
  const result = { done: 0, failed: 0, gave_up: 0 };
  if (!env.LEADS?.list || !env.SLACK_BOT_TOKEN) return result;
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.LEADS.list({ prefix: "retry:", cursor });
    keys.push(...page.keys.map((k) => k.name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  let handled = 0;
  for (const key of keys) {
    if (handled >= max) break;
    const raw = await env.LEADS.get(key);
    if (!raw) continue;
    const item = JSON.parse(raw) as PendingResearch;
    if (item.next > now) continue;
    handled++;
    const tag = await aeSlackId(env, item.lead.ae);
    let found: InboundLead["research"] | null = null;
    try {
      found = await research(item.form, item.instant);
    } catch (err) {
      console.log(JSON.stringify({ research_retry: item.attempts + 1, error: err instanceof Error ? err.message : String(err) }));
    }
    if (found) {
      const mins = Math.round((now - item.first) / 60_000);
      const lead = { ...item.lead, research: found };
      const text = inboundMessage(lead, tag, await bookingFor(env, lead, item.ts));
      console.log(JSON.stringify({ research_retry: "done", attempts: item.attempts + 1, mins }));
      await slackUpdate(env.SLACK_BOT_TOKEN, item.channel, item.ts, text);
      await env.LEADS.delete?.(key);
      result.done++;
      continue;
    }
    const attempts = item.attempts + 1;
    const wait = RETRY_AFTER_MIN[attempts - 1];
    if (wait == null) {
      const lead = { ...item.lead, research: { verdict: "unavailable", error: `gave up after ${attempts} tries` } };
      const text = inboundMessage(lead, tag, await bookingFor(env, lead, item.ts));
      await slackUpdate(env.SLACK_BOT_TOKEN, item.channel, item.ts, text);
      await env.LEADS.delete?.(key);
      result.gave_up++;
      continue;
    }
    await env.LEADS.put(key, JSON.stringify({ ...item, attempts, next: item.first + wait * 60_000 }), { expirationTtl: RETRY_TTL_S });
    result.failed++;
  }
  if (handled) console.log(JSON.stringify({ research_retries: handled, ...result }));
  return result;
}

// Booking tracking. A routed lead's post is saved under booking:<email> (14 days) and a
// nobook:<due>:<email> marker is set for the 24-hour check (checkUnbooked in booking.ts).
const BOOKING_TTL_S = 14 * 24 * 3600;
export const NO_BOOKING_AFTER_MS = 24 * 3600 * 1000;

export async function saveBooking(kv: Kv, rec: BookingRecord): Promise<void> {
  await kv.put(bookingKey(rec.lead.email), JSON.stringify(rec), { expirationTtl: BOOKING_TTL_S });
}

// Reads the latest record, changes it and saves it. Re-reading right before the save keeps what
// another step (the booking Zap, the research retry, the 24-hour check) saved a moment earlier.
// The change returns null to leave the record alone. Returns the saved record, or null.
export async function updateBooking(kv: Kv, email: string, change: (rec: BookingRecord) => BookingRecord | null): Promise<BookingRecord | null> {
  const rec = await readBooking(kv, email);
  const next = rec && change(rec);
  if (!next) return null;
  await saveBooking(kv, next);
  return next;
}

export async function trackBooking(kv: Kv, rec: BookingRecord): Promise<void> {
  try {
    await saveBooking(kv, rec);
    await kv.put(`nobook:${rec.sent + NO_BOOKING_AFTER_MS}:${rec.lead.email.trim().toLowerCase()}`, "1", { expirationTtl: 3 * 24 * 3600 });
  } catch (err) {
    console.error(JSON.stringify({ booking: "save failed", error: err instanceof Error ? err.message : String(err) }));
  }
}

// The booking state of this post, after the research retry fills it in. Also keeps the saved
// lead up to date, so a later booking redraws the post with the research in it.
// Only the lead changes: the booking state stays as the latest save has it.
async function bookingFor(env: InboundEnv, lead: InboundLead, ts: string): Promise<Booking> {
  if (!env.LEADS) return { state: "untracked" };
  const saved = await updateBooking(env.LEADS, lead.email, (rec) => (rec.ts === ts ? { ...rec, lead } : null));
  return saved?.booking ?? { state: "untracked" };
}
