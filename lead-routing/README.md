# Momos Lead Routing

```
Framer form ──► Cloudflare Worker
                  ├─ spam check + region (instant)
                  ├─ Claude Haiku: ICP fit? (max 3s, spinner on the form)
                  │
                  ├─ any lead that isn't spam, Jill  ──► Jill's Google Calendar
                  ├─ any lead that isn't spam, James ──► James's Google Calendar
                  ├─ Gmail etc. under 6 locations    ──► thank-you popup, emailed to SMALL_LEADS_TO, no Slack post
                  ├─ existing customer               ──► "already with Momos" popup, account manager tagged in Slack
                  └─ spam                            ──► thank-you popup

                  optional, after the redirect:
                  └─ Claude Opus + web search ──► JSON ──► Zapier ──► Salesforce + Slack
```

- `framer/LeadForm.tsx`: the Book a Demo form (Framer code component).
- `worker/`: the Cloudflare Worker.

## Routing

| Form | Region | AE |
|---|---|---|
| US / Canada / Mexico, Pacific or Mountain time zone | West Coast | James |
| US / Canada / Mexico, any other time zone | East Coast | Jill |
| UK, Europe, Turkey, UAE, Saudi, Qatar, Kuwait | Middle East / Europe | Jill |
| Australia, NZ, Southeast Asia, Japan, Korea, HK, India | APAC | James |
| "Other" | guessed from time zone | |

The form has no State field. West vs East comes from the visitor's browser time zone. If that is missing or not a North American one (someone travelling, odd browser settings), the Worker uses the state Cloudflare finds from their IP address. If that doesn't settle it either (for example a US lead browsing from Vietnam), Jill and James take turns (see round robin below).

To change who gets which region, edit `ROUTES` in `worker/src/route.ts`.

**Round robin:** Jill and James take turns on two kinds of lead, sharing one turn:
- **Big brands:** a lead that picks **50-249** or **250+** locations, or one Claude knows is that big, whatever the region.
- **Unclear region** (Dec 2026): the form, time zone and IP don't say where the visitor is, for example a US lead browsing from Vietnam. Before, these defaulted to Jill. A personal-email follow-up with an unclear region takes a turn too, so the follow-up is shared.

 The same email within 30 days goes back to the AE it got before. Leads with 1-5 or 6-49 locations keep region routing. The turn is kept in the `LEADS` KV store; if it's missing or fails, the region's AE is used. Each lead's log line shows `round_robin: true` and `round_robin_reason` (`50+ locations` or `region unclear`) when it applied. Zapier gets `routing.round_robin_reason` too. Code: `worker/src/roundrobin.ts` (`ROUND_ROBIN_BUCKETS` and `ROUND_ROBIN_AES`).

## Existing customers

A customer who fills in the form gets the "You're already with Momos!" popup, not an AE's calendar. Beacon posts it in the inbound channel and tags their account manager. Code: `worker/src/customers.ts`.

**The list:** every day at 01:00 UTC the Worker reads the accounts whose `Account_Stage__c` is Onboarding, Adoption, Expansion or Advocacy (`CUSTOMER_STAGES` in `worker/wrangler.toml`), their contacts' emails and their account managers (`AccountManager__c`). The list is kept in the `LEADS` store, never in GitHub. If it's missing or over 25 hours old, the 30-minute cron tries again. A failed sync keeps the last list and sends a 🚨 message to `DAILY_REPORT_TO`.

| What matches | What happens |
|---|---|
| The email is a contact on the account (Gmail included) | Popup |
| The email domain is the account's website or its contacts' domain | Popup |
| The company name, and the email domain spells it (`jo@tacoplace.com`, "Taco Place") | Popup |
| Only the company name | Books as usual. The Slack post says "⚠️ May already be a customer" with the account manager's name |

- Order: spam → existing customer → ICP → region. Customers skip Claude and the round robin, and no Salesforce lead is made (only if the Slack post fails does the request go to Zapier).
- Churned accounts aren't on the list, so they book with an AE.
- An account with no website or contacts in Salesforce is only recognised by its name. The daily log line `customers: synced` counts these as `name_only`. Adding a contact or website fixes it at the next sync.
- Someone who opens a calendar link directly skips the form, so this doesn't catch them.

**Setup:** the Salesforce integration user (`SF_CLIENT_ID`) needs read access to Account (with `Account_Stage__c`, `AccountManager__c` and `Website`), Contact and User. Then paste the new `framer/LeadForm.tsx` into Framer and publish it. Until then customers book with an AE as before, and the Slack post says "⚠️ Already a customer".

## ICP check

Before answering the form, the Worker asks Claude Haiku 5.5 whether the lead is an ICP fit. Claude sees the company name, job title, email domain, country and location count, and judges from what it already knows. There is no web search or website lookup here, so it stays fast (about 1 to 1.5 seconds).

- Every lead that isn't spam gets their AE's calendar (`status: routed`), whatever the location count and whatever Claude answers. Spam gets the thank-you popup (`status: spam`).
- Exception: a personal email books only with 6+ locations. It counts as personal when the domain is a free provider: Gmail, Outlook/Hotmail/Live, Yahoo, iCloud, Proton, AOL and about 50 more, including country versions such as `yahoo.co.uk` or `hotmail.com.au` (`FREE_EMAIL` and `FREE_EMAIL_FAMILY` in `worker/src/route.ts`). Only the answers `6-49`, `50-249` and `250+` book (spaces and long dashes are ignored). Anything else, `1-5`, blank or an odd value, gets the thank-you popup (`status: follow_up`, reason `personal email, 1-5 locations`). The lead still goes to Salesforce and `SMALL_LEADS_TO` gets it by email, never the inbound channel. Spam is checked first, so a junk Gmail is still spam. The rule is `PERSONAL_EMAIL_BOOKS` in `worker/src/route.ts`.
- **Brand size (Dec 2026):** people often answer the location question for their own store. The form now asks "How many locations does your brand have in total?" with the hint "Count every location of your brand or group, not just yours." The ICP check also gives `brand_locations`: the whole brand's size when Claude recognises the brand and is sure, else `unknown`. The Worker uses the bigger of the two (Claude never makes a lead smaller). So a Gmail lead that said 1-5 from a brand Claude knows has 6+ books a demo (reason `claude: brand has 250+ locations (form said 1-5)`), and a brand Claude knows has 50+ joins the round robin. Gmail 1-5 leads now wait for the ICP check too (up to 3 seconds). If it fails, they keep the popup. The log line shows `form_locations` and `size`. Code: `leadSize` and `sizeUp` in `worker/src/index.ts`, the prompt in `worker/src/fit.ts`.
- The order is always **spam → ICP → region**. Every booking has an AE: if the country and time zone don't settle the region, the IP location is tried (country, and the state in North America). If that doesn't settle it either, the region is `unknown` and Jill and James take turns. Claude's guess of the company's HQ no longer picks the AE.
- A `maybe`, a low-confidence answer, or Claude over 3 seconds or failing still books the calendar. `routing.reason` says why (for example `claude maybe 0.6: size unclear` or `fit check unavailable`), so the AE can see it in Slack.

Obvious spam (filled honeypot, form filled in under 2 seconds, bad or throwaway email) never reaches Claude.

What counts as ICP is the prompt in `worker/src/fit.ts`. Since Nov 10, 2026 Claude's answer never turns a lead away. `FIT_MIN_CONFIDENCE` only decides whether the Slack post says 🟢 (sure) or 🟡/🟠 (unsure / Claude thinks it's not a fit).

Every lead writes one line to the Worker's **Logs** tab: company, region, AE, Claude's verdict and confidence. Check it now and then to see who is being turned away.

## Setup

### 1. Anthropic API key

On console.anthropic.com (with the shared `marketing-team@momos.com` login): add billing, set a monthly spend limit, and create a key under **API Keys**.

### 2. Cloudflare Worker, deployed from GitHub

1. Cloudflare dashboard: **Workers & Pages → Create → Import a repository**.
2. Connect GitHub and pick `dev-momos-marketing/mkt-automation`.
3. Settings:
   - Project name: `momos-lead-routing`
   - Root directory: `lead-routing/worker`
   - Build command: `npm ci`
   - Deploy command: `npx wrangler deploy`
4. Deploy. Every push to the main branch deploys again.
5. Worker → **Settings → Variables and Secrets → Add**: type **Secret**, name `ANTHROPIC_API_KEY`, value the key from step 1.

Booking links, the not-fit page and the allowed websites are in `worker/wrangler.toml`. To change one, edit the file on GitHub and it redeploys.

### 3. Check it

```bash
curl -X POST https://momos-lead-routing.<your-subdomain>.workers.dev \
  -H "Origin: https://www.momos.com" \
  -d '{"firstName":"Test","lastName":"Lead","email":"test@shakeshack.com","company":"Shake Shack","title":"Marketing Director","country":"US","locations":"50-249","timezone":"America/New_York","elapsedMs":8000}'
```

Expect `"url":"https://calendar.app.google/RgDyFpMoE46wfyFv9"` (Jill). Try an agency (`"company":"Bright Digital Agency"`) and expect the thank-you page.

### 4. Framer

1. **Assets → Code → New file** named `LeadForm`, paste in `framer/LeadForm.tsx`.
2. Set `ENDPOINT` at the top to the Worker URL.
3. Put the component on the Book a Demo page in place of the old form.
4. Preview, submit a West Coast, an East Coast and a non-fit lead, check each lands on the right page. Publish.

## Optional: research to Salesforce + Slack

Add a second secret, `ZAPIER_HOOK_URL`. Then, after each redirect, Claude Opus 5.5 checks the lead with up to 3 web searches (is the company real, F&B, real location count, does the person work there, where it is based) and sends this JSON to Zapier:

```json
{
  "lead": { "first_name": "", "last_name": "", "email": "", "company": "", "job_title": "", "country": "", "locations": "" },
  "routing": { "status": "routed | follow_up | not_fit | spam | customer", "reason": "ok", "ae": "James", "region": "us_west", "redirect_url": "", "region_mismatch": false },
  "fit": { "icp_fit": "fit | maybe | not_fit | unavailable | skipped", "confidence": 0.9, "reason": "" },
  "verification": {
    "verdict": "verified | suspicious | spam",
    "icp_fit": "fit | maybe | not_fit",
    "confidence": 0.92,
    "company_name": "", "company_website": "", "industry": "",
    "locations_claimed": "6-49", "locations_found": "18",
    "hq_country": "", "region": "us_west",
    "person_matches_company": true,
    "red_flags": [],
    "summary": "Two lines for the AE.",
    "sources": []
  },
  "utm": { "utm_source": "", "utm_medium": "", "utm_campaign": "", "utm_term": "", "utm_content": "", "utm_channel": "", "gclid_c": "" },
  "meta": { "timezone": "", "page_url": "", "referrer": "", "elapsed_ms": 0, "submitted_at": "" }
}
```

If the research fails or takes over 25 seconds, the lead still goes to Zapier with `"verification": { "verdict": "unavailable" }`. Without `ZAPIER_HOOK_URL`, none of this runs.

Zapier setup:

1. Trigger: **Webhooks by Zapier > Catch Hook** (not Raw). Copy its URL into the `ZAPIER_HOOK_URL` secret.
2. **Salesforce Create Lead**: map `lead__*` and `utm__*` fields. Put `verification__summary` in the description.
3. **Filter**: only continue if `routing__status` is `routed` OR `follow_up`. Leads Claude was unsure about are `routed`, so they always post. Only spam and confident not-fits stop.
4. **Slack** message to #inbound-form-get-started (kept; Beacon's inbound alerts post to their own channel, see below):

```
{{routing__ae}} · {{routing__region}} · {{verification__verdict}} · ICP {{fit__icp_fit}} · {{routing__reason}}
{{lead__first_name}} {{lead__last_name}}, {{lead__job_title}} at {{verification__company_name}}
{{lead__email}} · {{lead__country}} · Locations: said {{lead__locations}}, found {{verification__locations_found}}
{{verification__summary}}
Red flags: {{verification__red_flags}}
```

## Claude through Cloudflare AI Gateway

Set the Worker secret `AI_GATEWAY_URL` and every Claude call (fit check and research) goes through Cloudflare AI Gateway. The gateway reaches Anthropic from a fixed place, so the Worker's location no longer matters: this stops the `403 Request not allowed` errors that came from Cloudflare running the Worker in regions Anthropic doesn't serve. The gateway's dashboard also logs every call.

1. Cloudflare dashboard → **AI** → **AI Gateway** → **Create authentication token** (AI Gateway permission). The `default` gateway is created on the first call that carries this token.
2. Worker → **Settings → Variables and Secrets**, add two **Secrets**:
   - `AI_GATEWAY_URL`: `https://gateway.ai.cloudflare.com/v1/<account id>/default/anthropic` (the account ID is in the dashboard address bar).
   - `AI_GATEWAY_TOKEN`: the token from step 1.

No `AI_GATEWAY_URL`: calls go straight to `api.anthropic.com`, as before. Code: `worker/src/claude.ts`.

## Inbound alerts: every demo request in Slack, from the Worker

After the research, Beacon posts each demo request to the channel in the `INBOUND_SLACK_CHANNEL` Worker secret itself, so no lead depends on Zapier's filter to be seen. Zapier only creates the Salesforce lead. Code: `worker/src/inbound.ts`.

```
*Taco Place*
👤 Sam Rivera, Owner
✉️ sam@tacoplace.com
🌏 United States
🏬 About 70 brand-wide (form said 1-5)
🔗 tacoplace.com
⏳ Sent to Jill's calendar. Not booked yet.
👉 @Jill follow up. Bigger account than the form says.
```

- One fact per line, always in this order. A line with nothing to show is left out. Scores, verdicts and the research summary stay in Salesforce.
- A lead sent to a calendar gets a booking line that only says what the calendar says: ⏳ not booked yet, ✅ booked (with the time), ❌ not booked after 24 hours, or 🚫 cancelled. See **Booking tracking** below.
- The last line tags the AE, with one plain next step when there is one: "Bigger account than the form says." (the web found at least twice the form's answer, and 10 or more), "Confirm their role early in the call.", "Check they're a restaurant before the call.", "Check the company before the call." (research failed), or, for a personal-email lead booked only because Claude knows the brand, "Personal email: the size is Claude's (250+), the form said 1-5. Confirm they work at this brand." (plus "and that it's a restaurant" when Claude doubted the company).
- A personal email with under 6 locations isn't posted (Dec 2026). The first request in 7 days is emailed to the address in the `SMALL_LEADS_TO` secret; repeats are ignored. The lead still goes to Salesforce. See **Small personal-email leads** below.
- Spam and confident not-fits aren't posted. Neither is a booked lead the research calls spam: it goes in the daily 🚫 roll-up instead.
- ⚠️ Not in Salesforce yet: Zapier failed. Add the lead by hand.
- ↩️ the same email submitted again within 7 days: one short line in place of a new post.
- The AE is tagged when `AE_SLACK` is set in `worker/wrangler.toml` (`James=<Slack member ID or email>,Jill=...`). Empty: the name is shown.
- The fit check retries once inside its 3 seconds. If the research still fails, the post goes out at once saying the research is still running. A 5-minute cron retries it for about 2 hours (2, 5, 10, 20, 30, 45, 60, 90 and 120 minutes after the first try) and updates the same post when it works, or says it gave up.
- Every day at 01:00 UTC, Beacon sends a 🚨 check as a DM to each person in `DAILY_REPORT_TO` (`worker/wrangler.toml`, Slack member IDs or emails; empty sends it to the inbound channel) if the day before had no submissions, any Zapier error, or 2 or more Claude failures, and a 🚫 line listing the leads that were turned away. Nothing is posted on a good day with no turn-aways.

Setup: add the Worker secret `INBOUND_SLACK_CHANNEL` (the channel's ID, `C...`; in Slack: channel name → About → Channel ID) and invite Beacon to that channel (`/invite @Beacon`). The `LEADS` KV store (repeats and daily counts) is created by Cloudflare on the first deploy. The Zap's own Slack step can stay: it keeps posting to its channel (#inbound-form-get-started), and Beacon posts to this one.

## Small personal-email leads: by email, not Slack

A lead with a personal email (Gmail etc.) and under 6 locations never posts to the inbound channel. One person gets an email with the details. Code: `emailSmallLead` in `worker/src/followup.ts`.

1. Cloudflare secret `SMALL_LEADS_TO`: that person's email address. It's a secret because this repository is public.
2. `RESEND_API_KEY` and `FOLLOWUP_FROM`: see the setup below. `FOLLOWUP_FROM` also turns on Beacon's emails to these leads. Until they're set, Beacon sends that person a Slack DM. Without `SMALL_LEADS_TO`, nobody is told and the lead is only in Salesforce.
3. In Zapier, add a Filter just before the Zap's **Slack** step: only continue if `routing__status` exactly matches `routed`. Otherwise the Zap still posts these leads to #inbound-form-get-started. Leave the Salesforce step above it as it is.

## AI email follow-up: Beacon asks, then books

A lead with a personal email (Gmail etc.) and 1-5 locations gets no calendar. Most are small, but some are big brands. So within a minute Beacon emails them one question, reads the answer, and sends the AE's calendar only to real brands. Code: `worker/src/followup.ts`.

1. Beacon emails the lead: *"Could you reply with your restaurant brand's name and how many locations it has in total?"*
2. The lead replies. Resend gets the reply and sends it to the Worker.
3. Claude reads it:
   - **Qualified** (food and drink business, 6+ locations): Beacon replies with the AE's calendar link, and tags the AE in the inbound channel (the first time the channel hears of this lead): "✅ … replied: Taco Place, 6-49 locations. Beacon sent them Jill's calendar."
   - **Not a fit, or unclear:** `SMALL_LEADS_TO` is told. Nothing in the channel.
4. Every day at 01:00 UTC, Beacon emails `SMALL_LEADS_TO` "📬 Beacon's email follow-ups, last 24 hours": each lead, their AE, and where it stands (no reply yet, calendar sent, not a fit, needs a look).

- Leads that research calls spam get no email. Each address gets the first email once in 14 days.
- Claude reads at most 3 replies per lead. After it decides, later replies only send a note to `SMALL_LEADS_TO` (or the thread, once there is one).
- If an email can't be sent, `SMALL_LEADS_TO` is told.

### Setup

1. Make a Resend account for Momos (resend.com) on the marketing-team login.
2. **Domains → Add domain.** Use a subdomain, for example `reply.momos.com`, so replies don't touch the main inbox. Add the DNS records Resend shows, and turn on **receiving** for the domain (it adds an MX record). Wait until it says Verified.
3. **API Keys → Create**, full access. In Cloudflare: **Worker → Settings → Variables and Secrets → Add → Secret**, name `RESEND_API_KEY`.
4. **Webhooks → Add webhook.** URL: `https://momos-lead-routing.marketing-team-a27.workers.dev/email/inbound`. Event: `email.received`. Copy its signing secret (starts with `whsec_`) into a Cloudflare secret named `RESEND_WEBHOOK_SECRET`.
5. In `worker/wrangler.toml`, set `FOLLOWUP_FROM = "Momos <hello@reply.momos.com>"` (your verified domain) and deploy.
6. Test: fill in the form with a Gmail address and 1-5 locations. Check the email arrives, reply "Taco Place, 40 locations", and check the inbound channel gets the ✅ note and the calendar email arrives.

If the webhook shows `401` in Resend, the signing secret doesn't match. `503` means `RESEND_WEBHOOK_SECRET` or the other settings aren't set.

## Booking tracking: did the lead really book?

The Worker only sends a lead to Jill's or James's Google Calendar page. It can't see if they picked a time. So a Zap tells it about every new event on each calendar, and the lead's Slack post changes to match. Code: `worker/src/booking.ts`.

| Line in the post | When |
|---|---|
| ⏳ Sent to Jill's calendar. Not booked yet. | Right after the form |
| ✅ Booked with Jill: Wed, Dec 9, 2:00 PM EST | The Zap reported an event with the lead's email as a guest |
| ❌ Not booked after 24 hours. Email them. | No booking 24 hours after the post |
| 🚫 Cancelled the Wed, Dec 9, 2:00 PM EST call with Jill. Email them. | The cancel Zap reported it |
| 📅 Sent to Jill's calendar. Bookings aren't tracked. | `BOOKING_HOOK_SECRET` isn't set |

- Each change also posts a reply in the lead's thread that tags the AE, so they get a Slack notification. (Editing a post alone notifies nobody.)
- If the lead books on the other AE's calendar, the post says "Booked with James" and James is tagged.
- A late booking (after the ❌) still turns the post to ✅. A new time for the same lead says "moved the call to".
- Events with no matching lead (internal meetings, someone who booked from another page) are ignored.
- Leads are matched by email for 14 days after their post. The research retry keeps the booking line when it redraws the post.
- A lead that Beacon's email qualifies (see AI email follow-up) is tracked the same way: once the calendar link goes out, their post shows ⏳, then ✅, ❌ or 🚫.
- Each change saves on the latest record, so a booking that lands while the research retry or the 24-hour check runs isn't undone.

### Setup (about 10 minutes)

1. Make a long random password, for example from a password manager. In Cloudflare: **Worker → Settings → Variables and Secrets → Add → Secret**, name `BOOKING_HOOK_SECRET`, paste it.
2. In Zapier, make a new Zap:
   - **Trigger:** Google Calendar → **New Event**. Sign in with Jill's Google account (or one that can see all event details on her calendar). Calendar: Jill's.
   - **Action:** Webhooks by Zapier → **POST**.
     - URL: `https://momos-lead-routing.marketing-team-a27.workers.dev/booked`
     - Payload Type: `json`
     - Data: `ae` = `Jill` (typed), `attendees` = the event's **Attendee Emails**, `start` = **Event Begins**, `time_zone` = the event's start **Time Zone** (skip it if Zapier doesn't list one), `event_id` = **ID**
     - Headers: `x-booking-key` = the password from step 1
   - Test it. Zapier should show `{"matched":0}` for an old event. That's fine.
3. Copy the Zap for James: change the Google account and calendar, and set `ae` = `James`.
4. Optional, for cancellations: copy both Zaps, change the trigger to **Event Cancelled**, and add `status` = `cancelled` to the Data.
5. Test end to end: fill in the form as a test lead, check the post says ⏳, book a time on the calendar page, and check the post turns ✅ within a minute or two (Zapier's polling time).

If the Zap's answer is `401`, the `x-booking-key` header doesn't match the secret. `503` means `BOOKING_HOOK_SECRET` isn't set on the Worker.

## Ask Beacon: answers when tagged in Slack

Tag `@Beacon` with a question and it answers in the thread: "who is Burger Co?", "how many leads came in this week, by source?", "how many demo requests yesterday, and who was turned away?". It posts "⏳ Looking into it…" and edits in the answer, usually within 10 to 20 seconds. Code: `worker/src/ask.ts`.

Claude (Haiku by default; set `BEACON_MODEL` to change it) can only read. Its tools:
- `find_leads`: Salesforce leads by company, name or email, with status, source, owner and a link
- `list_leads`: recent leads filtered by source, status, owner or creator, with their status (stage) and a link
- `lead_stats`: lead counts for the last N days by source, status, owner, creator or country, optionally for one source
- `demo_requests`: demo form submissions, spam and turned-away leads per day (the `LEADS` store)
- `web_search`: the open web, up to 3 searches per question

In a thread, Beacon reads the thread first (with the `channels:history` scope) so follow-up questions work. Once Beacon has answered in a thread, replies there get an answer without tagging it again: add the bot events `message.channels` and `message.groups` (private channels) for that.

Setup, in the Slack app (api.slack.com/apps → Beacon):
1. **Basic Information** → copy the **Signing Secret** into the Worker secret `SLACK_SIGNING_SECRET`.
2. **OAuth & Permissions** → bot scopes `app_mentions:read` and `channels:history` (plus `groups:history` for private channels). Reinstall the app.
3. **Event Subscriptions** → on. Request URL: `https://momos-lead-routing.marketing-team-a27.workers.dev/slack/events` (Slack checks it right away; the Worker must already have the secret). Under **Subscribe to bot events**, add `app_mention`. Save.
4. To let Beacon tag people ("@Beacon tag James on this"): add the bot scope `users:read`. Reinstall. Beacon finds the person and tags them in a new reply, since Slack doesn't notify people tagged in an edited message.
5. To ask Beacon in its own DM too: add the bot scope `im:history` and the bot event `message.im`, and turn on **App Home → Messages Tab → Allow users to send messages**. Reinstall.

Beacon only hears mentions in channels it's a member of. In a private channel, invite it first. Every Slack event writes a `"slack"` line to the Worker's logs, and a failed post writes `"slack post failed"` with Slack's reason.

## Lead notifier: leads reps add, in one Slack channel

Every 30 minutes the Worker checks Salesforce for leads created 35 to 5 minutes earlier, and Beacon posts the ones reps added by hand to the channel in the `SLACK_CHANNEL` Worker secret (a channel ID).

```
🟢 *Burger Co* · Ana Lopez, VP Marketing
Conference (Attendee) · 24 locations · added by James Burdick · owner @Jill
Open in Salesforce
```

- Leads made by a user in `SKIP_CREATORS` (Momos Marketing, the demo form's automation) are not posted: Inbound leads already reach Slack through Zapier.
- When one person creates more than `BULK_LIMIT` (10) leads in a run, it's an import: Beacon posts one "imported N leads" line. In the last 90 days, 31,491 of 31,779 new leads were imports.
- Status Disqualified, Junk, Spam, Unqualified or Duplicate: not posted.
- There is no score check. Conversion.ai's `Lead_Score_Total__c` is mostly email opens and clicks, and it didn't predict which leads converted.
- The owner is mentioned when Beacon can find their Slack account by email; otherwise their name is shown.

The code is `worker/src/notify.ts`. The settings are in `worker/wrangler.toml` under `[vars]`. Edit them there, not in the Cloudflare dashboard: each deploy resets dashboard values to the file.

Setup:

1. Salesforce admin: an External Client App with the client-credentials flow, run as a read-only integration user that can read Leads.
2. Run the **Salesforce fields** GitHub Action (repository secrets `SF_CLIENT_ID` and `SF_CLIENT_SECRET`; the domain is already in the workflow). It lists the Lead fields, the Lead Source values as stored, and who creates leads. Keep `SKIP_CREATORS` in step with it.
3. Slack: give Beacon the `chat:write` and `users:read.email` scopes, and invite it to the channel (`/invite @Beacon`).
4. Cloudflare Worker secrets: `SF_CLIENT_ID`, `SF_CLIENT_SECRET`, `SLACK_BOT_TOKEN`. `SF_DOMAIN` is already in `wrangler.toml`.
5. The notifier stays off until all of these are set. Check the Worker's **Logs** for `"notifier"` lines: each run logs how many leads it saw, posted and skipped, and why.
6. Keep the Slack step in the Zapier Zap: it is how demo-form leads reach Slack.

## Test

```bash
cd worker
npm ci
npm test            # routing, the ICP gate, timeouts, and a full Worker run with Claude and Zapier faked
npm run typecheck
```

## Ownership

Everything runs on shared Momos accounts (`marketing-team@momos.com`): GitHub, Cloudflare, Anthropic. Keep a second admin on each, and keep the logins and two-step backup codes in the company password manager. If James or Jill changes, edit the URL in `worker/wrangler.toml`.
