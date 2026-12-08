// Weekly lead split: every Monday (WEEKLY_CRON in index.ts), Beacon posts how many leads Jill and
// James each got last week (Monday to Sunday, UTC), how many came by round robin and why, and,
// when booking tracking is on, how many of those leads booked. So both AEs see the split is fair.
//
// Leads come from the daily counts in LEADS (day:<date>.by_ae, written by reportInbound).
// Bookings come from the booking records (booking:<email>, booking.ts), counted under the AE the
// lead was routed to. Posted to WEEKLY_REPORT_CHANNEL, or the inbound channel if that's empty.
import { listKeys } from "./booking.ts";
import { bookingTracked, dayKey, readDay, slackPost, type AeDay, type BookingRecord, type InboundEnv, type Kv } from "./inbound.ts";

const HOURS_PER_DAY = 24;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = HOURS_PER_DAY * MS_PER_HOUR;
const DAYS_PER_WEEK = 7;
const AE_ORDER = ["Jill", "James"];

export type BookingCounts = { booked: number; no_booking: number; cancelled: number; waiting: number };
export type Week = { start: Date; end: Date }; // start inclusive, end exclusive, both UTC midnight

const EMPTY_DAY: AeDay = { routed: 0, follow_up: 0, turn_size: 0, turn_unclear: 0 };
const EMPTY_BOOKINGS: BookingCounts = { booked: 0, no_booking: 0, cancelled: 0, waiting: 0 };

// Last Monday to Sunday: the 7 days before the UTC midnight that starts `now`'s day.
export const lastWeek = (now: Date): Week => {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { start: new Date(end.getTime() - DAYS_PER_WEEK * MS_PER_DAY), end };
};

const daysOf = (w: Week): Date[] => Array.from({ length: DAYS_PER_WEEK }, (_, i) => new Date(w.start.getTime() + i * MS_PER_DAY));

const addDay = (a: AeDay, b: AeDay): AeDay => ({
  routed: a.routed + b.routed,
  follow_up: a.follow_up + b.follow_up,
  turn_size: a.turn_size + b.turn_size,
  turn_unclear: a.turn_unclear + b.turn_unclear,
});

// Each AE's leads over the week, from the daily counts.
export const weekSplit = async (kv: Kv, w: Week): Promise<Record<string, AeDay>> => {
  const days = await Promise.all(daysOf(w).map((d) => readDay(kv, dayKey(d))));
  return days.reduce<Record<string, AeDay>>((acc, day) =>
    Object.entries(day.by_ae ?? {}).reduce((inner, [ae, counts]) => ({ ...inner, [ae]: addDay(inner[ae] ?? EMPTY_DAY, counts) }), acc), {});
};

const BOOKING_FIELD: Record<BookingRecord["booking"]["state"], keyof BookingCounts | null> = {
  booked: "booked",
  no_booking: "no_booking",
  cancelled: "cancelled",
  waiting: "waiting",
  untracked: null,
};

// What happened to the bookings of the leads posted during the week, per routed AE.
export const weekBookings = async (kv: Kv, w: Week): Promise<Record<string, BookingCounts>> => {
  if (!kv.list) return {};
  const keys = await listKeys(kv, "booking:");
  const records = (await Promise.all(keys.map(async (k) => kv.get(k))))
    .flatMap((raw) => {
      try {
        return raw ? [JSON.parse(raw) as BookingRecord] : [];
      } catch {
        return [];
      }
    })
    .filter((r) => r.sent >= w.start.getTime() && r.sent < w.end.getTime() && r.lead.ae);
  return records.reduce<Record<string, BookingCounts>>((acc, r) => {
    const field = BOOKING_FIELD[r.booking.state];
    if (!field) return acc;
    const now = acc[r.lead.ae] ?? EMPTY_BOOKINGS;
    return { ...acc, [r.lead.ae]: { ...now, [field]: now[field] + 1 } };
  }, {});
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const shortDate = (d: Date) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(d);

// "3 by turn: 2 big brands, 1 unclear region". Empty when none came by turn.
const turnsText = (a: AeDay): string => {
  const turns = a.turn_size + a.turn_unclear;
  if (!turns) return "";
  const parts = [a.turn_size && plural(a.turn_size, "big brand"), a.turn_unclear && plural(a.turn_unclear, "unclear region")].filter(Boolean);
  return ` (${turns} by turn: ${parts.join(", ")})`;
};

const bookingText = (b: BookingCounts): string =>
  [`${b.booked} booked`, `${b.no_booking} not booked`, b.cancelled && `${b.cancelled} cancelled`, b.waiting && `${b.waiting} still waiting`].filter(Boolean).join(" · ");

// The post. Pure, so it's easy to test.
export const weeklyMessage = (w: Week, split: Record<string, AeDay>, bookings: Record<string, BookingCounts>, tracked: boolean): string => {
  const lastDay = new Date(w.end.getTime() - MS_PER_DAY);
  const title = `📊 *Lead split, ${shortDate(w.start)} – ${shortDate(lastDay)}*`;
  const aes = [...AE_ORDER, ...Object.keys(split).filter((ae) => !AE_ORDER.includes(ae)).sort()];
  const lines = aes.map((ae) => {
    const a = split[ae] ?? EMPTY_DAY;
    const followUps = a.follow_up ? ` · ${plural(a.follow_up, "email follow-up")}` : "";
    const booked = tracked && a.routed ? `\n    ${bookingText(bookings[ae] ?? EMPTY_BOOKINGS)}` : "";
    return `• *${ae}*: ${plural(a.routed, "demo lead")}${turnsText(a)}${followUps}${booked}`;
  });
  const note = tracked ? "" : "\n_Bookings aren't tracked yet, so this shows leads only._";
  return `${title}\n${lines.join("\n")}${note}`;
};

// From the Monday cron. Needs the LEADS store, the bot token and a channel.
export const weeklyReport = async (env: InboundEnv & { WEEKLY_REPORT_CHANNEL?: string }, now: Date): Promise<{ sent: boolean }> => {
  const channel = env.WEEKLY_REPORT_CHANNEL?.trim() || env.INBOUND_SLACK_CHANNEL?.trim();
  if (!env.LEADS || !env.SLACK_BOT_TOKEN || !channel) return { sent: false };
  const w = lastWeek(now);
  const tracked = bookingTracked(env);
  const [split, bookings] = await Promise.all([weekSplit(env.LEADS, w), tracked ? weekBookings(env.LEADS, w) : Promise.resolve({})]);
  const out = await slackPost(env.SLACK_BOT_TOKEN, channel, weeklyMessage(w, split, bookings, tracked));
  console.log(JSON.stringify({ weekly: out.ok ? "sent" : "failed", error: out.error, week: dayKey(w.start) }));
  return { sent: out.ok };
};
