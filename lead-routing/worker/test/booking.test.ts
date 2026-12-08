import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { RETRY_CRON, type Env } from "../src/index.ts";
import { checkUnbooked, emailsIn, formatWhen, handleBooking } from "../src/booking.ts";
import { bookingLine, inboundMessage, queueResearch, readBooking, reportInbound, retryResearch, type InboundLead, type Kv } from "../src/inbound.ts";

const SECRET = "s3cret";
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOUR_MS = MINUTES_PER_HOUR * MS_PER_MINUTE;
const T0 = Date.parse("2026-12-08T15:00:00Z");
const after = (hours: number) => T0 + hours * HOUR_MS;
const SURE = 0.9;
const RETRY_DUE_MINUTES = 2;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_UNAVAILABLE = 503;

// Plain text checks: the post contains, or ends with, exactly this text.
const has = (text: string, part: string) => assert.ok(text.includes(part), `expected ${JSON.stringify(part)} in:\n${text}`);
const lacks = (text: string, part: string) => assert.ok(!text.includes(part), `did not expect ${JSON.stringify(part)} in:\n${text}`);
const ends = (text: string, part: string) => assert.ok(text.endsWith(part), `expected to end with ${JSON.stringify(part)}:\n${text}`);

const lead = (over: Partial<InboundLead> = {}): InboundLead => ({
  firstName: "Sam",
  lastName: "Rivera",
  email: "Sam@TacoPlace.com",
  company: "Taco Place",
  title: "Owner",
  country: "US",
  locations: "6-49",
  status: "routed",
  reason: "ok",
  ae: "Jill",
  region: "us_east",
  fit: { icp_fit: "fit", confidence: SURE },
  research: { verdict: "verified", locations_found: "18", person_matches_company: true },
  utm: { source: "", campaign: "" },
  salesforce: { ok: true },
  ...over,
});

const fullKv = () => {
  const store = new Map<string, string>();
  const kv: Kv & { store: Map<string, string> } = {
    store,
    get: async (k) => store.get(k) ?? null,
    put: async (k, v) => void store.set(k, v),
    delete: async (k) => void store.delete(k),
    list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  };
  return kv;
};

const slackApi = () => {
  const calls: { method: string; body: Record<string, string> }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://slack.com/api/")) throw new Error(`unexpected ${url}`);
    const body = JSON.parse(String(init?.body));
    calls.push({ method: url.split("/api/")[1], body });
    return Response.json({ ok: true, ts: body.ts ?? "1700000000.000100", channel: "C0INBOUND1" });
  }) as typeof fetch;
  return { calls, restore: () => (globalThis.fetch = real) };
};

const env = (LEADS = fullKv()) => ({ SLACK_BOT_TOKEN: "x", INBOUND_SLACK_CHANNEL: "C0INBOUND1", AE_SLACK: "Jill=UJILL,James=UJAMES", BOOKING_HOOK_SECRET: SECRET, LEADS });

const booked = (body: Record<string, unknown>, key = SECRET) =>
  new Request("https://w.example/booked", { method: "POST", headers: { "x-booking-key": key }, body: JSON.stringify(body) });

test("emails and times from the Zap", () => {
  assert.deepEqual(emailsIn("Jill <jill@momos.com>, sam@tacoplace.com; SAM@tacoplace.com"), ["jill@momos.com", "sam@tacoplace.com"]);
  assert.deepEqual(emailsIn(["a@x.com", "b@y.co.uk"]), ["a@x.com", "b@y.co.uk"]);
  assert.deepEqual(emailsIn(undefined), []);
  assert.equal(formatWhen("2026-12-09T14:00:00-05:00", "America/New_York"), "Wed, Dec 9, 2:00 PM EST");
  assert.equal(formatWhen("2026-12-09T14:00:00-05:00"), "Wed, Dec 9, 2:00 PM GMT-5");
  assert.equal(formatWhen("2026-12-09T14:00:00+05:30"), "Wed, Dec 9, 2:00 PM GMT+5:30");
  assert.equal(formatWhen("2026-12-09T19:00:00Z"), "Wed, Dec 9, 7:00 PM UTC");
  assert.equal(formatWhen("2026-12-09T14:00:00-05:00", "Not/AZone"), "Wed, Dec 9, 2:00 PM GMT-5");
  assert.equal(formatWhen("soon"), "soon");
});

test("the booking line says only what the calendar says", () => {
  assert.equal(bookingLine(lead(), { state: "waiting" }), "⏳ Sent to Jill's calendar. Not booked yet.");
  assert.equal(bookingLine(lead(), { state: "booked", ae: "Jill", when: "Wed, Dec 9, 2:00 PM EST" }), "✅ Booked with Jill: Wed, Dec 9, 2:00 PM EST");
  assert.equal(bookingLine(lead(), { state: "no_booking" }), "❌ Not booked after 24 hours. Email them.");
  assert.equal(bookingLine(lead(), { state: "cancelled", ae: "Jill", when: "Wed, Dec 9" }), "🚫 Cancelled the Wed, Dec 9 call with Jill. Email them.");
  lacks(inboundMessage(lead({ status: "follow_up" }), null, { state: "waiting" }), "calendar."); // no calendar was shown
});

test("a routed lead posts as not booked yet, then the Zap marks it booked", async () => {
  const slack = slackApi();
  const e = env();
  try {
    await reportInbound(lead(), e, new Date(T0));
    ends(slack.calls[0].body.text, "\n⏳ Sent to Jill's calendar. Not booked yet.\n👉 <@UJILL> follow up.");
    assert.equal((await readBooking(e.LEADS, "sam@tacoplace.com"))?.booking.state, "waiting");

    const res = await handleBooking(booked({ ae: "Jill's calendar", attendees: "jill@momos.com, sam@tacoplace.com", start: "2026-12-09T14:00:00-05:00", time_zone: "America/New_York", event_id: "ev1" }), e);
    assert.deepEqual(await res.json(), { matched: 1 });
    const update = slack.calls.find((c) => c.method === "chat.update")!;
    assert.equal(update.body.ts, "1700000000.000100");
    ends(update.body.text, "\n✅ Booked with Jill: Wed, Dec 9, 2:00 PM EST\n👉 <@UJILL> follow up.");
    const reply = slack.calls.at(-1)!;
    assert.equal(reply.body.thread_ts, "1700000000.000100");
    assert.equal(reply.body.text, "<@UJILL> ✅ Sam Rivera (Taco Place) booked Wed, Dec 9, 2:00 PM EST.");

    // The same event again changes nothing.
    const before = slack.calls.length;
    await handleBooking(booked({ ae: "Jill", attendees: "sam@tacoplace.com", start: "2026-12-09T14:00:00-05:00", time_zone: "America/New_York", event_id: "ev1" }), e);
    assert.equal(slack.calls.length, before);

    // Booked, so the 24-hour check leaves it alone.
    assert.deepEqual(await checkUnbooked(e, after(25)), { unbooked: 0 });
    assert.equal([...e.LEADS.store.keys()].filter((k) => k.startsWith("nobook:")).length, 0);

    // Cancelled.
    await handleBooking(booked({ ae: "Jill", attendees: "sam@tacoplace.com", event_id: "ev1", status: "cancelled" }), e);
    has(slack.calls.find((c, i) => i >= before && c.method === "chat.update")!.body.text, "\n🚫 Cancelled the Wed, Dec 9, 2:00 PM EST call with Jill. Email them.\n");
    assert.equal(slack.calls.at(-1)!.body.text, "<@UJILL> 🚫 Sam Rivera (Taco Place) cancelled the Wed, Dec 9, 2:00 PM EST call. Email them.");
  } finally {
    slack.restore();
  }
});

test("a booking on the other AE's calendar says so and tags them", async () => {
  const slack = slackApi();
  const e = env();
  try {
    await reportInbound(lead(), e, new Date(T0));
    await handleBooking(booked({ ae: "James", attendees: ["sam@tacoplace.com"], start: "2026-12-09T11:00:00-08:00", time_zone: "America/Los_Angeles" }), e);
    has(slack.calls.find((c) => c.method === "chat.update")!.body.text, "✅ Booked with James: Wed, Dec 9, 11:00 AM PST\n👉 <@UJILL> follow up");
    assert.equal(slack.calls.at(-1)!.body.text, "<@UJAMES> ✅ Sam Rivera (Taco Place) booked Wed, Dec 9, 11:00 AM PST with James.");
  } finally {
    slack.restore();
  }
});

test("no booking after 24 hours: the post and a thread reply say so", async () => {
  const slack = slackApi();
  const e = env();
  try {
    await reportInbound(lead(), e, new Date(T0));
    assert.deepEqual(await checkUnbooked(e, after(23)), { unbooked: 0 });
    assert.equal(slack.calls.length, 1);
    assert.deepEqual(await checkUnbooked(e, after(24)), { unbooked: 1 });
    has(slack.calls.find((c) => c.method === "chat.update")!.body.text, "\n❌ Not booked after 24 hours. Email them.\n");
    assert.equal(slack.calls.at(-1)!.body.text, "<@UJILL> ❌ Sam Rivera (Taco Place) hasn't booked a time after 24 hours. Email them.");
    assert.deepEqual(await checkUnbooked(e, after(30)), { unbooked: 0 }, "flagged once");
    // A late booking still turns it green.
    await handleBooking(booked({ ae: "Jill", attendees: "sam@tacoplace.com", start: "2026-12-12T14:00:00-05:00" }), e);
    has(slack.calls.filter((c) => c.method === "chat.update").at(-1)!.body.text, "✅ Booked with Jill: Sat, Dec 12, 2:00 PM GMT-5");
  } finally {
    slack.restore();
  }
});

test("the endpoint needs the secret, and ignores events with no lead", async () => {
  const slack = slackApi();
  const e = env();
  try {
    assert.equal((await handleBooking(booked({ attendees: "sam@tacoplace.com" }, "wrong"), e)).status, HTTP_UNAUTHORIZED);
    assert.equal((await handleBooking(booked({ attendees: "sam@tacoplace.com" }), { ...e, BOOKING_HOOK_SECRET: "" })).status, HTTP_UNAVAILABLE);
    assert.equal((await handleBooking(new Request("https://w.example/booked", { method: "POST", headers: { "x-booking-key": SECRET }, body: "nope" }), e)).status, HTTP_BAD_REQUEST);
    assert.deepEqual(await (await handleBooking(booked({ ae: "Jill", attendees: "team@momos.com", start: "2026-12-09T14:00:00Z" }), e)).json(), { matched: 0 });
    assert.equal(slack.calls.length, 0);
  } finally {
    slack.restore();
  }
});

test("without the secret, posts say bookings aren't tracked and nothing is saved", async () => {
  const slack = slackApi();
  const e = { ...env(), BOOKING_HOOK_SECRET: "" };
  try {
    await reportInbound(lead(), e, new Date(T0));
    has(slack.calls[0].body.text, "📅 Sent to Jill's calendar. Bookings aren't tracked.");
    assert.equal(await readBooking(e.LEADS, "sam@tacoplace.com"), null);
  } finally {
    slack.restore();
  }
});

test("the research retry keeps the booking state in the post", async () => {
  const slack = slackApi();
  const e = env();
  try {
    const pending = lead({ research: { verdict: "pending" } });
    const posted = await reportInbound(pending, e, new Date(T0));
    await queueResearch(e, { lead: pending, form: {}, instant: {}, channel: posted.channel!, ts: posted.ts! }, T0);
    await handleBooking(booked({ ae: "Jill", attendees: "sam@tacoplace.com", start: "2026-12-09T14:00:00-05:00", time_zone: "America/New_York" }), e);
    await retryResearch(e, async () => ({ verdict: "verified", locations_found: "72" }), T0 + RETRY_DUE_MINUTES * MS_PER_MINUTE);
    const last = slack.calls.filter((c) => c.method === "chat.update").at(-1)!;
    has(last.body.text, "🏬 72 locations");
    has(last.body.text, "✅ Booked with Jill: Wed, Dec 9, 2:00 PM EST");
    assert.equal((await readBooking(e.LEADS, "sam@tacoplace.com"))?.lead.research.locations_found, "72");
  } finally {
    slack.restore();
  }
});

test("the Worker routes /booked and runs the 24-hour check on the 5-minute cron", async () => {
  const slack = slackApi();
  const LEADS = fullKv();
  const e = { ...env(LEADS), ANTHROPIC_API_KEY: "k", JAMES_URL: "j", JILL_URL: "j", NOT_FIT_URL: "n", ALLOWED_ORIGINS: "" } as Env;
  try {
    await reportInbound(lead(), e, new Date(T0));
    const res = await worker.fetch(booked({ ae: "Jill", attendees: "nobody@x.com" }), e, { waitUntil: () => {} });
    assert.deepEqual(await res.json(), { matched: 0 });
    const waits: Promise<unknown>[] = [];
    await worker.scheduled({ scheduledTime: after(24), cron: RETRY_CRON }, e, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    has(slack.calls.at(-1)!.body.text, "hasn't booked a time after 24 hours");
  } finally {
    slack.restore();
  }
});

test("the 24-hour check doesn't undo a booking that lands while it runs", async () => {
  const slack = slackApi();
  const e = env();
  try {
    await reportInbound(lead(), e, new Date(T0));
    const key = "booking:sam@tacoplace.com";
    // The check reads "waiting"; the booking Zap saves "booked" right after that read.
    const realGet = e.LEADS.get;
    let reads = 0;
    e.LEADS.get = async (k: string) => {
      const value = await realGet(k);
      if (k === key && ++reads === 1 && value) {
        const rec = JSON.parse(value);
        e.LEADS.store.set(key, JSON.stringify({ ...rec, booking: { state: "booked", ae: "Jill", when: "Wed, Dec 9, 2:00 PM EST" } }));
      }
      return value;
    };
    assert.deepEqual(await checkUnbooked(e, after(24)), { unbooked: 0 });
    assert.equal((await readBooking(e.LEADS, "sam@tacoplace.com"))?.booking.state, "booked");
    assert.equal(slack.calls.filter((c) => c.method === "chat.update").length, 0, "no ❌ edit");
  } finally {
    slack.restore();
  }
});
