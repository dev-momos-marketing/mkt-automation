import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { type Env } from "../src/index.ts";
import { instantRoute, regionFor } from "../src/route.ts";

const env: Env = {
  ANTHROPIC_API_KEY: "test-key",
  ZAPIER_HOOK_URL: "https://hooks.zapier.com/hooks/catch/1/2/",
  JAMES_URL: "https://james.example",
  JILL_URL: "https://jill.example",
  NOT_FIT_URL: "https://notfit.example",
  ALLOWED_ORIGINS: "https://www.momos.com",
};

const form = {
  firstName: "Ana",
  lastName: "Lopez",
  email: "ana@burgerco.com",
  company: "Burger Co",
  title: "VP Marketing",
  country: "US",
  locations: "6-49",
  website: "",
  region_tab: "na",
  elapsedMs: 15000,
  timezone: "America/Los_Angeles",
  utm_source: "google",
};

test("regions", () => {
  assert.equal(regionFor("US", "America/Los_Angeles"), "us_west");
  assert.equal(regionFor("US", "America/Denver"), "us_west");
  assert.equal(regionFor("US", "America/New_York"), "us_east");
  assert.equal(regionFor("US", "America/Chicago"), "us_east");
  assert.equal(regionFor("CA", "America/Vancouver"), "us_west");
  assert.equal(regionFor("MX", "America/Tijuana"), "us_west");
  assert.equal(regionFor("MX", "America/Mexico_City"), "us_east");
  assert.equal(regionFor("AE", "Asia/Dubai"), "emea");
  assert.equal(regionFor("GB", ""), "emea");
  assert.equal(regionFor("SG", ""), "apac");
  assert.equal(regionFor("OTHER", "Asia/Riyadh"), "emea");
  assert.equal(regionFor("OTHER", "Asia/Manila"), "apac");
  assert.equal(regionFor("OTHER", "America/Sao_Paulo"), "us_east");
  assert.equal(regionFor("OTHER", ""), "unknown");
});

test("every country in the form has a region", () => {
  assert.equal(regionFor("KE", "Europe/London"), "emea");
  assert.equal(regionFor("PL", "America/New_York"), "emea");
  assert.equal(regionFor("KZ", "Asia/Almaty"), "emea");
  assert.equal(regionFor("PK", "Europe/London"), "apac");
  assert.equal(regionFor("FJ", ""), "apac");
  // Latin America follows the time zone.
  assert.equal(regionFor("BR", "America/Sao_Paulo"), "us_east");
  assert.equal(regionFor("CO", "America/Los_Angeles"), "us_west");
});

test("IP state is the backup when the time zone is missing or foreign", () => {
  // Time zone wins when it is North American.
  assert.equal(regionFor("US", "America/New_York", { country: "US", regionCode: "CA" }), "us_east");
  // Travelling or odd browser settings: fall back to the IP state.
  assert.equal(regionFor("US", "Europe/London", { country: "US", regionCode: "CA" }), "us_west");
  assert.equal(regionFor("US", "", { country: "US", regionCode: "AZ" }), "us_west");
  assert.equal(regionFor("US", "", { country: "US", regionCode: "NY" }), "us_east");
  assert.equal(regionFor("CA", "", { country: "CA", regionCode: "BC" }), "us_west");
  assert.equal(regionFor("US", "", {}), "us_east");
  assert.equal(regionFor("OTHER", "", { country: "US", regionCode: "WA" }), "us_west");
  assert.equal(regionFor("OTHER", "", { country: "FR", regionCode: "IDF" }), "unknown");
});

test("instant routing", () => {
  assert.equal(instantRoute(form).ae, "james");
  assert.equal(instantRoute({ ...form, country: "AU", timezone: "Australia/Sydney" }).ae, "james");
  assert.equal(instantRoute({ ...form, timezone: "America/New_York" }).ae, "jill");
  assert.equal(instantRoute({ ...form, country: "AE" }).ae, "jill");
  assert.equal(instantRoute({ ...form, website: "http://spam" }).status, "spam");
  assert.equal(instantRoute({ ...form, elapsedMs: 900 }).status, "spam");
  assert.equal(instantRoute({ ...form, email: "x@mailinator.com" }).status, "spam");
  assert.equal(instantRoute({ ...form, locations: "1-5" }).status, "routed");
  assert.equal(instantRoute({ ...form, locations: "1-5" }).ae, "james");
});

test("instant routing is microseconds", () => {
  const n = 100_000;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) instantRoute(form);
  const us = ((performance.now() - t0) / n) * 1000;
  console.log(`instantRoute: ${us.toFixed(2)} microseconds`);
  assert.ok(us < 100);
});

// Fake Claude replies.
function claudeJson(model: string, out: unknown) {
  return Response.json({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model,
    content: [{ type: "text", text: JSON.stringify(out) }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  });
}

const fitOk = { icp_fit: "fit", confidence: 0.9, reason: "Burger chain with 18 locations.", hq_region: "us_west", brand_locations: "unknown" };
type Handler = (req: Request) => Response | Promise<Response>;

// Runs the Worker with Claude, DNS and Zapier faked out. Any homepage fetch is recorded in `pages`.
// `fit` answers the fit check (no tools), `claude` answers the research (has web search).
async function run(body: unknown, claude: Handler, opts: { fit?: Handler; env?: Env; cf?: Record<string, string> } = {}) {
  const sent: any[] = [];
  const fitCalls: any[] = [];
  const pages: string[] = [];
  const fit: Handler = opts.fit ?? (() => claudeJson("claude-haiku-5-5", fitOk));
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    if (req.url.includes("cloudflare-dns.com")) return Response.json({ Status: 0, Answer: [{}] });
    if (req.url.includes("hooks.zapier.com")) {
      sent.push(await req.json());
      return new Response("ok");
    }
    if (req.url.includes("api.anthropic.com")) {
      const json = (await req.clone().json()) as any;
      if (!json.tools) {
        fitCalls.push(json);
        return fit(req);
      }
      return claude(req);
    }
    if (req.url.startsWith("https://burgerco.com")) {
      pages.push(req.url);
      return new Response(
        '<html><head><title>Burger Co &amp; Friends | 18 Locations</title><meta name="description" content="Smash burgers across California."></head></html>',
        { headers: { "content-type": "text/html; charset=utf-8" } },
      );
    }
    throw new Error("unexpected fetch " + req.url);
  }) as typeof fetch;

  const waits: Promise<unknown>[] = [];
  try {
    const t0 = performance.now();
    const request = new Request("https://w.example", {
      method: "POST",
      headers: { "content-type": "text/plain", origin: "https://www.momos.com", "cf-connecting-ip": "203.0.113.7" },
      body: JSON.stringify(body),
    });
    // Cloudflare adds request.cf (the visitor's IP location). Fake it when a test needs it.
    if (opts.cf) Object.defineProperty(request, "cf", { value: opts.cf });
    const res = await worker.fetch(
      request,
      opts.env ?? env,
      { waitUntil: (p) => waits.push(p) },
    );
    const ms = performance.now() - t0;
    const json = (await res.json()) as { url: string };
    await Promise.all(waits);
    return { res, json, ms, sent, fitCalls, pages };
  } finally {
    globalThis.fetch = realFetch;
  }
}

const verification = {
  verdict: "verified",
  icp_fit: "fit",
  confidence: 0.92,
  company_name: "Burger Co",
  company_website: "https://burgerco.com",
  industry: "QSR",
  locations_claimed: "6-49",
  locations_found: "18",
  hq_country: "US",
  region: "us_west",
  person_matches_company: true,
  red_flags: [],
  summary: "Burger Co, 18-unit QSR in California. VP Marketing, work email.",
  sources: ["https://burgerco.com/locations"],
};

const claudeOk = async (req: Request) => {
  const body = (await req.json()) as any;
  assert.equal(body.model, "claude-haiku-5-5");
  assert.equal(body.fallbacks, undefined);
  assert.equal(body.tools[0].type, "web_search_20250305");
  return claudeJson("claude-haiku-5-5", verification);
};

test("RESEARCH_MODEL = opus researches with Opus and its fallback", async () => {
  let seen: any;
  const opus = async (req: Request) => {
    seen = await req.json();
    return claudeJson("claude-opus-5-5", verification);
  };
  const { sent } = await run(form, opus, { env: { ...env, RESEARCH_MODEL: "opus" } });
  assert.equal(seen.model, "claude-opus-5-5");
  assert.equal(seen.fallbacks, "default");
  assert.equal(seen.tools[0].type, "web_search_20260209");
  assert.equal(sent[0].verification.summary, verification.summary);
});

test("answers with the calendar, then sends Claude's JSON to Zapier", async () => {
  const { res, json, ms, sent } = await run(form, claudeOk);
  console.log(`worker answered in ${ms.toFixed(2)} ms`);
  assert.equal(json.url, env.JAMES_URL);
  assert.equal((json as any).ae, "james");
  assert.equal(res.headers.get("access-control-allow-origin"), "https://www.momos.com");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].routing.ae, "James");
  assert.equal(sent[0].routing.region_mismatch, false);
  assert.equal(sent[0].verification.verdict, "verified");
  assert.equal(sent[0].verification.locations_found, "18");
  assert.equal(sent[0].lead.job_title, "VP Marketing");
  assert.equal(sent[0].utm.utm_source, "google");
  assert.equal(sent[0].fit.icp_fit, "fit");
});

test("the fit check sees the form only, with no homepage lookup", async () => {
  const { fitCalls, pages } = await run(form, claudeOk);
  assert.equal(pages.length, 0);
  assert.equal(fitCalls.length, 1);
  assert.deepEqual(fitCalls[0].thinking, { type: "disabled" });
  assert.equal(fitCalls[0].output_config.effort, "low");
  assert.ok(fitCalls[0].max_tokens <= 200);
  const content = fitCalls[0].messages[0].content as string;
  assert.ok(content.includes('"email_domain": "burgerco.com"'));
  assert.ok(!content.includes("ana@burgerco.com"), "the full email is not sent to the gate");
});

test("personal email is flagged to Claude", async () => {
  const { json, fitCalls } = await run({ ...form, email: "ana@gmail.com" }, claudeOk);
  assert.equal(json.url, env.JAMES_URL);
  assert.ok((fitCalls[0].messages[0].content as string).includes('"personal_email": true'));
});

test("a personal email books only with 6+ locations; smaller ones get the popup and a follow-up", async () => {
  const route = (email: string, locations: unknown) => instantRoute({ ...form, email, locations: locations as string });
  for (const locations of ["6-49", "50-249", "250+", " 6–49 ", "250 +"]) assert.equal(route("ana@gmail.com", locations).status, "routed", `books: ${locations}`);
  for (const locations of ["1-5", "", undefined, "5", "10", "6 to 49", "lots"]) {
    const r = route("Ana@GMAIL.com ", locations);
    assert.equal(r.status, "follow_up", `popup: ${locations}`);
    assert.equal(r.ae, "james", "the region's AE still follows up");
  }
  assert.equal(route("ana@gmail.com", "1-5").reason, "personal email, 1-5 locations");
  assert.equal(route("ana@gmail.com", "").reason, "personal email, no location count");
  // Country versions and other free providers count too; company domains that only look similar don't.
  for (const email of ["a@yahoo.co.uk", "a@hotmail.com.au", "a@outlook.sg", "a@live.ca", "a@icloud.com", "a@proton.me", "a@qq.com", "a@comcast.net"]) assert.equal(route(email, "1-5").status, "follow_up", email);
  for (const email of ["a@burgerco.com", "a@gmailburgers.com", "a@outlookgroup.com", "a@live.nationco.com", "a@yahoo.burgerco.com"]) assert.equal(route(email, "1-5").status, "routed", email);
  for (const bad of ["Ana <a@gmail.com>", "a@gmail.com."]) assert.equal(route(bad, "1-5").status, "spam", `${bad} fails the email check first`);
  // Spam still wins over the rule.
  assert.equal(instantRoute({ ...form, email: "a@gmail.com", locations: "1-5", elapsedMs: 500 }).status, "spam");
  const { json, sent, fitCalls } = await run({ ...form, email: "ana@gmail.com", locations: "1-5" }, claudeOk);
  assert.equal(json.url, env.NOT_FIT_URL, "thank-you popup");
  assert.equal(fitCalls.length, 1, "Claude is asked if it knows the brand is bigger");
  assert.equal(sent[0].routing.status, "follow_up");
  assert.equal(sent[0].routing.reason, "personal email, 1-5 locations");
  assert.equal(sent[0].routing.ae, "James");
  const big = await run({ ...form, email: "ana@gmail.com", locations: "250 +" }, claudeOk);
  assert.equal(big.json.url === env.NOT_FIT_URL, false, "a big personal-email lead books");
});

test("a brand Claude knows is bigger than the form says books, and big ones take turns", async () => {
  const kv = () => {
    const store = new Map<string, string>();
    return { get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => void store.set(k, v) };
  };
  const knownSize = (brand_locations: string) => ({ fit: () => claudeJson("claude-haiku-5-5", { ...fitOk, brand_locations }) });

  // Gmail, form says 1-5, Claude knows the brand has 250+: books, and joins the round robin (Jill first).
  const withKv = { ...env, LEADS: kv() } as Env;
  const up = await run({ ...form, email: "ana@gmail.com", locations: "1-5" }, claudeOk, { ...knownSize("250+"), env: withKv });
  assert.equal(up.json.url, env.JILL_URL);
  assert.equal(up.sent[0].routing.status, "routed");
  assert.equal(up.sent[0].routing.reason, "claude: brand has 250+ locations (form said 1-5)");
  assert.equal(up.sent[0].routing.round_robin_reason, "50+ locations");

  // Claude knows the size but doubts the company: the reason keeps the doubt for the Slack post.
  const doubtful = { fit: () => claudeJson("claude-haiku-5-5", { ...fitOk, icp_fit: "maybe", confidence: 0.6, reason: "Might be a hotel group.", brand_locations: "250+" }) };
  const doubt = await run({ ...form, email: "ana@gmail.com", locations: "1-5" }, claudeOk, { ...doubtful, env: { ...env, LEADS: kv() } as Env });
  assert.equal(doubt.sent[0].routing.status, "routed");
  assert.equal(doubt.sent[0].routing.reason, "claude: brand has 250+ locations (form said 1-5); claude maybe 0.6: Might be a hotel group.");

  // Gmail, 1-5, Claude knows it's 6-49: books with the region's AE, no turn.
  const mid = await run({ ...form, email: "ana@gmail.com", locations: "1-5" }, claudeOk, { ...knownSize("6-49"), env: { ...env, LEADS: kv() } as Env });
  assert.equal(mid.json.url, env.JAMES_URL);
  assert.equal(mid.sent[0].routing.round_robin, false);

  // Gmail, 1-5, Claude doesn't know the brand: still the popup and a follow-up.
  const unknown = await run({ ...form, email: "ana@gmail.com", locations: "1-5" }, claudeOk, knownSize("unknown"));
  assert.equal(unknown.json.url, env.NOT_FIT_URL);
  assert.equal(unknown.sent[0].routing.reason, "personal email, 1-5 locations");

  // Company email, 1-5, Claude knows 50-249: a big brand, so it takes a turn.
  const company = await run({ ...form, locations: "1-5" }, claudeOk, { ...knownSize("50-249"), env: { ...env, LEADS: kv() } as Env });
  assert.equal(company.sent[0].routing.round_robin_reason, "50+ locations");

  // Claude never makes a lead smaller: the form says 250+, Claude says 6-49, still a turn.
  const never = await run({ ...form, locations: "250+" }, claudeOk, { ...knownSize("6-49"), env: { ...env, LEADS: kv() } as Env });
  assert.equal(never.sent[0].routing.round_robin_reason, "50+ locations");

  // The fit check fails: the Gmail 1-5 lead keeps its popup and its reason.
  const down = await run({ ...form, email: "ana@gmail.com", locations: "1-5" }, claudeOk, { fit: () => Response.json({ type: "error", error: { type: "overloaded_error", message: "busy" } }, { status: 529 }) });
  assert.equal(down.json.url, env.NOT_FIT_URL);
  assert.equal(down.sent[0].routing.reason, "personal email, 1-5 locations");
});

test("even a confident not_fit books the AE's calendar; only spam gets the popup", async () => {
  const notFit = { icp_fit: "not_fit", confidence: 0.95, reason: "Marketing agency, not F&B.", hq_region: "us_east", brand_locations: "unknown" };
  const { json, sent } = await run(form, claudeOk, { fit: () => claudeJson("claude-haiku-5-5", notFit) });
  assert.equal(json.url, env.JAMES_URL);
  assert.equal(sent[0].routing.status, "routed");
  assert.equal(sent[0].routing.ae, "James");
  assert.match(sent[0].routing.reason, /^claude not_fit 0\.95: Marketing agency/);
});

test("anything short of a confident not_fit books the AE, with the reason for Slack", async () => {
  for (const answer of [
    { icp_fit: "maybe", confidence: 0.9, reason: "Size unclear.", hq_region: "unknown", brand_locations: "unknown" },
    { icp_fit: "fit", confidence: 0.6, reason: "Probably a chain.", hq_region: "unknown", brand_locations: "unknown" },
    { icp_fit: "not_fit", confidence: 0.6, reason: "Hard to tell.", hq_region: "unknown", brand_locations: "unknown" },
  ]) {
    const { json, sent } = await run(form, claudeOk, { fit: () => claudeJson("claude-haiku-5-5", answer) });
    assert.equal(json.url, env.JAMES_URL, answer.reason);
    assert.equal(sent[0].routing.status, "routed");
    assert.equal(sent[0].routing.ae, "James");
    assert.match(sent[0].routing.reason, new RegExp(`claude ${answer.icp_fit} ${answer.confidence}`));
    assert.equal(sent[0].verification.verdict, "verified", "they are still researched");
    assert.equal(sent.length, 1, "unsure leads always reach Zapier, so they post to Slack");
  }
});

test("1-5 locations go through the ICP check like everyone else", async () => {
  const { json, sent, fitCalls } = await run({ ...form, locations: "1-5" }, claudeOk);
  assert.equal(json.url, env.JAMES_URL);
  assert.equal(fitCalls.length, 1);
  assert.equal(sent[0].routing.status, "routed");
  // Even a confident not_fit books.
  const notFit = { icp_fit: "not_fit", confidence: 0.95, reason: "Single food truck.", hq_region: "us_west", brand_locations: "unknown" };
  const turned = await run({ ...form, locations: "1-5" }, claudeOk, { fit: () => claudeJson("claude-haiku-5-5", notFit) });
  assert.equal(turned.json.url, env.JAMES_URL);
});

// A KV store for the round robin's turn.
const kvStore = () => {
  const store = new Map<string, string>();
  return { get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => void store.set(k, v) };
};

test("?tz= on the page URL overrides the browser time zone (for testing)", async () => {
  const fromVietnam = { ...form, country: "US", timezone: "Asia/Ho_Chi_Minh" };
  // No ?tz and no IP clue: the coast is unclear. Without a KV store there's no round robin, so Jill is the backup.
  assert.equal((await run(fromVietnam, claudeOk)).json.url, env.JILL_URL);
  const west = { ...fromVietnam, pageUrl: "https://www.momos.com/get-started-new?tz=America/Los_Angeles" };
  assert.equal((await run(west, claudeOk)).json.url, env.JAMES_URL);
  const east = { ...fromVietnam, pageUrl: "https://www.momos.com/get-started-new?tz=America/New_York" };
  assert.equal((await run(east, claudeOk)).json.url, env.JILL_URL);
});

test("more than 5 submissions a minute from one IP get the popup, with no Claude or Zapier", async () => {
  let calls = 0;
  const limiter = { limit: async () => ({ success: ++calls <= 5 }) };
  const limited = { ...env, SUBMIT_LIMIT: limiter };
  for (let i = 0; i < 5; i++) assert.equal((await run(form, claudeOk, { env: limited })).json.url, env.JAMES_URL);
  const sixth = await run(form, claudeOk, { env: limited });
  assert.equal(sixth.json.url, env.NOT_FIT_URL);
  assert.equal(sixth.sent.length, 0);
  assert.equal(sixth.fitCalls.length, 0);
});

test("an unclear region is guessed from the IP, then Jill and James take turns", async () => {
  const unclear = { ...form, country: "OTHER", timezone: "" };
  const withKv = { ...env, LEADS: kvStore() } as Env;

  // The visitor's IP is in Australia: APAC, James. No round robin.
  let r = await run(unclear, claudeOk, { cf: { country: "AU" }, env: withKv });
  assert.equal(r.json.url, env.JAMES_URL);
  assert.equal(r.sent[0].routing.region_guessed, true);
  assert.equal(r.sent[0].routing.round_robin, false);

  // No IP clue: round robin, whatever Claude thinks of the company's HQ. Jill first, then James.
  r = await run({ ...unclear, email: "a@one.com" }, claudeOk, { fit: () => claudeJson("claude-haiku-5-5", { ...fitOk, hq_region: "emea", brand_locations: "unknown" }), env: withKv });
  assert.equal(r.json.url, env.JILL_URL);
  assert.equal(r.sent[0].routing.region, "unknown");
  assert.equal(r.sent[0].routing.round_robin, true);
  assert.equal(r.sent[0].routing.round_robin_reason, "region unclear");
  r = await run({ ...unclear, email: "b@two.com" }, claudeOk, { env: withKv });
  assert.equal(r.json.url, env.JAMES_URL);
  assert.equal(r.sent[0].routing.status, "routed");

  // No KV store: no round robin, Jill is the backup so the lead is still routed.
  r = await run(unclear, claudeOk);
  assert.equal(r.json.url, env.JILL_URL);
  assert.equal(r.sent[0].routing.status, "routed");
});

test("US lead browsing from Vietnam: the coast is unclear, so Jill and James take turns", async () => {
  const fromVietnam = { ...form, country: "US", timezone: "Asia/Ho_Chi_Minh" };
  const withKv = { ...env, LEADS: kvStore() } as Env;
  const first = await run({ ...fromVietnam, email: "a@one.com" }, claudeOk, { cf: { country: "VN" }, env: withKv });
  const second = await run({ ...fromVietnam, email: "b@two.com" }, claudeOk, { cf: { country: "VN" }, env: withKv });
  assert.deepEqual([first.json.url, second.json.url], [env.JILL_URL, env.JAMES_URL]);
  assert.equal(second.sent[0].routing.round_robin_reason, "region unclear");
  // A US state from the IP (VPN to California) settles the coast: James, no round robin.
  const vpn = await run({ ...fromVietnam, email: "c@three.com" }, claudeOk, { cf: { country: "US", regionCode: "CA" }, env: withKv });
  assert.equal(vpn.json.url, env.JAMES_URL);
  assert.equal(vpn.sent[0].routing.round_robin, false);
});

test("a personal-email follow-up with an unclear region also takes a turn", async () => {
  const withKv = { ...env, LEADS: kvStore() } as Env;
  const gmail = { ...form, email: "sam@gmail.com", locations: "1-5", country: "OTHER", timezone: "" };
  const a = await run(gmail, claudeOk, { env: withKv });
  const b = await run({ ...gmail, email: "pat@gmail.com" }, claudeOk, { env: withKv });
  assert.equal(a.json.url, env.NOT_FIT_URL);
  assert.deepEqual([a.sent[0].routing.status, a.sent[0].routing.ae, b.sent[0].routing.ae], ["follow_up", "Jill", "James"]);
});

test("spam is decided before anything else: no Claude, no region", async () => {
  const { json, sent, fitCalls } = await run({ ...form, email: "x@mailinator.com" }, claudeOk);
  assert.equal(json.url, env.NOT_FIT_URL);
  assert.equal(fitCalls.length, 0);
  assert.equal(sent[0].routing.status, "spam");
  assert.equal(sent[0].routing.ae, "");
});

test("fit check failure still books the AE", async () => {
  const { json, sent } = await run(form, claudeOk, {
    fit: () => Response.json({ type: "error", error: { type: "overloaded_error", message: "busy" } }, { status: 529 }),
  });
  assert.equal(json.url, env.JAMES_URL);
  assert.equal(sent[0].routing.status, "routed");
  assert.equal(sent[0].routing.reason, "fit check unavailable");
  assert.equal(sent[0].fit.icp_fit, "unavailable");
});

test("slow fit check gives up after 3 seconds and still books the AE", async () => {
  const { json, ms } = await run(form, claudeOk, {
    fit: (req) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => resolve(claudeJson("claude-haiku-5-5", fitOk)), 10_000);
        req.signal.addEventListener("abort", () => {
          clearTimeout(t);
          reject(new DOMException("aborted", "AbortError"));
        });
      }),
  });
  console.log(`slow check answered in ${ms.toFixed(0)} ms`);
  assert.equal(json.url, env.JAMES_URL);
  assert.ok(ms < 3_500);
});

test("without ZAPIER_HOOK_URL nothing runs in the background", async () => {
  let opusCalled = false;
  const { json, sent } = await run(form, () => {
    opusCalled = true;
    return new Response("");
  }, { env: { ...env, ZAPIER_HOOK_URL: undefined } });
  assert.equal(json.url, env.JAMES_URL);
  assert.equal(sent.length, 0);
  assert.equal(opusCalled, false);
});

test("Claude failure still sends the lead to Zapier", async () => {
  const { json, sent } = await run(form, () => Response.json({ type: "error", error: { type: "overloaded_error", message: "busy" } }, { status: 529 }));
  assert.equal(json.url, env.JAMES_URL);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].verification.verdict, "unavailable");
});

test("spam skips Claude and goes to the not-fit page", async () => {
  let claudeCalled = false;
  const { json, sent, fitCalls } = await run({ ...form, website: "x" }, () => {
    claudeCalled = true;
    return new Response("");
  });
  assert.equal(json.url, env.NOT_FIT_URL);
  assert.equal(claudeCalled, false);
  assert.equal(fitCalls.length, 0);
  assert.equal(sent[0].routing.status, "spam");
});

test("bad body falls back to Jill", async () => {
  const res = await worker.fetch(new Request("https://w.example", { method: "POST", body: "nope" }), env, { waitUntil() {} });
  assert.equal(((await res.json()) as { url: string }).url, env.JILL_URL);
});
