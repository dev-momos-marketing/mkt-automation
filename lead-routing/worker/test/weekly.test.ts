import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { WEEKLY_CRON, type Env } from "../src/index.ts";
import { reportInbound, saveBooking, type InboundLead, type Kv } from "../src/inbound.ts";
import { lastWeek, weekBookings, weeklyMessage, weekSplit, weeklyReport } from "../src/weekly.ts";
import type { Booking } from "../src/inbound.ts";

// Monday Dec 7, 2026, 13:00 UTC: the report covers Mon Nov 30 to Sun Dec 6.
const MONDAY = new Date("2026-12-07T13:00:00Z");
const IN_WEEK = new Date("2026-12-02T10:00:00Z");
const BEFORE_WEEK = new Date("2026-11-29T10:00:00Z");

// A sample week for the post's wording.
const JILL = { routed: 12, followUps: 2, bigBrands: 2, unclear: 1, booked: 9, notBooked: 2, cancelled: 1 };
const JAMES = { routed: 11, followUps: 1, bigBrands: 3, unclear: 1, booked: 8, notBooked: 3 };
const TWO = 2;

const lead = (over: Partial<InboundLead> = {}): InboundLead => ({
  firstName: "Sam", lastName: "Rivera", email: "sam@tacoplace.com", company: "Taco Place", title: "Owner",
  country: "US", locations: "6-49", status: "routed", reason: "ok", ae: "Jill", region: "us_east",
  fit: { icp_fit: "fit" }, research: { verdict: "verified" }, utm: { source: "", campaign: "" }, salesforce: { ok: true },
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
  const posts: { channel: string; text: string }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://slack.com/api/")) throw new Error(`unexpected ${url}`);
    const body = JSON.parse(String(init?.body));
    if (url.endsWith("chat.postMessage")) posts.push(body);
    return Response.json({ ok: true, ts: "1.1", channel: body.channel });
  }) as typeof fetch;
  return { posts, restore: () => (globalThis.fetch = real) };
};

test("last week is Monday to Sunday before the report day", () => {
  const w = lastWeek(MONDAY);
  assert.equal(w.start.toISOString(), "2026-11-30T00:00:00.000Z");
  assert.equal(w.end.toISOString(), "2026-12-07T00:00:00.000Z");
});

test("the post shows each AE's leads, turns and bookings", () => {
  const text = weeklyMessage(
    lastWeek(MONDAY),
    {
      Jill: { routed: JILL.routed, follow_up: JILL.followUps, turn_size: JILL.bigBrands, turn_unclear: JILL.unclear },
      James: { routed: JAMES.routed, follow_up: JAMES.followUps, turn_size: JAMES.bigBrands, turn_unclear: JAMES.unclear },
    },
    {
      Jill: { booked: JILL.booked, no_booking: JILL.notBooked, cancelled: JILL.cancelled, waiting: 0 },
      James: { booked: JAMES.booked, no_booking: JAMES.notBooked, cancelled: 0, waiting: 0 },
    },
    true,
  );
  assert.equal(text, [
    "📊 *Lead split, Nov 30 – Dec 6*",
    "• *Jill*: 12 demo leads (3 by turn: 2 big brands, 1 unclear region) · 2 email follow-ups",
    "    9 booked · 2 not booked · 1 cancelled",
    "• *James*: 11 demo leads (4 by turn: 3 big brands, 1 unclear region) · 1 email follow-up",
    "    8 booked · 3 not booked",
  ].join("\n"));
});

test("without booking tracking, the post says it shows leads only", () => {
  const text = weeklyMessage(lastWeek(MONDAY), { James: { routed: 1, follow_up: 0, turn_size: 0, turn_unclear: 0 } }, {}, false);
  assert.equal(text, [
    "📊 *Lead split, Nov 30 – Dec 6*",
    "• *Jill*: 0 demo leads",
    "• *James*: 1 demo lead",
    "_Bookings aren't tracked yet, so this shows leads only._",
  ].join("\n"));
});

test("the daily counts add up per AE, with the round robin reasons", async () => {
  const LEADS = fullKv();
  const slack = slackApi();
  const env = { LEADS };
  try {
    await reportInbound(lead(), env, IN_WEEK);
    await reportInbound(lead({ email: "a@x.com", roundRobin: true, roundRobinReason: "50+ locations" }), env, IN_WEEK);
    await reportInbound(lead({ email: "b@x.com", ae: "James", roundRobin: true, roundRobinReason: "region unclear" }), env, IN_WEEK);
    await reportInbound(lead({ email: "c@gmail.com", ae: "James", status: "follow_up" }), env, IN_WEEK);
    await reportInbound(lead({ email: "d@x.com", status: "spam", ae: "" }), env, IN_WEEK);
    await reportInbound(lead({ email: "e@x.com" }), env, BEFORE_WEEK);
    assert.deepEqual(await weekSplit(LEADS, lastWeek(MONDAY)), {
      Jill: { routed: TWO, follow_up: 0, turn_size: 1, turn_unclear: 0 },
      James: { routed: 1, follow_up: 1, turn_size: 0, turn_unclear: 1 },
    });
  } finally {
    slack.restore();
  }
});

test("bookings are counted for the week's leads only, under the routed AE", async () => {
  const LEADS = fullKv();
  const rec = (email: string, ae: string, sent: Date, booking: Booking) => saveBooking(LEADS, { lead: lead({ email, ae }), channel: "C1", ts: "1", sent: sent.getTime(), booking });
  await rec("a@x.com", "Jill", IN_WEEK, { state: "booked", ae: "James", when: "Wed" });
  await rec("b@x.com", "Jill", IN_WEEK, { state: "no_booking" });
  await rec("c@x.com", "James", IN_WEEK, { state: "cancelled", ae: "James", when: "Thu" });
  await rec("d@x.com", "James", IN_WEEK, { state: "waiting" });
  await rec("e@x.com", "Jill", BEFORE_WEEK, { state: "booked", ae: "Jill", when: "Sun" });
  assert.deepEqual(await weekBookings(LEADS, lastWeek(MONDAY)), {
    Jill: { booked: 1, no_booking: 1, cancelled: 0, waiting: 0 },
    James: { booked: 0, no_booking: 0, cancelled: 1, waiting: 1 },
  });
});

test("the Monday cron posts to the weekly channel, or the inbound channel", async () => {
  const slack = slackApi();
  try {
    const LEADS = fullKv();
    await reportInbound(lead(), { LEADS }, IN_WEEK);
    const base = { ANTHROPIC_API_KEY: "k", JAMES_URL: "j", JILL_URL: "j", NOT_FIT_URL: "n", ALLOWED_ORIGINS: "", SLACK_BOT_TOKEN: "x", INBOUND_SLACK_CHANNEL: "C0INBOUND", LEADS } as Env;
    const waits: Promise<unknown>[] = [];
    await worker.scheduled({ scheduledTime: MONDAY.getTime(), cron: WEEKLY_CRON }, base, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    assert.equal(slack.posts.length, 1);
    assert.equal(slack.posts[0].channel, "C0INBOUND");
    assert.ok(slack.posts[0].text.includes("• *Jill*: 1 demo lead"));
    assert.deepEqual(await weeklyReport({ ...base, WEEKLY_REPORT_CHANNEL: "C0WEEKLY" }, MONDAY), { sent: true });
    assert.equal(slack.posts[1].channel, "C0WEEKLY");
    assert.deepEqual(await weeklyReport({ LEADS }, MONDAY), { sent: false }, "no token, no post");
  } finally {
    slack.restore();
  }
});
