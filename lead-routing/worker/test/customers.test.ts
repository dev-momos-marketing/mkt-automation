import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { DAILY_CRON, type Env } from "../src/index.ts";
import { buildList, CUSTOMERS_KEY, matchCustomer, normalName, siteDomain, STALE_MS, syncCustomers, syncIfStale } from "../src/customers.ts";
import type { Kv } from "../src/inbound.ts";

const accounts = [
  { Id: "A1", Name: "Taco Place (US), Inc.", Website: "https://www.tacoplace.com/menu", AccountManager__c: "U1" },
  { Id: "A2", Name: "Noodle Bar", Website: null, AccountManager__c: "U2" },
  { Id: "A3", Name: "Pho House", Website: "https://facebook.com/phohouse", AccountManager__c: null },
];
const contacts = [
  { Email: "Kim@NoodleGroup.com", AccountId: "A2" },
  { Email: "kim.owner@gmail.com", AccountId: "A2" },
  { Email: "helper@momos.com", AccountId: "A2" },
];
const users = [
  { Id: "U1", Name: "Morgan Lee", Email: "morgan@momos.com", IsActive: true },
  { Id: "U2", Name: "Gone Person", Email: "gone@momos.com", IsActive: false },
];
const list = buildList(accounts, contacts, users, 1);
const by = (email: string, company = "Something Else") => matchCustomer({ email, company }, list)?.by ?? null;

test("names and websites are cleaned up", () => {
  assert.equal(normalName("Taco Place (US), Inc."), "taco place");
  assert.equal(normalName("Café Müller Pte. Ltd."), "cafe muller");
  assert.equal(normalName("Ben & Jo's"), "ben and jos");
  assert.equal(siteDomain("www.TacoPlace.com/menu"), "tacoplace.com");
  assert.equal(siteDomain("not a site"), "");
});

test("a customer is matched by contact email, domain, or name plus domain", () => {
  assert.equal(by("new@tacoplace.com"), "domain");
  assert.equal(by("new@us.tacoplace.com"), "domain");
  assert.equal(by("someone@noodlegroup.com"), "domain", "domain learned from a contact");
  assert.equal(by("KIM.owner@gmail.com"), "email");
  assert.equal(by("jo@pho-house.com.au", "Pho House"), "name and domain");
});

test("a name alone is only a hint, and shared domains never match", () => {
  assert.equal(by("jo@gmail.com", "taco place"), "name");
  assert.equal(by("jo@franchisegroup.com", "Taco Place"), "name");
  assert.equal(by("other@gmail.com"), null, "one Gmail contact doesn't make every Gmail a customer");
  assert.equal(by("jo@facebook.com"), null);
  assert.equal(by("staff@momos.com", "Taco Place"), null, "staff can test the form");
  assert.equal(by("jo@nottacoplace.com"), null);
  assert.equal(by("jo@x.com", "constructor"), null);
  assert.equal(matchCustomer({ email: "new@tacoplace.com" }, null), null);
});

test("an inactive account manager isn't used", () => {
  assert.equal(matchCustomer({ email: "new@tacoplace.com" }, list)?.manager, "Morgan Lee");
  assert.equal(matchCustomer({ email: "someone@noodlegroup.com" }, list)?.manager, "");
});

function fakeKv(start: Record<string, string> = {}) {
  const store = new Map(Object.entries(start));
  const kv: Kv = { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) };
  return { kv, store };
}

const base = {
  ANTHROPIC_API_KEY: "k",
  ZAPIER_HOOK_URL: "https://hooks.zapier.com/x",
  JAMES_URL: "https://james.example",
  JILL_URL: "https://jill.example",
  NOT_FIT_URL: "https://www.momos.com/thank-you",
  ALLOWED_ORIGINS: "https://www.momos.com",
  SLACK_BOT_TOKEN: "xoxb",
  INBOUND_SLACK_CHANNEL: "C1",
  SF_DOMAIN: "x.my.salesforce.com",
  SF_CLIENT_ID: "id",
  SF_CLIENT_SECRET: "secret",
} satisfies Partial<Env>;

type Fake = { slackOk?: boolean; accounts?: unknown[]; contactsFail?: boolean };
async function withFetch<T>(fake: Fake, run: () => Promise<T>) {
  const calls = { posts: [] as any[], zapier: [] as any[], claude: 0, soql: [] as string[] };
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/oauth2/token")) return Response.json({ access_token: "t", instance_url: "https://sf.example" });
    if (url === "https://sf.example/page2") return Response.json({ records: accounts.slice(1) });
    if (url.startsWith("https://sf.example/")) {
      const q = new URL(url).searchParams.get("q")!;
      calls.soql.push(q);
      if (q.includes("FROM Account")) return Response.json(fake.accounts ? { records: fake.accounts } : { records: accounts.slice(0, 1), nextRecordsUrl: "/page2" });
      if (q.includes("FROM Contact")) return fake.contactsFail ? new Response("no access", { status: 400 }) : Response.json({ records: contacts });
      if (q.includes("FROM User")) return Response.json({ records: users });
      return Response.json({ records: [] });
    }
    if (url.includes("users.lookupByEmail")) return Response.json({ ok: true, user: { id: "UMORGAN" } });
    if (url.includes("slack.com/api/chat.postMessage")) {
      calls.posts.push(JSON.parse(String(init?.body)));
      return Response.json(fake.slackOk === false ? { ok: false, error: "nope" } : { ok: true, ts: "1", channel: "C1" });
    }
    if (url.includes("hooks.zapier.com")) return calls.zapier.push(JSON.parse(String(init?.body))), new Response("ok");
    if (url.includes("anthropic.com")) return calls.claude++, new Response("no", { status: 400 });
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
  try {
    return { out: await run(), ...calls };
  } finally {
    globalThis.fetch = real;
  }
}

const form = { firstName: "Ana", lastName: "Lopez", email: "ana@tacoplace.com", company: "Taco Place", title: "COO", country: "US", locations: "50-249", customerPopup: true, elapsedMs: 9000, timezone: "America/New_York" };
async function submit(body: unknown, env: Env) {
  const waits: Promise<unknown>[] = [];
  const res = await worker.fetch(new Request("https://w.example", { method: "POST", headers: { origin: "https://www.momos.com" }, body: JSON.stringify(body) }), env, { waitUntil: (p) => waits.push(p) });
  const json = (await res.json()) as { url: string; status: string; ae: string | null };
  await Promise.all(waits);
  return json;
}
const saved = () => fakeKv({ [CUSTOMERS_KEY]: JSON.stringify(list) });

test("a customer gets the popup, their account manager is tagged, and no lead is made", async () => {
  const { kv, store } = saved();
  const r = await withFetch({}, () => submit(form, { ...base, LEADS: kv }));
  assert.deepEqual(r.out, { url: base.NOT_FIT_URL, status: "customer", ae: null, region: null }, "nothing about the account goes to the browser");
  assert.equal(r.claude, 0);
  assert.equal(r.zapier.length, 0);
  assert.equal(r.posts.length, 1);
  assert.match(r.posts[0].text, /already a customer/);
  assert.match(r.posts[0].text, /👉 <@UMORGAN> email them/);
  assert.ok(![...store.keys()].some((k) => k.startsWith("rr") || k.startsWith("booking")), "no round robin turn, no booking tracking");
});

test("if Slack fails, the customer's request still goes to Zapier", async () => {
  const r = await withFetch({ slackOk: false }, () => submit(form, { ...base, LEADS: saved().kv }));
  assert.equal(r.zapier.length, 1);
  assert.equal(r.zapier[0].routing.status, "customer");
});

test("only the name matches: they still book, and the post says to check", async () => {
  const r = await withFetch({}, () => submit({ ...form, email: "ana@franchisegroup.com", locations: "6-49" }, { ...base, LEADS: saved().kv }));
  assert.equal(r.out.status, "routed");
  assert.equal(r.out.url, base.JILL_URL);
  assert.match(r.posts[0].text, /⚠️ May already be a customer: Taco Place \(US\), Inc\. \(account manager Morgan Lee\)/);
});

test("spam from a customer's domain is still spam, and a broken list never blocks a lead", async () => {
  const spam = await withFetch({}, () => submit({ ...form, website: "x" }, { ...base, LEADS: saved().kv }));
  assert.equal(spam.out.status, "spam");
  const broken = await withFetch({}, () => submit({ ...form, locations: "6-49" }, { ...base, LEADS: fakeKv({ [CUSTOMERS_KEY]: "{oops" }).kv }));
  assert.equal(broken.out.status, "routed");
});

test("the sync reads every page and saves the list", async () => {
  const { kv, store } = fakeKv();
  const r = await withFetch({}, () => syncCustomers({ ...base, LEADS: kv, CUSTOMER_STAGES: "Adoption, Expansion" }, 5));
  assert.deepEqual(r.out, { ok: true, accounts: 3, problems: [] });
  assert.match(r.soql[0], /Account_Stage__c IN \('Adoption', 'Expansion'\)/);
  assert.deepEqual(JSON.parse(store.get(CUSTOMERS_KEY)!), JSON.parse(JSON.stringify({ ...list, synced: 5 })));
});

test("a failed or partial sync keeps the last good list", async () => {
  for (const fake of [{ accounts: [] }, { contactsFail: true }]) {
    const { kv, store } = saved();
    const before = store.get(CUSTOMERS_KEY);
    const r = await withFetch(fake, () => syncCustomers({ ...base, LEADS: kv }));
    assert.equal(r.out.ok, false);
    assert.equal(store.get(CUSTOMERS_KEY), before);
  }
  // First sync without contact access: websites and names are better than nothing.
  const { kv, store } = fakeKv();
  const r = await withFetch({ contactsFail: true }, () => syncCustomers({ ...base, LEADS: kv }));
  assert.equal(r.out.ok, true);
  assert.equal(r.out.problems.length, 1);
  assert.ok(store.has(CUSTOMERS_KEY));
});

test("the daily cron syncs and reports a failure; the other cron only fills a gap", async () => {
  const { kv, store } = saved();
  const waits: Promise<unknown>[] = [];
  const daily = await withFetch({ accounts: [] }, async () => {
    await worker.scheduled({ scheduledTime: Date.now(), cron: DAILY_CRON }, { ...base, LEADS: kv }, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  });
  assert.ok(daily.posts.some((p) => /Customer list didn't refresh/.test(p.text)));

  const fresh = await withFetch({}, () => syncIfStale({ ...base, LEADS: kv }, 1 + STALE_MS));
  assert.equal(fresh.soql.length, 0);
  await withFetch({}, () => syncIfStale({ ...base, LEADS: kv }, 2 + STALE_MS));
  assert.equal(JSON.parse(store.get(CUSTOMERS_KEY)!).synced, 2 + STALE_MS);
});

test("an old form without the customer popup books as usual, and the post says they're a customer", async () => {
  const r = await withFetch({}, () => submit({ ...form, customerPopup: undefined, locations: "6-49" }, { ...base, LEADS: saved().kv }));
  assert.equal(r.out.status, "routed");
  assert.match(r.posts[0].text, /⚠️ Already a customer: .*loop in the account manager/);
});

test("a personal email under 6 locations never posts to the channel, and is sent once a week", async () => {
  const env = { ...base, LEADS: saved().kv, SMALL_LEADS_TO: "UOWNER" };
  const small = { ...form, email: "someone@gmail.com", company: "Corner Cafe", locations: "1-5" };
  const first = await withFetch({}, () => submit(small, env));
  assert.equal(first.out.status, "follow_up");
  assert.equal(first.zapier.length, 1, "still goes to Salesforce");
  assert.deepEqual(first.posts.map((p) => p.channel), ["UOWNER"]);
  const again = await withFetch({}, () => submit(small, env));
  assert.equal(again.posts.length, 0);
});
