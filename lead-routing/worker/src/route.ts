// The instant part. Pure functions, no network, runs in microseconds.

import type { CustomerMatch } from "./customers.ts";

export type Region = "us_west" | "us_east" | "emea" | "apac" | "unknown";
export type AEKey = "james" | "jill";

export type FormData = {
  firstName?: string;
  lastName?: string;
  email?: string;
  company?: string;
  title?: string;
  country?: string;
  locations?: string;
  website?: string; // honeypot, real people never fill it
  region_tab?: string;
  elapsedMs?: number;
  timezone?: string;
  pageUrl?: string;
  referrer?: string;
  [utm: string]: unknown;
};

export type Instant = {
  // routed: books a demo now. follow_up: thank-you popup, and the region's AE follows up
  // (still sent to Zapier with `ae` set). not_fit / spam: thank-you popup, no follow-up.
  // customer: "already a customer" popup, and their account manager follows up (customers.ts).
  status: "routed" | "follow_up" | "not_fit" | "spam" | "customer";
  reason: string;
  region: Region;
  // False when the form's country and time zone and the IP didn't pin the region down.
  // The Worker then guesses it (guessRegion) once Claude's ICP check is back.
  regionSure: boolean;
  ae: AEKey | null;
  // True when Jill and James took turns on this lead (roundrobin.ts), and why.
  roundRobin?: boolean;
  roundRobinReason?: "50+ locations" | "region unclear";
  // The customer account this lead belongs to (status customer), or may belong to: only the
  // company name matched, so the lead keeps its normal route and the Slack post says to check.
  customer?: CustomerMatch;
};

// Region -> AE
export const ROUTES: Record<Region, AEKey> = {
  us_west: "james",
  apac: "james",
  us_east: "jill",
  emea: "jill",
  unknown: "jill",
};

// Free personal email providers. Shared with the fit check (fit.ts).
// Exact domains, plus the big providers' country versions (yahoo.co.uk, hotmail.com.au, outlook.sg…).
export const FREE_EMAIL = new Set([
  "gmail.com", "googlemail.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me",
  "gmx.com", "gmx.net", "gmx.de", "web.de", "zohomail.com", "yandex.com", "yandex.ru", "mail.com", "mail.ru",
  "fastmail.com", "tutanota.com", "tuta.io", "hey.com", "duck.com", "hushmail.com", "inbox.com",
  "qq.com", "163.com", "126.com", "sina.com", "sohu.com", "naver.com", "daum.net", "hanmail.net", "rediffmail.com",
  "comcast.net", "att.net", "verizon.net", "sbcglobal.net", "bellsouth.net", "cox.net", "charter.net", "earthlink.net",
  "btinternet.com", "sky.com", "virginmedia.com", "orange.fr", "free.fr", "laposte.net", "libero.it", "t-online.de",
  "bigpond.com", "optusnet.com.au", "shaw.ca", "rogers.com", "sympatico.ca", "singnet.com.sg", "streamyx.com",
]);
const FREE_EMAIL_FAMILY = /^(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|aol|protonmail|gmx|yandex)\.(com|net|co|[a-z]{2})(\.[a-z]{2})?$/;

// The email's domain, lower case, without spaces, a trailing dot or a display name ("Ana <ana@x.com>").
export function emailDomain(email = ""): string {
  const addr = (/<([^>]+)>/.exec(email)?.[1] ?? email).trim().toLowerCase();
  return (addr.split("@").pop() ?? "").replace(/\.+$/, "").trim();
}

export function isPersonalEmail(email = ""): boolean {
  const domain = emailDomain(email);
  return !!domain && email.includes("@") && (FREE_EMAIL.has(domain) || FREE_EMAIL_FAMILY.test(domain));
}

// The form's location answer in its canonical form: "6–49 " -> "6-49", "250 +" -> "250+".
export function locationBucket(v: unknown): string {
  return String(v ?? "").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, "").trim();
}

// The form's buckets, smallest first.
export const BUCKETS = ["1-5", "6-49", "50-249", "250+"];

// The bigger of the form's answer and Claude's size for the brand. Claude's "unknown" (or
// anything that isn't a bucket) never changes the form's answer, and Claude never makes it smaller.
export function biggerBucket(form: string, claude: string): string {
  const f = BUCKETS.indexOf(locationBucket(form));
  const c = BUCKETS.indexOf(claude);
  return c > f ? BUCKETS[c] : locationBucket(form);
}

// A personal email (Gmail etc.) books a demo only with 6+ locations. Anything else (1-5, blank,
// or an answer that isn't one of the form's buckets) gets the thank-you popup, and the region's AE
// follows up by email. Strict on purpose: only these exact answers book.
export const PERSONAL_EMAIL_BOOKS: string[] = ["6-49", "50-249", "250+"];

// Location answers that never book a demo straight away: the thank-you popup, and the region's
// AE follows up later, without asking Claude. Empty: every location count can book (1-5 included).
export const FOLLOW_UP_BUCKETS: string[] = [];

// Matches every country in the form. Latin America and the Caribbean aren't listed here,
// so the visitor's time zone decides (Eastern-ish goes to Jill, Pacific/Mountain to James).
const EMEA = new Set((
  "GB IE FR DE ES PT IT NL BE LU CH AT DK SE NO FI IS PL CZ SK HU RO BG GR CY MT SI HR RS BA ME MK AL XK EE LV LT UA MD BY RU AD MC SM LI VA GI JE GG IM " +
  "AE SA QA KW BH OM IL JO LB IQ IR TR YE PS SY AM AZ GE KZ KG TJ TM UZ " +
  "EG MA DZ TN LY SD SS ET ER DJ SO KE UG TZ RW BI CD CG CM GA GQ CF TD NG GH CI SN ML BF NE GM GN GW SL LR TG BJ MR CV ST AO ZM ZW MW MZ BW NA ZA LS SZ MG MU SC KM RE"
).split(" "));
const APAC = new Set((
  "AU NZ SG MY TH VN PH ID JP KR HK MO TW CN IN PK BD LK NP BT MV AF MN KH LA MM BN TL PG FJ SB VU WS TO KI TV NR PW FM MH NC PF GU"
).split(" "));
const NORTH_AMERICA = new Set(["US", "CA", "MX"]);

// Pacific and Mountain time in the US, Canada and Mexico count as West Coast.
const WEST_ZONES = new Set([
  "America/Los_Angeles", "America/Denver", "America/Phoenix", "America/Boise", "America/Anchorage",
  "America/Juneau", "America/Sitka", "America/Nome", "America/Yakutat", "America/Metlakatla",
  "Pacific/Honolulu", "America/Vancouver", "America/Edmonton", "America/Whitehorse", "America/Dawson_Creek",
  "America/Tijuana", "America/Hermosillo", "America/Mazatlan", "America/Chihuahua", "America/Ciudad_Juarez",
]);
const MIDDLE_EAST_ZONES = new Set([
  "Asia/Dubai", "Asia/Riyadh", "Asia/Qatar", "Asia/Kuwait", "Asia/Bahrain", "Asia/Muscat",
  "Asia/Jerusalem", "Asia/Tel_Aviv", "Asia/Beirut", "Asia/Amman", "Asia/Baghdad", "Asia/Tehran", "Asia/Nicosia",
]);

const DISPOSABLE = new Set([
  "mailinator.com", "10minutemail.com", "guerrillamail.com", "tempmail.com", "temp-mail.org", "yopmail.com",
  "trashmail.com", "sharklasers.com", "getnada.com", "maildrop.cc", "fakeinbox.com", "throwawaymail.com",
]);

// Backup when the browser time zone is missing or not a North American one:
// Cloudflare's IP lookup gives the state or province. Pacific and Mountain only.
const WEST_STATES: Record<string, Set<string>> = {
  US: new Set(["WA", "OR", "CA", "NV", "ID", "MT", "WY", "UT", "CO", "AZ", "NM", "AK", "HI"]),
  CA: new Set(["BC", "AB", "YT"]),
  MX: new Set(["BCN", "BCS", "SON", "CHH", "SIN", "NAY"]),
};

// Where Cloudflare thinks the visitor is, from their IP address.
export type IpLocation = { country?: string; regionCode?: string };

function isNorthAmericanZone(timezone: string): boolean {
  return timezone.startsWith("America/") || timezone === "Pacific/Honolulu";
}

function westFromIp(ip: IpLocation): Region | null {
  const states = WEST_STATES[(ip.country ?? "").toUpperCase()];
  if (!states || !ip.regionCode) return null;
  return states.has(ip.regionCode.toUpperCase()) ? "us_west" : "us_east";
}

export function regionFor(country = "", timezone = "", ip: IpLocation = {}): Region {
  return locate(country, timezone, ip).region;
}

// The region from what the visitor told us, and whether those clues were enough to be sure.
export function locate(country = "", timezone = "", ip: IpLocation = {}): { region: Region; sure: boolean } {
  const c = country.toUpperCase();
  if (NORTH_AMERICA.has(c)) {
    if (isNorthAmericanZone(timezone)) return { region: WEST_ZONES.has(timezone) ? "us_west" : "us_east", sure: true };
    const fromIp = westFromIp(ip);
    // North American, but the time zone and IP don't say which coast. East for now, to be guessed later.
    return fromIp ? { region: fromIp, sure: true } : { region: "us_east", sure: false };
  }
  if (EMEA.has(c)) return { region: "emea", sure: true };
  if (APAC.has(c)) return { region: "apac", sure: true };
  // "OTHER" or blank: the visitor's time zone is the best clue we have.
  const fromZone = regionFromZone(timezone);
  if (fromZone) return { region: fromZone, sure: true };
  const fromIp = westFromIp(ip);
  return fromIp ? { region: fromIp, sure: true } : { region: "unknown", sure: false };
}

function regionFromZone(timezone: string): Region | null {
  if (WEST_ZONES.has(timezone)) return "us_west";
  if (timezone.startsWith("America/")) return "us_east";
  if (MIDDLE_EAST_ZONES.has(timezone) || timezone.startsWith("Europe/") || timezone.startsWith("Africa/")) return "emea";
  if (timezone.startsWith("Asia/") || timezone.startsWith("Australia/") || timezone.startsWith("Pacific/")) return "apac";
  return null;
}

// Second try when locate() wasn't sure: the visitor's IP location only. Null when the IP doesn't
// settle it either: the Worker then takes turns between Jill and James (round robin in index.ts),
// so an unclear lead never goes to one AE by default.
export function guessRegion(country = "", ip: IpLocation = {}): Region | null {
  const c = country.toUpperCase();
  const ipCountry = (ip.country ?? "").toUpperCase();
  // They said North America, or the IP is there: only a US/Canada/Mexico state settles the coast.
  if (NORTH_AMERICA.has(c) || NORTH_AMERICA.has(ipCountry)) return westFromIp(ip);
  if (EMEA.has(ipCountry)) return "emea";
  if (APAC.has(ipCountry)) return "apac";
  return null;
}

// The checks that need no AI, in priority order: spam first, then a personal email under 6 locations,
// then FOLLOW_UP_BUCKETS (empty now). Claude's ICP check (index.ts) runs next, and the region decides the AE last.
export function instantRoute(d: FormData, ip: IpLocation = {}): Instant {
  const spam = spamReason(d);
  if (spam) return { status: "spam", reason: spam, region: "unknown", regionSure: false, ae: null };

  // The region is only used to name the AE: the one who gets the booking or does the follow-up.
  const { region, sure: regionSure } = locate(String(d.country ?? ""), String(d.timezone ?? ""), ip);
  const bucket = locationBucket(d.locations);
  if (isPersonalEmail(String(d.email ?? "")) && !PERSONAL_EMAIL_BOOKS.includes(bucket)) {
    return { status: "follow_up", reason: `personal email, ${bucket ? `${bucket.slice(0, 20)} locations` : "no location count"}`, region, regionSure, ae: ROUTES[region] };
  }
  if (FOLLOW_UP_BUCKETS.includes(String(d.locations ?? ""))) return { status: "follow_up", reason: `${d.locations} locations`, region, regionSure, ae: ROUTES[region] };
  return { status: "routed", reason: "ok", region, regionSure, ae: ROUTES[region] };
}

// 1. Spam. No AI, no cost.
function spamReason(d: FormData): string | null {
  const email = String(d.email ?? "").trim().toLowerCase();
  const domain = email.split("@")[1] ?? "";
  if (d.website) return "honeypot filled";
  if (typeof d.elapsedMs === "number" && d.elapsedMs < 2000) return "form filled in under 2s";
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) return "invalid email";
  if (DISPOSABLE.has(domain)) return "throwaway email";
  return null;
}
