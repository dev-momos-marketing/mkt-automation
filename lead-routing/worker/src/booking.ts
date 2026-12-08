// Booking tracking: tells the AE in Slack whether a lead actually booked a time.
//
// The Worker only sends a lead to Jill's or James's Google Calendar page. It can't see what
// happens there. So a Zap per calendar ("Google Calendar: New Event" and, optionally, "Event
// Cancelled") POSTs each event to /booked with the BOOKING_HOOK_SECRET header. The Worker
// matches the attendees' emails to the leads it posted in the last 14 days and:
//
// - edits the lead's post: "⏳ Not booked yet" → "✅ Booked with Jill: Tue, Dec 9, 2:00 PM EST"
// - replies in the post's thread, tagging the AE, so they get a Slack notification (an edit
//   alone doesn't notify anyone)
// - a cancellation turns the line into "🚫 Cancelled ... Email them."
//
// No booking 24 hours after the post: the line turns into "❌ Not booked after 24 hours. Email
// them." with a thread reply (checkUnbooked, from the 5-minute cron).
//
// Events with no matching lead (internal meetings, people who booked from another page) are
// ignored. Off until BOOKING_HOOK_SECRET is set: posts then say "Bookings aren't tracked".
import { aeSlackId, bookingTracked, inboundMessage, readBooking, slackReply, slackUpdate, updateBooking, type Booking, type BookingRecord, type InboundEnv, type Kv } from "./inbound.ts";

const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = 60_000;
const MAX_AE_NAME_LENGTH = 40;
const MINUTE_DIGITS = 2;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_UNAVAILABLE = 503;
// The nobook:<due>:<email> key: part 1 is the due time, parts 2+ are the email.
const NOBOOK_DUE_PART = 1;
const NOBOOK_EMAIL_PART = 2;

const HTML_ESCAPES: Record<string, string> = { "<": "&lt;", ">": "&gt;", "&": "&amp;" };
// Characters Slack treats as markup. Matches "<" in "<!channel>"; rejects plain "Taco Place".
// https://regex101.com/?flavor=javascript&regex=%5B%3C%3E%26%5D&testString=%3C!channel%3E%20Taco%20Place
const SLACK_MARKUP = /[<>&]/g;
const clean = (s = "") => s.replace(SLACK_MARKUP, (c) => HTML_ESCAPES[c]!).trim();

const who = (r: BookingRecord) => {
  const name = clean(`${r.lead.firstName} ${r.lead.lastName}`) || "The lead";
  return r.lead.company ? `${name} (${clean(r.lead.company)})` : name;
};

// One email address. Matches "jill@momos.com" inside "Jill <jill@momos.com>"; rejects "jill@momos".
// https://regex101.com/?flavor=javascript&flags=gi&regex=%5B%5E%5Cs%2C%3B%3C%3E%22'%5D%2B%40%5B%5E%5Cs%2C%3B%3C%3E%22'%5D%2B%5C.%5Ba-z%5D%7B2%2C%7D&testString=Jill%20%3Cjill%40momos.com%3E%2C%20jill%40momos
const EMAIL = /[^\s,;<>"']+@[^\s,;<>"']+\.[a-z]{2,}/gi;

const asText = (v: unknown): string => {
  if (Array.isArray(v)) return v.join(",");
  return typeof v === "string" ? v : "";
};

// Every email address in a string or a list ("a@x.com, Jill <jill@momos.com>"), lowercased, once each.
export const emailsIn = (v: unknown): string[] => [...new Set((asText(v).match(EMAIL) ?? []).map((e) => e.toLowerCase()))];

// A UTC offset at the end of an ISO time. Matches "-05:00" in "2026-12-09T14:00:00-05:00"; rejects "2026-12-09T19:00:00Z".
// https://regex101.com/?flavor=javascript&regex=(%5B%2B-%5D)(%5Cd%7B2%7D)%3A%3F(%5Cd%7B2%7D)%24&testString=2026-12-09T14%3A00%3A00-05%3A00
const UTC_OFFSET = /([+-])(\d{2}):?(\d{2})$/;

const DATE_PARTS: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };

// "GMT", "GMT-5" or "GMT+5:30".
const offsetLabel = (mins: number): string => {
  if (mins === 0) return "GMT";
  const hours = Math.trunc(Math.abs(mins) / MINUTES_PER_HOUR);
  const rest = Math.abs(mins) % MINUTES_PER_HOUR;
  return `GMT${mins < 0 ? "-" : "+"}${hours}${rest ? `:${String(rest).padStart(MINUTE_DIGITS, "0")}` : ""}`;
};

const inZone = (d: Date, timeZone: string): string | null => {
  try {
    return new Intl.DateTimeFormat("en-US", { ...DATE_PARTS, timeZone, timeZoneName: "short" }).format(d);
  } catch {
    return null; // not a time zone Intl knows
  }
};

// "Tue, Dec 9, 2:00 PM EST". Uses the event's time zone when Zapier sends one, else the UTC
// offset in the start time ("GMT-5"), else UTC.
export const formatWhen = (start: string, timeZone?: string): string => {
  const d = new Date(start);
  if (!start || Number.isNaN(d.getTime())) return clean(start) || "time not given";
  const named = timeZone ? inZone(d, timeZone) : null;
  if (named) return named;
  const m = start.match(UTC_OFFSET);
  if (!m) return inZone(d, "UTC")!;
  const mins = (m[1] === "-" ? -1 : 1) * (Number(m[2]) * MINUTES_PER_HOUR + Number(m[3]));
  const local = new Intl.DateTimeFormat("en-US", { ...DATE_PARTS, timeZone: "UTC" }).format(new Date(d.getTime() + mins * MS_PER_MINUTE));
  return `${local} ${offsetLabel(mins)}`;
};

// Whose calendar, from what the Zap sends: "jill" or "Jill's calendar" → "Jill".
const AE_NAMES: { name: string; pattern: RegExp }[] = [
  // Matches "James's calendar"; rejects "Jill".
  // https://regex101.com/?flavor=javascript&flags=i&regex=james&testString=James's%20calendar
  { name: "James", pattern: /james/i },
  // Matches "jill"; rejects "James".
  // https://regex101.com/?flavor=javascript&flags=i&regex=jill&testString=jill
  { name: "Jill", pattern: /jill/i },
];

const aeName = (v: unknown): string => {
  const s = typeof v === "string" ? v.trim() : "";
  return AE_NAMES.find((a) => a.pattern.test(s))?.name ?? s.slice(0, MAX_AE_NAME_LENGTH);
};

// Compares every character, so the time taken doesn't hint at how much of the secret matched.
const sameSecret = (a: string, b: string): boolean =>
  a.length === b.length && Array.from(a).reduce((diff, ch, i) => diff | (ch.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

// Runs the steps one after another, in order (Slack posts must not race on the same message).
const inOrder = <T, R>(items: T[], step: (item: T) => Promise<R>): Promise<R[]> =>
  items.reduce<Promise<R[]>>(async (done, item) => [...(await done), await step(item)], Promise.resolve([]));

// Saves the new booking state, redraws the lead's post and replies in the thread. The state is
// saved on the latest record (updateBooking), and the post is drawn from what was saved, so the
// research retry and the booking Zap never undo each other. `still` re-checks the latest record
// first: false leaves everything alone (for example a booking came in while the 24-hour check ran).
const apply = async (env: InboundEnv, rec: BookingRecord, booking: Booking, reply: string, tagAe: string, still: (latest: BookingRecord) => boolean = () => true): Promise<boolean> => {
  const saved = await updateBooking(env.LEADS!, rec.lead.email, (latest) => (latest.ts === rec.ts && still(latest) ? { ...latest, booking } : null));
  if (!saved) return false;
  const token = env.SLACK_BOT_TOKEN;
  if (!token) return true;
  const text = inboundMessage(saved.lead, await aeSlackId(env, saved.lead.ae), booking);
  const up = await slackUpdate(token, saved.channel, saved.ts, text);
  if (!up.ok) console.error(JSON.stringify({ booking: "slack update failed", error: up.error }));
  const tag = await aeSlackId(env, tagAe);
  await slackReply(token, saved.channel, saved.ts, `${tag ? `<@${tag}> ` : ""}${reply}`);
  return true;
};

type BookingEvent = { ae: string; cancelled: boolean; eventId?: string; when: string };

// The status the cancellation Zap sends. Matches "cancelled" and "Canceled"; rejects "confirmed".
// https://regex101.com/?flavor=javascript&flags=i&regex=cancel&testString=Canceled
const CANCELLED = /cancel/i;

const readEvent = (body: Record<string, unknown>): BookingEvent => ({
  ae: aeName(body.ae),
  cancelled: CANCELLED.test(String(body.status ?? "")),
  eventId: typeof body.event_id === "string" ? body.event_id.trim() : undefined,
  when: formatWhen(String(body.start ?? ""), typeof body.time_zone === "string" ? body.time_zone.trim() : undefined),
});

// One attendee's lead: cancel or book. True when the post changed.
const applyEvent = async (env: InboundEnv, email: string, ev: BookingEvent): Promise<boolean> => {
  const rec = await readBooking(env.LEADS, email);
  if (!rec) return false;
  const b = rec.booking;
  if (ev.cancelled) {
    if (b.state !== "booked") return false; // nothing booked to cancel
    if (ev.eventId && b.eventId && ev.eventId !== b.eventId) return false; // a different event
    await apply(env, rec, { state: "cancelled", ae: b.ae, when: b.when }, `🚫 ${who(rec)} cancelled the ${clean(b.when)} call. Email them.`, b.ae);
    return true;
  }
  const sameEvent = b.state === "booked" && (!ev.eventId || b.eventId === ev.eventId) && b.when === ev.when;
  if (sameEvent) return false; // the same event sent twice
  const ae = ev.ae || rec.lead.ae;
  const verb = b.state === "booked" ? "moved the call to" : "booked";
  const otherAe = ev.ae && ev.ae !== rec.lead.ae ? ` with ${clean(ev.ae)}` : "";
  await apply(env, rec, { state: "booked", ae, when: ev.when, eventId: ev.eventId }, `✅ ${who(rec)} ${verb} ${clean(ev.when)}${otherAe}.`, ae);
  return true;
};

const parseBody = async (req: Request): Promise<Record<string, unknown> | null> => {
  try {
    const parsed = JSON.parse(await req.text());
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

// POST /booked from the booking Zap. Body (JSON): ae (whose calendar: "Jill" or "James"),
// attendees (the event's attendee emails), start (ISO time), time_zone (optional), event_id
// (optional), status ("cancelled" for the cancellation Zap). Header: x-booking-key.
export const handleBooking = async (req: Request, env: InboundEnv): Promise<Response> => {
  const secret = env.BOOKING_HOOK_SECRET?.trim();
  if (!secret || !bookingTracked(env)) return Response.json({ error: "booking tracking is off: set BOOKING_HOOK_SECRET" }, { status: HTTP_UNAVAILABLE });
  if (!sameSecret(req.headers.get("x-booking-key")?.trim() ?? "", secret)) return Response.json({ error: "wrong or missing x-booking-key" }, { status: HTTP_UNAUTHORIZED });
  const body = await parseBody(req);
  if (!body) return Response.json({ error: "send JSON" }, { status: HTTP_BAD_REQUEST });

  const ev = readEvent(body);
  const changed = await inOrder(emailsIn(body.attendees), (email) => applyEvent(env, email, ev));
  const matched = changed.filter(Boolean).length;
  console.log(JSON.stringify({ booking: ev.cancelled ? "cancelled" : "booked", ae: ev.ae, matched }));
  return Response.json({ matched });
};

// Every key with the prefix, across pages.
export const listKeys = async (kv: Kv, prefix: string, cursor?: string): Promise<string[]> => {
  const page = await kv.list!({ prefix, cursor });
  const names = page.keys.map((k) => k.name);
  return page.list_complete || !page.cursor ? names : [...names, ...(await listKeys(kv, prefix, page.cursor))];
};

// From the 5-minute cron: leads still not booked 24 hours after their post.
export const checkUnbooked = async (env: InboundEnv, now = Date.now()): Promise<{ unbooked: number }> => {
  if (!bookingTracked(env) || !env.LEADS?.list) return { unbooked: 0 };
  const kv = env.LEADS;
  const due = (await listKeys(kv, "nobook:")).filter((key) => Number(key.split(":")[NOBOOK_DUE_PART]) <= now);
  const flagged = await inOrder(due, async (key) => {
    const rec = await readBooking(kv, key.split(":").slice(NOBOOK_EMAIL_PART).join(":"));
    const waiting = rec?.booking.state === "waiting"
      && (await apply(env, rec, { state: "no_booking" }, `❌ ${who(rec)} hasn't booked a time after 24 hours. Email them.`, rec.lead.ae, (latest) => latest.booking.state === "waiting"));
    await kv.delete?.(key);
    return waiting;
  });
  const unbooked = flagged.filter(Boolean).length;
  if (due.length) console.log(JSON.stringify({ booking: "24h check", due: due.length, unbooked }));
  return { unbooked };
};
