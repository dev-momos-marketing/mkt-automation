import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarEmail, emailSmallLead, digestMessage, followUpDigest, handleInboundEmail, questionEmail, readFollowUp, replyText, sendFollowUp, verifySvix, type FollowUp, type FollowUpEnv, type ReplyVerdict } from "../src/followup.ts";
import { inboundMessage, readBooking, type InboundLead, type Kv } from "../src/inbound.ts";
import { handleBooking } from "../src/booking.ts";

// A Svix secret is "whsec_" plus base64 key bytes.
const SECRET = `whsec_${btoa("momos-test-signing-key")}`;
const MS_PER_SECOND = 1000;
const STALE_SECONDS = 600;
const HTTP_UNAUTHORIZED = 401;
const HTTP_UNAVAILABLE = 503;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const OLD_DAYS = 2;
const LATER_DAYS = 3;
const HTTP_UNPROCESSABLE = 422;
const T0 = Date.parse("2026-12-08T10:00:00Z");

const lead = (over: Partial<InboundLead> = {}): InboundLead => ({
  firstName: "Sam", lastName: "Rivera", email: "sam@gmail.com", company: "Taco Place", title: "Owner",
  country: "US", locations: "1-5", status: "follow_up", reason: "personal email, 1-5 locations", ae: "Jill", region: "us_east",
  fit: { icp_fit: "maybe" }, research: { verdict: "verified", summary: "Taco shop group." }, utm: { source: "", campaign: "" }, salesforce: { ok: true },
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

type Call = { url: string; body: Record<string, unknown> };

// Fakes Resend (send, and one received email) and Slack.
const fakeApis = (received = { text: "We're Taco Place, 40 stores across Texas.\n\nOn Tue, Momos wrote:\n> Hi Sam" }, resendOk = true) => {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ url, body });
    if (url === "https://api.resend.com/emails") return resendOk ? Response.json({ id: "em_1" }) : new Response("nope", { status: HTTP_UNPROCESSABLE });
    if (url.startsWith("https://api.resend.com/emails/receiving/")) return Response.json(received);
    if (url.startsWith("https://slack.com/api/")) return Response.json({ ok: true, ts: "1.1", channel: "C1" });
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
  const of = (prefix: string) => calls.filter((c) => c.url.startsWith(prefix));
  return { calls, emails: () => of("https://api.resend.com/emails").filter((c) => c.url === "https://api.resend.com/emails"), slack: () => of("https://slack.com/api/"), restore: () => (globalThis.fetch = real) };
};

const env = (LEADS = fullKv()): FollowUpEnv & { LEADS: ReturnType<typeof fullKv> } => ({
  ANTHROPIC_API_KEY: "k", JAMES_URL: "https://cal.example/james", JILL_URL: "https://cal.example/jill",
  RESEND_API_KEY: "re_x", RESEND_WEBHOOK_SECRET: SECRET, FOLLOWUP_FROM: "Momos <hello@reply.momos.com>",
  SLACK_BOT_TOKEN: "xoxb", INBOUND_SLACK_CHANNEL: "C1", AE_SLACK: "Jill=UJILL,James=UJAMES", LEADS,
});

// A Resend webhook request, signed like Svix does it.
const signed = async (payload: unknown, secret = SECRET, at = Date.now()) => {
  const body = JSON.stringify(payload);
  const id = "msg_1";
  const ts = String(Math.floor(at / MS_PER_SECOND));
  const keyBytes = Uint8Array.from(atob(secret.slice("whsec_".length)), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  const headers = { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${btoa(String.fromCharCode(...mac))}` };
  return new Request("https://w.example/email/inbound", { method: "POST", headers, body });
};

const reply = (from = "Sam Rivera <sam@gmail.com>") => ({ type: "email.received", data: { email_id: "rcv_1", from, message_id: "<abc@mail.gmail.com>" } });
const verdict = (decision: ReplyVerdict["decision"], over: Partial<ReplyVerdict> = {}) => async (): Promise<ReplyVerdict> => ({ decision, brand: "Taco Place", locations: "6-49", reason: "Taco chain, 40 stores.", ...over });

const has = (text: unknown, part: string) => assert.ok(String(text).includes(part), `expected ${JSON.stringify(part)} in:\n${String(text)}`);

test("the emails are short and plain", () => {
  assert.equal(questionEmail(lead()), "Hi Sam,\n\nThanks for reaching out to Momos. To get you to the right person, could you reply with your restaurant brand's name and how many locations it has in total?\n\nThanks,\nThe Momos team");
  has(calendarEmail(lead(), "Jill", "https://cal.example/jill", "Taco Place"), "Here's Jill's calendar to pick a time that works for you: https://cal.example/jill");
  has(questionEmail(lead({ firstName: " " })), "Hi there,");
});

test("only the reply's own words are read", () => {
  assert.equal(replyText("We have 40 stores.\n\nOn Tue, Dec 8, Momos wrote:\n> Hi Sam"), "We have 40 stores.");
  assert.equal(replyText("", "<p>Taco Place,<br>40 stores</p>"), "Taco Place, 40 stores");
  assert.equal(replyText("On weekends we open 40 stores."), "On weekends we open 40 stores.");
});

test("Svix signatures: right secret, wrong secret, too old", async () => {
  const good = await signed({ a: 1 });
  assert.equal(await verifySvix(SECRET, good.headers, await good.text()), true);
  const wrong = await signed({ a: 1 }, `whsec_${btoa("someone-else")}`);
  assert.equal(await verifySvix(SECRET, wrong.headers, await wrong.text()), false);
  const old = await signed({ a: 1 }, SECRET, Date.now() - STALE_SECONDS * MS_PER_SECOND);
  assert.equal(await verifySvix(SECRET, old.headers, await old.text()), false);
});

test("the Slack post says Beacon emailed them", () => {
  has(inboundMessage(lead({ aiEmail: true })), "No demo booked (personal email, under 6 locations). Beacon emailed them to ask about their brand, and tags you here if they qualify.");
  has(inboundMessage(lead({ aiEmail: true, research: { verdict: "verified", locations_found: "20+" } })), "The web shows 20+.");
  has(inboundMessage(lead()), "Email them.");
});

test("the question goes out once per address, and is off without Resend", async () => {
  const api = fakeApis();
  const e = env();
  try {
    assert.equal(await sendFollowUp(e, lead(), { channel: "C1", ts: "1.1" }, T0), true);
    assert.equal(api.emails().length, 1);
    assert.deepEqual(api.emails()[0].body.to, ["sam@gmail.com"]);
    assert.equal(api.emails()[0].body.from, "Momos <hello@reply.momos.com>");
    assert.equal((await readFollowUp(e.LEADS, "SAM@gmail.com"))?.state, "emailed");
    assert.equal(await sendFollowUp(e, lead(), {}, T0), false, "already asked");
    assert.equal(await sendFollowUp({ ...e, RESEND_API_KEY: "" }, lead({ email: "x@gmail.com" }), {}), false);
    assert.equal(api.emails().length, 1);
  } finally {
    api.restore();
  }
});

test("a failed send tells the AE to email them", async () => {
  const api = fakeApis(undefined, false);
  try {
    assert.equal(await sendFollowUp(env(), lead(), { channel: "C1", ts: "1.1" }), false);
    has(api.slack()[0].body.text, "Beacon couldn't send its email. Email them yourself.");
  } finally {
    api.restore();
  }
});

test("a qualified reply gets the AE's calendar, and the AE is tagged", async () => {
  const api = fakeApis();
  const e = env();
  try {
    await sendFollowUp(e, lead(), { channel: "C1", ts: "1.1" });
    const res = await handleInboundEmail(await signed(reply()), e, verdict("qualified"));
    assert.deepEqual(await res.json(), { handled: true, decision: "qualified" });
    const answer = api.emails().at(-1)!;
    assert.equal(answer.body.subject, "Re: Your Momos demo request");
    has(answer.body.text, "https://cal.example/jill");
    assert.deepEqual(answer.body.headers, { "In-Reply-To": "<abc@mail.gmail.com>", References: "<abc@mail.gmail.com>" });
    const note = api.slack().at(-1)!.body;
    assert.equal(note.thread_ts, "1.1");
    assert.equal(note.text, "<@UJILL> ✅ Sam Rivera (Taco Place) replied: Taco Place, 6-49 locations. Beacon sent them Jill's calendar.");
    assert.equal((await readFollowUp(e.LEADS, "sam@gmail.com"))?.state, "qualified");

    // A later reply is only noted: Claude doesn't read it, no second calendar email.
    const before = api.emails().length;
    await handleInboundEmail(await signed(reply()), e, verdict("qualified"));
    assert.equal(api.emails().length, before);
    has(api.slack().at(-1)!.body.text, "replied to Beacon's email again");
  } finally {
    api.restore();
  }
});

test("not a fit: a quiet note, no email. Unclear: the AE is tagged to have a look", async () => {
  const api = fakeApis({ text: "just me, one food truck" });
  const e = env();
  try {
    await sendFollowUp(e, lead(), { channel: "C1", ts: "1.1" });
    await sendFollowUp(e, lead({ email: "pat@gmail.com", firstName: "Pat", ae: "James" }), { channel: "C1", ts: "2.2" });
    const sentBefore = api.emails().length;
    await handleInboundEmail(await signed(reply()), e, verdict("not_fit", { reason: "One food truck." }));
    assert.equal(api.emails().length, sentBefore);
    assert.equal(api.slack().at(-1)!.body.text, "Sam Rivera (Taco Place) replied: One food truck. Not a fit, so no calendar was sent.");
    await handleInboundEmail(await signed(reply("pat@gmail.com")), e, verdict("unclear"));
    has(api.slack().at(-1)!.body.text, "<@UJAMES> 🤔 Pat Rivera (Taco Place) replied, but it's unclear: \"just me, one food truck\". Have a look.");
  } finally {
    api.restore();
  }
});

test("the inbound webhook checks the signature and ignores strangers", async () => {
  const api = fakeApis();
  const e = env();
  try {
    assert.equal((await handleInboundEmail(await signed(reply(), `whsec_${btoa("nope")}`), e, verdict("qualified"))).status, HTTP_UNAUTHORIZED);
    assert.equal((await handleInboundEmail(await signed(reply()), { ...e, RESEND_WEBHOOK_SECRET: "" }, verdict("qualified"))).status, HTTP_UNAVAILABLE);
    assert.deepEqual(await (await handleInboundEmail(await signed(reply("stranger@x.com")), e, verdict("qualified"))).json(), { handled: false });
    assert.equal(api.calls.length, 0);
  } finally {
    api.restore();
  }
});

test("the daily list shows the last 24 hours and where each stands", async () => {
  const items: FollowUp[] = [
    { lead: lead(), sent: T0, subject: "s", state: "qualified", replies: 1, brand: "Taco Place", locations: "6-49" },
    { lead: lead({ firstName: "Pat", ae: "James" }), sent: T0, subject: "s", state: "emailed", replies: 0 },
  ];
  assert.equal(digestMessage(items), [
    "📬 *Beacon's email follow-ups, last 24 hours* (2)",
    "• Sam Rivera (Taco Place) → Jill: calendar sent (Taco Place, 6-49 locations)",
    "• Pat Rivera (Taco Place) → James: no reply yet",
  ].join("\n"));

  const api = fakeApis();
  const e = { ...env(), SMALL_LEADS_TO: "owner@example.com" };
  try {
    await sendFollowUp(e, lead(), {}, T0);
    await sendFollowUp(e, lead({ email: "old@gmail.com" }), {}, T0 - OLD_DAYS * MS_PER_DAY);
    assert.deepEqual(await followUpDigest(e, new Date(T0 + MS_PER_HOUR)), { sent: true });
    assert.equal(api.slack().length, 0, "emailed, not posted");
    assert.deepEqual(api.emails().at(-1)!.body.to, ["owner@example.com"]);
    const text = String(api.emails().at(-1)!.body.text);
    has(text, "(1)");
    has(text, "Sam Rivera (Taco Place) → Jill: no reply yet");
    assert.deepEqual(await followUpDigest(e, new Date(T0 + LATER_DAYS * MS_PER_DAY)), { sent: false }, "nothing new: no post");
  } finally {
    api.restore();
  }
});

test("a lead qualified by Beacon's email is tracked like a calendar lead", async () => {
  const api = fakeApis();
  const e = { ...env(), BOOKING_HOOK_SECRET: "s3cret" };
  try {
    await sendFollowUp(e, lead(), { channel: "C1", ts: "1.1" });
    await handleInboundEmail(await signed(reply()), e, verdict("qualified"));
    const rec = await readBooking(e.LEADS, "sam@gmail.com");
    assert.equal(rec?.booking.state, "waiting");
    assert.equal(rec?.lead.status, "routed");
    assert.equal(rec?.ts, "1.1");
    const edit = api.slack().filter((c) => c.url.endsWith("chat.update")).at(-1)!.body;
    assert.equal(edit.ts, "1.1");
    has(String(edit.text), "⏳ Sent to Jill's calendar. Not booked yet.");
    assert.ok([...e.LEADS.store.keys()].some((k) => k.startsWith("nobook:") && k.endsWith(":sam@gmail.com")), "the 24-hour check is set");
    // They book from the emailed link: the same post turns green.
    const res = await handleBooking(new Request("https://w.example/booked", { method: "POST", headers: { "x-booking-key": "s3cret" }, body: JSON.stringify({ ae: "Jill", attendees: "sam@gmail.com", start: "2026-12-10T14:00:00-05:00" }) }), e);
    assert.deepEqual(await res.json(), { matched: 1 });
    has(String(api.slack().filter((c) => c.url.endsWith("chat.update")).at(-1)!.body.text), "✅ Booked with Jill: Thu, Dec 10, 2:00 PM GMT-5");
  } finally {
    api.restore();
  }
});

test("without booking tracking, a qualified lead's post is left as it was", async () => {
  const api = fakeApis();
  const e = env();
  try {
    await sendFollowUp(e, lead(), { channel: "C1", ts: "1.1" });
    await handleInboundEmail(await signed(reply()), e, verdict("qualified"));
    assert.equal(await readBooking(e.LEADS, "sam@gmail.com"), null);
    assert.equal(api.slack().filter((c) => c.url.endsWith("chat.update")).length, 0);
  } finally {
    api.restore();
  }
});

test("a small personal-email lead is emailed to SMALL_LEADS_TO, with a DM as the backup", async () => {
  const to = "owner@example.com";
  const l = lead({ company: "Taco & Co", salesforce: { ok: false } });
  const api = fakeApis();
  try {
    assert.equal(await emailSmallLead({ ...env(), SMALL_LEADS_TO: to }, l), "email");
    const mail = api.emails()[0].body;
    assert.deepEqual(mail.to, [to]);
    assert.equal(mail.subject, "Small demo lead: Taco & Co");
    for (const part of ["Sam Rivera, Owner", "sam@gmail.com", "form said 1-5", "Not in Salesforce yet"]) has(mail.text, part);
    assert.equal(api.slack().length, 0);
    assert.equal(await emailSmallLead({ ...env(), SMALL_LEADS_TO: "UOWNER", RESEND_API_KEY: "" }, l), "dm");
    assert.equal(api.slack().at(-1)!.body.channel, "UOWNER");
    const before = api.calls.length;
    assert.equal(await emailSmallLead(env(), l), "none", "never falls back to the channel");
    assert.equal(api.calls.length, before);
  } finally {
    api.restore();
  }
});

test("with no Slack post, only a qualified reply reaches the channel", async () => {
  const e = { ...env(), SMALL_LEADS_TO: "owner@example.com", BOOKING_HOOK_SECRET: "s" };
  const api = fakeApis();
  try {
    await sendFollowUp(e, lead(), {});
    await handleInboundEmail(await signed(reply()), e, verdict("unclear"));
    assert.equal(api.slack().length, 0);
    assert.deepEqual(api.emails().at(-1)!.body.to, ["owner@example.com"]);
    await handleInboundEmail(await signed(reply()), e, verdict("qualified"));
    has(api.slack()[0].body.text, "<@UJILL> ✅");
    assert.equal((await readBooking(e.LEADS, "sam@gmail.com"))?.ts, "1.1", "tracked on the new post");
  } finally {
    api.restore();
  }
});
