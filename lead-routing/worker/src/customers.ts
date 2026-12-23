// Existing customers: once a day the Worker reads the customer accounts from Salesforce and keeps
// the list in LEADS (one key, "customers"). A demo request from one of them gets the "already a
// customer" popup, not an AE's calendar, and Beacon tags their account manager in Slack.
//
// A request is a customer when one of these is true:
// - the email is a contact on a customer account (this is how a Gmail address can match)
// - the email's domain is the account's website, or the domain of its contacts
// - the company typed is a customer AND the email domain spells that name (jo@tacoplace.com, "Taco
//   Place"). Many accounts have no website or contacts in Salesforce, so this one matters.
// A company name on its own is only a hint, since anyone can type one: the lead still books, and
// the Slack post tells the AE to check.
//
// Any failure here lets the lead through to the normal routing. A failed sync keeps the last list.
import { salesforce, queryAll, type NotifyEnv } from "./notify.ts";
import { isPersonalEmail, emailDomain, type FormData } from "./route.ts";
import { alertTeam, type InboundEnv, type Kv } from "./inbound.ts";

export interface CustomerEnv extends NotifyEnv, InboundEnv {
  CUSTOMER_STAGES?: string; // comma separated Account_Stage__c values that count as a customer
}

export type Customer = { account: string; manager: string; managerEmail: string };
export type CustomerMatch = Customer & { by: "email" | "domain" | "name and domain" | "name" };

// Emails, domains and names point to a position in `accounts`.
export type CustomerList = {
  synced: number; // epoch ms
  accounts: Customer[];
  emails: Record<string, number>;
  domains: Record<string, number>;
  names: Record<string, number>;
};

export const CUSTOMERS_KEY = "customers";
const DEFAULT_STAGES = "Onboarding,Adoption,Expansion,Advocacy";
// The daily cron refreshes the list. The 30-minute cron steps in when there is no list yet (first
// deploy) or the daily sync failed.
export const STALE_MS = 25 * 3600 * 1000;

// Sites that host many companies' pages, and our own domain: never a customer's domain.
const SHARED_SITES = ["momos.com", "facebook.com", "instagram.com", "linktr.ee", "linkedin.com", "google.com", "goo.gl", "bit.ly", "tiktok.com", "yelp.com", "tripadvisor.com", "wixsite.com", "squarespace.com", "myshopify.com", "wordpress.com", "business.site"];
const isShared = (domain: string) => SHARED_SITES.some((s) => domain === s || domain.endsWith(`.${s}`));
const usable = (domain: string) => domain.includes(".") && !isShared(domain) && !isPersonalEmail(`x@${domain}`);

export function siteDomain(website = ""): string {
  const raw = website.trim().toLowerCase();
  if (!raw) return "";
  try {
    return new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, "").replace(/\.$/, "");
  } catch {
    return "";
  }
}

// "Taco Place (US), Inc." -> "taco place"
export function normalName(name = ""): string {
  let s = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  s = s.replace(/\([^)]*\)/g, " ").replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  for (let prev = ""; prev !== s; ) {
    prev = s;
    s = s.replace(/ (inc|llc|ltd|limited|corp|corporation|co|company|pte|pty|sdn|bhd|plc|gmbh)$/, "");
  }
  return s;
}
const compact = (name: string) => name.replace(/ /g, "");

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
// Record fields come from forms and Salesforce, so look keys up without the object's built-ins.
const lookup = (map: Record<string, number>, key: string): number | undefined => (Object.hasOwn(map, key) ? map[key] : undefined);

export function buildList(accounts: Row[], contacts: Row[], users: Row[], now = Date.now()): CustomerList {
  const people = new Map(users.filter((u) => u.IsActive !== false).map((u) => [str(u.Id), u]));
  const list: CustomerList = { synced: now, accounts: [], emails: {}, domains: {}, names: {} };
  const position = new Map<string, number>();
  for (const a of accounts) {
    const manager = people.get(str(a.AccountManager__c));
    const i = list.accounts.push({ account: str(a.Name), manager: str(manager?.Name), managerEmail: str(manager?.Email) }) - 1;
    position.set(str(a.Id), i);
    const name = normalName(str(a.Name));
    if (name.length >= 3) list.names[name] ??= i;
    const site = siteDomain(str(a.Website));
    if (usable(site)) list.domains[site] ??= i;
  }
  // A domain used by contacts of several accounts goes to the account with the most of them.
  const votes = new Map<string, Map<number, number>>();
  for (const c of contacts) {
    const i = position.get(str(c.AccountId));
    const email = str(c.Email).toLowerCase();
    const domain = emailDomain(email);
    if (i === undefined || !email.includes("@") || isShared(domain)) continue;
    list.emails[email] ??= i;
    if (!usable(domain)) continue;
    const v = votes.get(domain) ?? new Map<number, number>();
    votes.set(domain, v.set(i, (v.get(i) ?? 0) + 1));
  }
  for (const [domain, v] of votes) list.domains[domain] ??= [...v].sort((x, y) => y[1] - x[1])[0][0];
  return list;
}

export function matchCustomer(form: FormData, list: CustomerList | null): CustomerMatch | null {
  if (!list) return null;
  const hit = (i: number | undefined, by: CustomerMatch["by"]): CustomerMatch | null => (i === undefined || !list.accounts[i] ? null : { ...list.accounts[i], by });
  const email = String(form.email ?? "").trim().toLowerCase();
  const domain = emailDomain(email);
  if (isShared(domain)) return null; // Momos staff testing the form
  const exact = hit(lookup(list.emails, email), "email");
  if (exact) return exact;
  // The domain, then its parents: jo@us.tacoplace.com matches tacoplace.com.
  const parts = domain.split(".");
  for (let n = 0; n <= parts.length - 2; n++) {
    const found = hit(lookup(list.domains, parts.slice(n).join(".")), "domain");
    if (found) return found;
  }
  const name = normalName(String(form.company ?? ""));
  const named = hit(lookup(list.names, name), "name");
  if (!named) return null;
  const spelled = usable(domain) && parts.slice(0, -1).some((p) => p.replace(/-/g, "") === compact(name));
  return spelled ? { ...named, by: "name and domain" } : named;
}

export async function readCustomers(kv: Kv | undefined): Promise<CustomerList | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(CUSTOMERS_KEY);
    return raw ? (JSON.parse(raw) as CustomerList) : null;
  } catch (err) {
    console.error(JSON.stringify({ customers: "read failed", error: err instanceof Error ? err.message : String(err) }));
    return null;
  }
}

const soqlList = (values: string[]) => values.map((v) => `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`).join(", ");

export async function syncCustomers(env: CustomerEnv, now = Date.now()): Promise<{ ok: boolean; accounts: number; problems: string[] }> {
  if (!env.LEADS || !env.SF_DOMAIN || !env.SF_CLIENT_ID || !env.SF_CLIENT_SECRET) {
    console.log(JSON.stringify({ customers: "off", reason: "missing Salesforce settings or LEADS" }));
    return { ok: false, accounts: 0, problems: [] };
  }
  const problems: string[] = [];
  const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);
  try {
    const sf = await salesforce(env);
    const stages = soqlList((env.CUSTOMER_STAGES?.trim() || DEFAULT_STAGES).split(",").map((s) => s.trim()).filter(Boolean));
    const accounts = await queryAll(sf, `SELECT Id, Name, Website, AccountManager__c FROM Account WHERE Account_Stage__c IN (${stages})`);
    // Zero rows means missing access or a renamed stage. Keep the last list.
    if (!accounts.length) throw new Error("Salesforce returned no customer accounts. Check the integration user's Account access and CUSTOMER_STAGES");
    // Without contacts or users the list still works, with fewer matches or no names to tag.
    const contacts = await queryAll(sf, `SELECT Email, AccountId FROM Contact WHERE Email != null AND Account.Account_Stage__c IN (${stages})`).catch((err) => (problems.push(`contacts not read, so fewer customers are recognised: ${message(err)}`), []));
    // A list without contacts never replaces one that has them.
    if (problems.length && Object.keys((await readCustomers(env.LEADS))?.emails ?? {}).length) throw new Error(problems.pop());
    const ids = [...new Set(accounts.map((a) => str(a.AccountManager__c)).filter(Boolean))];
    const users = ids.length ? await queryAll(sf, `SELECT Id, Name, Email, IsActive FROM User WHERE Id IN (${soqlList(ids)})`).catch((err) => (problems.push(`account managers not read, so nobody is tagged: ${message(err)}`), [])) : [];
    const list = buildList(accounts, contacts, users, now);
    await env.LEADS.put(CUSTOMERS_KEY, JSON.stringify(list));
    const reachable = new Set([...Object.values(list.emails), ...Object.values(list.domains)]).size;
    // name_only: accounts with no website or contact, matched only when the name and email domain agree.
    console.log(JSON.stringify({ customers: "synced", accounts: accounts.length, contacts: contacts.length, domains: Object.keys(list.domains).length, name_only: accounts.length - reachable, no_manager: list.accounts.filter((a) => !a.manager).length, problems }));
    return { ok: true, accounts: accounts.length, problems };
  } catch (err) {
    problems.push(message(err));
    console.error(JSON.stringify({ customers: "sync failed", error: message(err) }));
    return { ok: false, accounts: 0, problems };
  }
}

// The daily cron: sync, and tell the people who get the daily check if anything went wrong.
export async function dailyCustomerSync(env: CustomerEnv, now = Date.now()): Promise<void> {
  const { ok, problems } = await syncCustomers(env, now);
  if (!problems.length) return;
  await alertTeam(env, `🚨 *Customer list ${ok ? "is incomplete" : "didn't refresh from Salesforce"}*\n${problems.map((p) => `• ${p}`).join("\n")}${ok ? "" : "\nThe last list stays in use. With no list, customers are sent to an AE like any lead."}`);
}

// The 30-minute cron: only when there is no list, or it's more than a day old.
export async function syncIfStale(env: CustomerEnv, now = Date.now()): Promise<void> {
  if (!env.LEADS) return;
  const list = await readCustomers(env.LEADS);
  if (!list || now - list.synced > STALE_MS) await syncCustomers(env, now);
}
