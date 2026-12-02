# Lifecycle 2027: Conversion build plan

Build plan for the Momos lifecycle board ("Momos lifecycle marketing plan"), built in Conversion and driven by Salesforce opportunity stage. Nothing here is built yet. Everything is created **paused** inside one new Conversion folder, and a person turns each workflow on after testing.

- **Conversion folder:** `[Lifecycle 2027]`, with sub-folders `00 Foundation`, `01 SQL`, `02 SAL`, `03 SQO`, `04 Pilot`, `05 Live`, `06 Nurture`, `07 Emails`.
- **Naming:** `LC27 · <stage> · <what>`. Example: workflow `LC27 · SQL · Sequence`, email `LC27 · SQL · E1 · Case study · Mid-Market`.
- **UTMs on every link:** `utm_source=email&utm_medium=lifecycle&utm_campaign=lc27-<stage>-<email>`. Example: `lc27-sql-e1`.

---

## 0. What the build is based on

Read from Conversion on 2026-12-02. No changes were made.

| Item | Value |
| --- | --- |
| Salesforce sync | Reads Leads, Contacts, Accounts and Opportunities. Writes contacts and companies (new ones as Leads). Never writes opportunities. |
| Opportunity Stage field | `stage` (`22cd35c3…`). Values: SQL 87, SAL 90, SQO 44, Value Identified 18, Trial 11, Proposal 4, Negotiation 6, Billing 12, Closed Won 1,268, Closed Lost 1,447, Expansion Lead 170, and 4 Renewal stages |
| Stage-entry dates | Date Reached SQL `5e512100…`, SAL `114cee58…`, SQO `60ba09d2…`, Trial `f9b92d17…`, Closed Won `935ed728…`. Also Trial Start `40da2e0a…`, Trial End `0bb6c6c3…`, Closed Lost Date `f317117e…`, Days To Renewal `451a2f18…`, Last Activity `313b3103…`. All are on the Opportunity. |
| Segment | Opportunity Merchant Segment `1d1ba43b…`. Company Merchant_Segment__c `bf7037a3…`: Mid-Market 847, SMB 383, Enterprise 357, Mega Enterprise 165, To be Classified 8,678 |
| Persona | Contact `persona` `476a8d9d…`: Unknown 108,226, Operations 5,860, C-Level 4,056, Marketing 3,737, Customer Service 500. There is **no IT or Finance** value. |
| Project Role | Contact `Project_Role__c` `9c0073ae…`: Project Lead 11, End User 10, Key Decision Maker 6 |
| Lead Status | Contact `lead_status` `fe7e3044…`. Includes "Nurture / Recycle". |
| Contacts on open deals | 141 through a contact role, 272 through the account (SQL, SAL, SQO or Trial) |
| Email limits | 2 per day per contact. No weekly or monthly cap. |
| Senders | marketing@momos.com, thy@momos.com, mathias@momos.com |
| Theme / template | Theme "Default" `dd180053…`. Every lifecycle email uses template `a91ca9d9-b69d-4524-b315-283ff9d4ff2e`, which has the header and the footer (LinkedIn \| Help Center \| Case Studies \| Product Education Hub). |
| Existing topics | Default, Product, Webinar |

### How a stage change starts a workflow

Conversion triggers run per contact, and Stage is an opportunity field. Each stage workflow therefore uses **Contact meets criteria** with an opportunity condition:

```
Contact → Opportunity contact role → Opportunity where Stage = <stage>
  AND Opportunity where Date Reached <stage> is in the last 3 days
```

- **The 3-day window** keeps old deals from enrolling when the workflow is turned on. Only new stage entries enrol.
- **Re-enrolment is "Always"**, so a recycled deal can run the sequence again.
- **Exit condition:** "no contact role on an opportunity where Stage = <stage>". The moment the AE moves the deal, the contact leaves the sequence.
- **A known limit to check at build:** Conversion takes one condition per opportunity operand. The stage check and the date check can each match a different opportunity on the same contact, which is rare (a contact on two open deals). If that matters, the fallback is one Salesforce formula field on Opportunity, `LC_Stage_Entry__c` = Stage name when Last Stage Change is 3 days old or less, blank otherwise. The trigger then checks one field.

### Default stage mapping (change if wrong)

| Board column | Salesforce stages | Workflow |
| --- | --- | --- |
| SQL · meeting booked | SQL | W1 |
| SAL · to SQO | SAL | W2 |
| SQO · pilot signed | SQO, Value Identified | W3 |
| Pilot · convert to paid | Trial. Proposal, Negotiation and Billing get AE tasks only, no marketing email. | W4 |
| Live · adopt + expand | Closed Won, then Account Stage Onboarding / Adoption / Expansion / Advocacy | W5, W6, W7 |
| Nurture | Closed Lost, plus anyone who stalls | W8 to W13 |

---

## 1. Foundation (folder `00 Foundation`)

Build in this order. Workflows reference all of these.

### F1. Topics (3)

| Topic | Used by | Why |
| --- | --- | --- |
| `Sales lifecycle` | W1 to W4, W8, W10 | A prospect who unsubscribes from sales emails stops getting only those. |
| `Customer onboarding` | W6, W7, W14 | Customers keep getting setup emails even if they unsubscribed from sales emails. |
| `Customer updates` | W5, W9, W15 | Monthly health and renewal emails. |

### F2. Contact fields (4)

| Field | Type | Written by | Read by |
| --- | --- | --- | --- |
| `LC_Stage` | Text | Each stage workflow, step 1 (SQL / SAL / SQO / Pilot / Live / Nurture) | Reporting, the Slack messages |
| `LC_Stall_Reason` | Text | Stall steps ("No meeting by D21", "No next step 30d", "No move 45d", "Closed Lost", "No decision 30d after pilot") | W8, the monthly nurture email, the AE Slack message |
| `LC_Nurture_Entered` | Date | W8 step 2 | W8 D90 recycle check |
| `LC_Track` | Text | W5 (Admin / User) | W6, W7 |

Sync `LC_Stage` and `LC_Stall_Reason` to Salesforce Contact and Lead. A Salesforce admin creates the matching fields first.

### F3. Audiences (4)

| Audience | Rule | Use |
| --- | --- | --- |
| `LC27 · Open deal` | Contact role on an opportunity in SQL, SAL, SQO, Value Identified, Trial, Proposal, Negotiation or Billing | Exit and suppression for every cold or nurture workflow |
| `LC27 · Live customer` | Company has an opportunity in Closed Won, **or** Account_Stage__c is Onboarding / Adoption / Expansion / Advocacy | Exit and suppression for sales and nurture |
| `LC27 · Nurture pool` | Added and removed by workflows (static) | Monthly nurture, intent alerts |
| `LC27 · Admins` | Live customer AND (Project Role is Project Lead or Key Decision Maker, OR persona is C-Level or Operations with a contact role on the Closed Won opportunity) | W6, W9, renewal |

### F4. Salesforce campaign `LC27 Lifecycle`

- **Member statuses:** `Enrolled - SQL`, `Enrolled - SAL`, `Enrolled - SQO`, `Enrolled - Pilot`, `Stalled`, `Nurture`, `Intent`, `Recycled`, `Won` (responded), `Onboarding`.
- **Updates:** every workflow sets the member status at entry and at stall.
- **Reports:** Salesforce can then show how many contacts sit in each status, how many stall, and which campaigns drive Recycled → Won.

### F5. Email settings

- **Weekly cap:** add 3 per contact per week, next to the existing 2 per day.
- **Onboarding emails** (W6, W7) are set to ignore the communication limit so setup steps aren't delayed by marketing sends. They are still sent on the `Customer onboarding` topic, so unsubscribing works.

### F6. Edits to existing workflows (3)

Add exit condition "in `LC27 · Open deal` OR in `LC27 · Live customer`" to:

- `[Lifecycle] Momos 2.0 - Warm leads - Tier 1-2 09.2026`
- `[Lifecycle] Momos 2.0 - Cold leads - Tier 3-5 09.2026`
- `[Lifecycle] Tier 4 - Cold Lead Warm-Up 06.2026`

`[Lifecycle] 08.2026 Close Lost - Agents - Thy P` keeps running. W8 skips anyone who is still enrolled in it, so no contact gets both.

### F7. Salesforce prerequisites (admin)

1. **Contact roles:** AEs add every buyer as a contact role on the opportunity from SQL onward, with the role (Decision Maker, Champion, Evaluator, Technical, Finance). This is the switch that puts a person in a sequence.
2. **New formula field** `Days_To_Trial_End__c` on Opportunity = `TrialEndDate__c - TODAY()`. W4 uses it for the D-14 readout and the post-pilot stall. Conversion can only compare dates against the past.
3. **Optional:** formula field `LC_Stage_Entry__c` (see above).
4. **Contact owner:** each AE owns the contacts on their opportunities. Salesforce tasks go to the contact owner.

---

## 2. Account lifecycle workflows

> W0 (demo booked) and the step-by-step build sheet for W1–W4c are in `WORKFLOWS_SALES_PILOT.md`. Where the two differ, that file wins.

Common pieces:
- **Send window** (`WAIT_FOR_WINDOW`): Mon–Thu, 9:00–11:00, recipient's timezone.
- **Task** (`CREATE_SALESFORCE_TASK`): assigned to the contact owner. Due the same day, reminder at 9:00, priority Normal unless noted.
- **Slack:** posted in `#lifecycle-alerts`, @-mentioning the owner where possible. The channel ID is set at build.

### W1 `LC27 · SQL · Sequence`

**Trigger:** Contact meets criteria. Contact role on an opportunity with Stage = SQL, and Date Reached SQL in the last 3 days. Re-enrol: Always.
**Exit:** no longer on an SQL opportunity, OR global unsubscribe, OR in `LC27 · Live customer`.

| # | Day | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | Update field | `LC_Stage` = SQL |
| 2 | D0 | Campaign member | `LC27 Lifecycle` → Enrolled - SQL |
| 3 | D0 | If/else on Merchant Segment (company) | Branches: SMB · Mid-Market · Enterprise + Mega Enterprise · All others |
| 4 | D0 | Send window → **Send email** | `LC27 · SQL · E1 · Case study · <segment>` (4 variants, see email S1) |
| 5 | D0 | Join | |
| 6 | D1 | Task | "D1: personal intro + call {{first name}} at {{company}}". Description: "Personal email from your inbox: why you, why now, one question. Then call. Script: momos.com/sales/sql-d1." Priority High. |
| 7 | D4 | Task | "D4: LinkedIn connect + review teardown". Description: "Connect on LinkedIn. Send a 3-line teardown of their Google reviews: average rating, reply rate, one review worth replying to this week." |
| 8 | D7 | Send window → **Send email** | `LC27 · SQL · E2 · Alfie + Rockie in 60 seconds` |
| 9 | D10 | Task | "D10: follow-up call" |
| 10 | D12 | Send window → **Send email** | `LC27 · SQL · E3 · Peer brand proof` |
| 11 | D14 | Task | "D14: breakup email, close the loop". Description: "Short and honest: we'll stop following up, here's the one link to come back to." |
| 12 | D21 | Wait | Anyone still here hasn't moved past SQL, because the exit removes everyone who has. |
| 13 | D21 | Update field | `LC_Stall_Reason` = "No meeting by D21" |
| 14 | D21 | Slack | "🟠 SQL stalled: {{first name}} {{last name}}, {{company}}. No stage move in 21 days. Moved to nurture." |
| 15 | D21 | Start workflow | W8 Nurture entry |

### W2 `LC27 · SAL · Sequence`

**Trigger:** stage SAL and Date Reached SAL in the last 3 days. Re-enrol: Always.
**Exit:** no longer on a SAL opportunity, unsubscribe, or live customer.

| # | Day | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | Update field, campaign member | `LC_Stage` = SAL. Status Enrolled - SAL. |
| 2 | D0 | Task | "Meeting recap + ROI snapshot to {{first name}}". Description: "Recap in their words: problems named, locations, current tools. Attach ROI snapshot (template in Drive)." Priority High. |
| 3 | D3 | Send email | `LC27 · SAL · E1 · Why brands switched from their survey vendor` (SMG displacement story) |
| 4 | D5 | Task | "Map champion + buying committee". Description: "Add every person as a contact role with a role: Ops, CX, IT, Finance, exec. They get the SQO persona emails." |
| 5 | D10 | Send email | `LC27 · SAL · E2 · Product tour video` |
| 6 | D12 | Task | "Conference dinner invite (if an event is within 60 days in their region)" |
| 7 | D17 | Send email | `LC27 · SAL · E3 · Segment benchmark` (if/else on segment for the benchmark link, same 4 branches as W1) |
| 8 | D30 | Update field, Slack, Start W8 | Stall reason "No next step in 30 days" |

### W3 `LC27 · SQO · Committee drip`

**Trigger:** stage SQO (or Value Identified) and Date Reached SQO in the last 3 days. Re-enrol: Always.
**Exit:** opportunity has moved to Trial / Closed Won, unsubscribe, or live customer. Closed Lost doesn't exit here; step 9 handles it.

| # | Day | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | Update field, campaign member | `LC_Stage` = SQO. Status Enrolled - SQO. |
| 2 | D1 | Task | "Send persona kits to the committee: Ops, CX, IT, Finance" |
| 3 | D3 | Task | "Security + POS one-pager to IT contact" |
| 4 | D2 | If/else on persona | Operations · Customer Service · C-Level · Marketing · IT* · Finance* · All others (*once enrichment adds these values) |
| 5 | D2 / D9 / D16 | Send email in each branch | 2 persona emails per branch (Q-Ops-1/2, Q-CX-1/2, Q-Exec-1/2, Q-Mkt-1/2, Q-Gen-1/2), then join |
| 6 | D21 | Send email | `LC27 · SQO · Customer reference video` (everyone) |
| 7 | D7 | Task | "Share Momos Demo sandbox access with the champion" |
| 8 | D45 | Wait for condition (max 45 days) | Stage is Closed Lost |
| 9 | — | If/else | **Closed Lost:** stall reason "Closed Lost", Start W8. **Timed out at D45:** stall reason "No stage move in 45 days", Slack, Start W8. |

### W4 `LC27 · Pilot · Program`

**Trigger:** stage Trial and Date Reached Trial in the last 3 days. Re-enrol: Always.
**Exit:** Closed Won (W5 takes over), unsubscribe.

| # | Day | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | Update field, campaign member | `LC_Stage` = Pilot. Status Enrolled - Pilot. |
| 2 | D0 | Task (High) | "Pilot kickoff: write down 3 success criteria with {{company}} and put them in the opportunity's Decision Criteria" |
| 3 | D1 | Send email (topic Customer onboarding) | `LC27 · Pilot · P1 · Your pilot starts here` |
| 4 | D5 | Send email | `LC27 · Pilot · P2 · Tips for your pilot locations` |
| 5 | D7 | Start workflow | W4b Weekly scorecard (loop) |
| 6 | Mid-pilot | Wait for condition: Days_To_Trial_End ≤ 15 → Task | "Mid-pilot win share: send one result from their own locations" |
| 7 | D-14 | Wait for condition: Days_To_Trial_End ≤ 14 → Task (High) | "Book results readout before {{Trial End}}" |
| 8 | End + 30 | Wait for condition: Days_To_Trial_End ≤ -30 | Still in Trial or post-pilot stages → stall reason "No decision 30 days after pilot end", Slack, Start W8 |
| 9 | — | Separate small workflow W4c | Trigger: Stage = Closed Lost and Date Reached Trial is set → stall reason "Lost after pilot", Start W8 |

**W4b `LC27 · Pilot · Weekly scorecard`**
- **Trigger:** called by W4.
- **Loop:** wait until Monday 9:00 recipient time → send `LC27 · Pilot · P3 · Your week in the pilot` → wait 7 days → repeat while Stage = Trial (up to 6 weeks).
- **Contents:** phase 1 links to the pilot dashboard in Momos. With product events (section 5), it shows the week's numbers.

### W5 `LC27 · Live · Account handoff`

**Trigger:** Contact role on an opportunity with Stage = Closed Won and Date Reached Closed Won in the last 3 days. Re-enrol: Never per opportunity (Always if expansion deals should re-run).

| # | Node | Detail |
| --- | --- | --- |
| 1 | Update field, campaign member | `LC_Stage` = Live. Status Won. |
| 2 | Update audience | Remove from `LC27 · Nurture pool` |
| 3 | Task to CSM (Onboarding Owner) | "CSM + exec welcome call with {{company}}". `assignToContactOwner` is off; the task goes to the onboarding owner ID. Confirm at build that Conversion can read Onboarding Owner, or a CSM pool is used. |
| 4 | If/else | Project Role is Project Lead / Key Decision Maker, OR persona is C-Level / Operations → `LC_Track` = Admin, Start W6. All others → `LC_Track` = User, Start W7. |

**W5b `LC27 · Live · QBR + renewal`** (scheduled, 1st Monday of each month, 9:00 SGT/ET)
- **Condition:** in `LC27 · Admins`.
- **QBR month** (months 3, 6, 9 and 12 after Closed Won): task "QBR prep for {{company}}".
- **Renewal:** Days To Renewal ≤ 90 and > 60 → task "Renewal kickoff, D-90" (High) + email `LC27 · Live · R1 · Planning your next year`.

### W6 `LC27 · Live · Admin onboarding` (30 days)

**Trigger:** called by W5 (Admin). Topic: Customer onboarding.
**Activated means:** setup complete and team invited.

| Day | Email | Activation check before sending (needs product events, section 5) |
| --- | --- | --- |
| D0 | O-A1 Welcome + setup checklist | none |
| D2 | O-A2 Invite your team, set roles | Skip if `team_invited` event received |
| D5 | O-A3 Alfie: set policies + offers | Skip if `alfie_policy_published` |
| D10 | O-A4 Rockie Canvas + Daily | none |
| D20 | O-A5 Your first insights report | none |
| D30 | O-A6 Health check with your CSM + task to CSM "30-day health check" | none |

### W7 `LC27 · Live · User onboarding` (30 days)

**Trigger:** called by W5 (User), and also the product event `user_invited` (a new user added later).
**Activated means:** mobile app installed and logging in weekly.

| Day | Email | Skip if |
| --- | --- | --- |
| D0 | O-U1 Welcome, get the Momos app | `mobile_installed` |
| D3 | O-U2 Your inbox, every review and message in one place | |
| D7 | O-U3 Reply to your first review in under a minute | `first_reply_sent` |
| D14 | O-U4 Rockie Daily for your location | |
| D30 | O-U5 Three habits of the best-run locations | |

---

## 3. Nurture + recycle

### W8 `LC27 · Nurture · Entry`

**Trigger:** called by another workflow (W1–W4). Re-enrol: Always.
**Exit:** in `LC27 · Open deal` or `LC27 · Live customer`.

| # | Day | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | If/else | Enrolled in `[Lifecycle] 08.2026 Close Lost - Agents - Thy P` in the last 60 days → end |
| 2 | D0 | Update field | `LC_Stage` = Nurture. `LC_Nurture_Entered` = today. |
| 3 | D0 | Update audience | Add to `LC27 · Nurture pool` |
| 4 | D0 | Campaign member | Status Nurture |
| 5 | D0 | Sync contact | Lead Status = "Nurture / Recycle" (Leads only) |
| 6 | D90 | Wait 90 days | Contacts who showed intent have already left (W11–W13 move them out of the pool) |
| 7 | D90 | If/else | **Still in Nurture pool:** Task to owner (High): "Recycle {{company}} to SQL: new opportunity + fresh sequence. Reason it stalled: {{LC_Stall_Reason}}". Then Slack. Then campaign status Recycled. **Otherwise:** end. |

Conversion can't create or reopen an opportunity, so the AE does that step. The new SQL opportunity re-enrols the contact in W1. A Salesforce Flow can automate it later.

**W8c `LC27 · Nurture · Closed Lost entry`:** trigger is Stage = Closed Lost and Closed Lost Date in the last 3 days. It sets stall reason "Closed Lost", then Start W8. This catches deals lost outside a running sequence.

### W10 `LC27 · Nurture · Monthly email`

- **Trigger:** Scheduled. 2nd Tuesday of each month, 10:00 recipient time. Condition: in `LC27 · Nurture pool` AND subscribed. Re-enrol: Always.
- **Step 1:** if/else on persona → send this month's edition (Ops / CX / Exec / Marketing / General).
- **Editions rotate:** month 1 benchmark, month 2 switching story, month 3 event or webinar invite. Emails N1–N3 below. Marketing writes a new set each quarter.

### W11–W13 Intent alerts (one trigger each)

| Workflow | Trigger | Condition |
| --- | --- | --- |
| W11 `LC27 · Intent · Pricing visit` | Page visit, URL contains `/pricing` or `/get-started` | In Nurture pool |
| W12 `LC27 · Intent · Webinar signup` | Added to a campaign of type Webinar | In Nurture pool |
| W13 `LC27 · Intent · High-intent click` | Email click where the link contains `get-started`, `demo` or `pricing` | In Nurture pool |

All three run the same steps:
1. Remove from `LC27 · Nurture pool`.
2. Campaign status Intent.
3. Task to the owner (High, due today): "{{first name}} at {{company}} just <signal>. Was {{LC_Stall_Reason}}. Call today and move the opportunity back to its stage."
4. Slack "🟢 Intent: …".
5. Re-enrol: Always, with a 14-day cooldown (exit if a Task was created in the last 14 days; check at build).

**Replies:** Conversion has no "email replied" trigger. Phase 2 uses Gong or Salesforce to set a field (`Last_Reply_Date`), and a W13b "field changed" workflow runs the same steps.

---

## 4. Live customer workflows

- **W14 `LC27 · Live · Monthly account health`** (scheduled, first Wednesday, admins only): sends O-H1 with that account's numbers from Momos, sent through the API trigger or company fields (section 5).
- **W15 `LC27 · Live · Re-engagement`:**
  - **Trigger:** product event `account_inactive_14d` (no logins from anyone at the account for 14 days) or `user_inactive_21d`.
  - **Emails:** O-R1, then O-R2 after 7 days.
  - **Day 10:** task to the CSM.

---

## 5. Product data (the dependency for W4b, W6, W7, W14, W15)

The Momos app sends these to Conversion through the custom event API (`POST /api/v2/events`) or the workflow trigger API. Engineering owns this.

| Event | Payload | Used by |
| --- | --- | --- |
| `setup_completed` | account_id | W6 skip, activation report |
| `team_invited` | account_id, invited_count | W6 |
| `user_invited` | account_id, role | W7 trigger |
| `mobile_installed` | platform | W7 |
| `weekly_active` | week | W7, W15 |
| `first_reply_sent` | channel | W7 |
| `alfie_policy_published` | | W6 |
| `account_inactive_14d`, `user_inactive_21d` | | W15 |
| `monthly_health` | reviews, avg_rating, reply_rate, response_time, top_issue | W14 |
| `pilot_week` | reviews_replied, issues_resolved, guests_recovered | W4b |

Until this exists, W6 and W7 run as time-based emails with no skips, W14 links to the in-app report instead of showing numbers, and W15 stays off.

---

## 6. Emails

### How a Momos lifecycle email is built

This matches the September lifecycle emails (`[Lifecycle] Momos 2.0 …`, `[Lifecycle] 08.2026 Close-lost …`):

- **Template** `a91ca9d9-…`, theme Default. Header logo, hero image, body, one red button, sign-off, footer links (LinkedIn | Help Center | Case Studies | Product Education Hub).
- **Sender:**
  - Sales stages (W1–W3, W8, W10): sender name "{{owner first name}} from Momos" if the owner token works. If it doesn't, "Thy from Momos" with reply-to marketing@. Phase 2 adds one sender per AE so replies reach the AE.
  - Pilot and Live: "Momos Guest AI" (marketing@).
- **Body:**
  - Starts "Hi {{ contact.first_name }},".
  - 3–5 short paragraphs of 1–3 sentences each, 80–140 words.
  - One idea and one button per email.
  - Sign-off "Best," + name + "Momos Guest AI" (sales), or "Talk to you soon. / Momos Guest AI Team" (product).
- **Voice** (same rules as the blog):
  - Write to "you". Be specific and practical.
  - No hype words (unlock, seamless, leverage, game-changer), no "X, not Y" sentences.
  - American spelling.
  - Every number names its source, and customer numbers only come from a published momos.com case study.
- **Subject lines:** under 45 characters, sentence case, no emoji. Preview text adds what the subject leaves out.
- **Links:** momos.com pages with UTMs. Videos are hosted on momos.com or the Product Education Hub, never Drive.
- `[ASSET]` marks a link or file that marketing must confirm exists. `{{ company }}` is the company name token; the exact key is confirmed at build.

### Templates built in Conversion (2026-12-02)

Every LC27 email starts from one of these. They follow the Marketing Brand Design System:
- Cream #FBF8F4 page with a white card (24px corners).
- Poppins, falling back to Arial in Gmail and Outlook, which don't load web fonts.
- Ink #15181E headings and #4D4D4D body text.
- Sentence-case eyebrows.
- One verb-first button with 12px corners: red, or Rockie olive #5F7536 on the scorecard.
- Footer links, the address and unsubscribe.

The first name and company name are live fields. `[Brackets]` mark the text to swap.

| Template | Conversion id | Images | Use for |
| --- | --- | --- | --- |
| `LC27 · Template · Personal note (sales)` | `2ccb50e1-6786-4b24-9b97-6ce59fc04c0c` | Banner: "Guest experience for every location", with the three agents on a coral-blush panel. A strip of customer logos under the signature (Potbelly, Caribou Coffee, Hopdoddy, Papa Murphy's) | S3, breakup-style notes, nurture notes. No button, an inline link only, so it reads like a 1:1 email. |
| `LC27 · Template · Content drop (case study / video)` | `7eb04d20-232b-4b3a-a5a6-9d894fa92f88` | Header 01: Rockie studying the data, line graph, coral-blush panel. Blush band with 3 result numbers and a pull quote. | S1, S2, A1–A3, SQO persona emails, Q-Ref, N1–N2 |
| `LC27 · Template · Onboarding step` | `d4d75b25-1f65-49aa-b0f8-f50a004e7d23` | Header 02: red announcement with the agents cheering. One row per agent with the Alfie, Rockie and Rosie avatars. | P1, P2, O-A1–A6, O-U1–U5 |
| `LC27 · Template · Scorecard / report` | `01922538-6f62-4256-a6db-9c92f855eef2` | Rockie layout: Rockie with the magnifier, olive line graph. Olive band with 3 numbers, plus a "Rockie's note" row. | P3 weekly scorecard, O-H1 monthly health, R1 renewal |
| `LC27 · Template · Event invite` | `b48ff2e0-5dbf-4255-b4cc-543e6f5a31a8` | Header 04: Alfie with a peace sign, blush panel, bar graph. Blush card for When / Where / Who. | N3, conference dinner invites |

The header images are rendered from `email-images/build_headers.py` (HTML) with `email-images/render.js` (Playwright), at 1200×400. They use the brand system's mascots, logo, sparkles, charts and dot ground. To change a headline, edit the HTML, re-render, and upload the PNG to Conversion again. The template JSON comes from `gen_templates.py`. The brand assets aren't committed: copy them from the brand system artifact into `email-images/a/` before re-rendering.

### W1 SQL

**S1 · Case study by segment** (D0, 4 variants)
- Subject: `How {{peer brand}} runs guest experience`
- Preview: `What changed across their locations, in their words`

> Hi {{ contact.first_name }},
>
> Thanks for making time to talk with us. Before we meet, here's how a brand close to {{ company }} in size uses Momos.
>
> {{peer brand}} runs {{n}} locations. Their team used to read reviews and guest messages location by location. Now every review and message lands in one inbox, replies go out in their brand voice, and managers see which issues repeat across locations.
>
> The full story is a five-minute read.
>
> [Read the {{peer brand}} story]
>
> Best,
> {{owner}}, Momos Guest AI

| Variant | Peer brand + link |
| --- | --- |
| SMB | `[ASSET]` SMB case study (Sumo Sushi or Mr. Pickles) |
| Mid-Market | Papa Murphy's, `/case-studies/papa-murphys-turns-guest-feedback-into-2m-in-recovered-revenue`. "$2M in recovered revenue" may be quoted after checking the page. |
| Enterprise / Mega | `[ASSET]` Potbelly or Caribou Coffee story |
| All others | Momos case studies hub |

**S2 · Alfie + Rockie in 60 seconds** (D7)
- Subject: `Two agents, 60 seconds`
- Preview: `What Alfie and Rockie do across your locations`

> Hi {{ contact.first_name }},
>
> Most teams we talk to have the same two jobs that never get finished: answering every guest, and knowing which locations need attention this week.
>
> Momos has an agent for each. Alfie answers guest messages and reviews around the clock, in your brand voice. Rockie watches every location and tells your team where an issue starts, with the reviews behind it.
>
> This 60-second video shows both working on a real multi-location account.
>
> [Watch the 60-second video] `[ASSET]`
>
> Best,
> {{owner}}

**S3 · Peer brand proof** (D12)
- Subject: `Who else is running Momos`
- Preview: `Brands like Potbelly, Condado Tacos and Hopdoddy`

> Hi {{ contact.first_name }},
>
> A quick one. If you're weighing whether a platform like ours fits a brand of your size, it helps to know who else uses it.
>
> Potbelly, Condado Tacos, Caribou Coffee, Hopdoddy and Papa Murphy's all run guest experience on Momos. Their teams use it to reply to reviews, answer guest messages and spot issues across locations.
>
> If any of those names is a useful comparison for {{ company }}, I'm happy to share how they set it up.
>
> [See customer stories]
>
> Best,
> {{owner}}

### W2 SAL

**A1 · Switching story** (D3)
- Subject: `Why brands moved off their survey tool`
- Preview: `What changed when feedback and action sat in one place`

> Hi {{ contact.first_name }},
>
> A lot of brands we meet already run guest surveys. The surveys work. The trouble is what happens after: scores land in a report, and nobody owns the follow-up.
>
> `[ASSET: approved switching story, customer name + 2 sentences on what they replaced and what changed]`
>
> If you're running a survey program today, this is the part worth comparing.
>
> [Read how they switched]
>
> Best,
> {{owner}}

SMG is named only if the customer approved it in their story.

**A2 · Product tour** (D10)
- Subject: `A 5-minute tour of Momos`
- Preview: `Inbox, Alfie, Rockie and reports, in one walk-through`

> Hi {{ contact.first_name }},
>
> If you'd like to show Momos to someone on your team who missed our call, this tour covers it in five minutes.
>
> It walks through the Unified Inbox, how Alfie drafts and sends replies, how Rockie flags issues by location, and the reports your managers would see each week.
>
> [Watch the product tour] `[ASSET]`
>
> Best,
> {{owner}}

**A3 · Segment benchmark** (D17, link varies by segment)
- Subject: `How {{segment}} brands compare on reviews`
- Preview: `Ratings, reply rates and what guests expect`

> Hi {{ contact.first_name }},
>
> Guests read reviews before they choose where to eat. In BrightLocal's 2026 Local Consumer Review Survey, 97% of consumers said they read reviews for local businesses, and 89% expect the owner to respond.
>
> We pulled together how {{segment}} restaurant brands are doing on ratings and replies, so you can see where {{ company }} sits.
>
> [See the benchmark] `[ASSET: benchmark page per segment]`
>
> Best,
> {{owner}}

### W3 SQO: committee drip (2 per persona + 1 shared)

| Email | Subject | Preview | Body angle (3 short paragraphs + button) |
| --- | --- | --- | --- |
| Q-Ops-1 | `What your GMs stop doing with Momos` | `Less time in review apps, more time on the floor` | Managers check 4–5 apps per location. With one inbox and drafted replies, the daily review routine takes minutes. Button: Ops kit `[ASSET]`. |
| Q-Ops-2 | `Find the location that needs you this week` | `Rockie points to the issue and the reviews behind it` | Rockie's daily summary by location: what repeated, where, since when. Button: see a sample Rockie Daily. |
| Q-CX-1 | `Every guest answered, around the clock` | `How Alfie handles messages after hours` | Alfie answers guest messages and support requests in brand voice, and hands off to a person when needed. Button: CX kit. |
| Q-CX-2 | `Win back the guest who left a 2-star` | `Customer recovery that runs itself` | Customer recovery: unhappy guest → apology + offer → return visit tracked. Button: customer recovery page. |
| Q-Exec-1 | `What guest experience costs when nobody owns it` | `A one-page view for leadership` | Reviews move revenue: Michael Luca (Harvard Business School) found one more Yelp star brought independent restaurants 5–9% more revenue. Button: exec one-pager `[ASSET]`. |
| Q-Exec-2 | `How {{peer brand}} rolled out Momos` | `Timeline, team and the first 90 days` | Rollout path: pilot locations → full brand, who was involved, what they measured. Button: case study. |
| Q-Mkt-1 | `Your reviews are marketing` | `Replies, listings and ratings in one place` | Listings management + reply quality. BrightLocal 2026: 31% of consumers only use businesses rated 4.5+. Button: marketing kit. |
| Q-Mkt-2 | `Turn guest feedback into campaigns` | `Customer data, email and SMS from one platform` | CDP + direct marketing. Button: direct marketing page. |
| Q-IT-1* | `Security and POS: the short version` | `Integrations, data handling and access` | Security one-pager + POS integrations. Button: security one-pager `[ASSET]`. |
| Q-Fin-1* | `What Momos replaces in your stack` | `Tools, hours and cost, side by side` | Consolidation: tools it replaces, hours saved per location (customer-reported only). Button: ROI snapshot `[ASSET]`. |
| Q-Gen-1/2 | Same as Ops 1/2 with neutral wording | | |
| Q-Ref | `Hear it from a customer` | `A 3-minute video from a Momos brand` | Short note + customer reference video. Button: watch `[ASSET]`. |

*IT and Finance send once persona enrichment adds those values (see F7 and the Assign Persona workflow).

### W4 Pilot

**P1 · Your pilot starts here** (D1, sender Momos Guest AI)
- Subject: `Your Momos pilot starts here`
- Preview: `Three things to set up this week`

> Hi {{ contact.first_name }},
>
> Welcome to your Momos pilot. Over the next few weeks, your pilot locations will run reviews, guest messages and reporting through Momos.
>
> Three things make the biggest difference in week one:
>
> 1. **Connect every channel** for your pilot locations, so nothing lands outside the inbox.
> 2. **Set your reply tone** once, so Alfie answers like your brand.
> 3. **Add your location managers**, so each one sees their own guests.
>
> [Open your pilot checklist]
>
> Talk to you soon.
> Momos Guest AI Team

**P2 · Tips for your pilot locations** (D5)
- Subject: `What the best pilot locations do`
- Preview: `Small habits that show results fast`
- Body: 3 tips as a list with bold lead-ins:
  - **Reply within a day.**
  - **Read Rockie Daily each morning.**
  - **Flag one recurring issue to fix this week.**
- Button: Product Education Hub.

**P3 · Your week in the pilot** (weekly)
- Subject: `Your pilot, week {{week}}`
- Preview: `What happened at your pilot locations`
- Body: phase 1 is one paragraph plus a button to the pilot dashboard. Phase 2 has a 3-number block (reviews replied, issues resolved, guests recovered) from `pilot_week`, plus one line from the CSM.

### Live: admin track (W6)

| Email | Subject | Preview | Body (3 short paragraphs + one button) |
| --- | --- | --- | --- |
| O-A1 | `Welcome to Momos, {{ contact.first_name }}` | `Your setup checklist for the first week` | Welcome from the team + named CSM. Checklist: connect locations, set roles, set reply tone. Button: Open setup checklist. |
| O-A2 | `Bring your team into Momos` | `Invite managers and set who sees what` | Why roles matter: each GM sees their own locations, area managers see their region. Steps in 3 bullets. Button: Invite your team. |
| O-A3 | `Set Alfie's policies and offers` | `What Alfie can say, offer and escalate` | Policies decide what Alfie answers, what it offers (e.g. a recovery offer) and when it hands to a person. Button: Set up Alfie. |
| O-A4 | `Meet Rockie Canvas and Rockie Daily` | `See every location, then go deeper on one` | Canvas for the brand view, Daily for each location each morning. Button: Open Rockie. |
| O-A5 | `Your first insights report is ready` | `What your guests said in your first 20 days` | What's in the report and how to share it with leadership. Button: View report. |
| O-A6 | `30 days in: let's check in` | `A 20-minute health check with your CSM` | What the check covers: adoption by location, open issues, next 60 days. Button: Book your health check. |

### Live: user track (W7)

| Email | Subject | Preview | Body |
| --- | --- | --- | --- |
| O-U1 | `Get Momos on your phone` | `Reply to guests from the floor` | You've been added to {{ company }}'s Momos. Install the app, turn on alerts for your location. Buttons: App Store / Google Play `[ASSET]`. |
| O-U2 | `Every review and message in one place` | `Your location's inbox, explained` | What lands in the inbox, how tags and alerts work. Button: Open your inbox. |
| O-U3 | `Reply to a review in under a minute` | `Alfie drafts it, you approve it` | Open a review → check Alfie's draft → send. Button: Reply to your first review. |
| O-U4 | `Your location, every morning` | `Rockie Daily in two minutes` | What Rockie Daily shows for one location. Button: Open Rockie Daily. |
| O-U5 | `Three habits of well-run locations` | `What top managers do each week` | 3 bullets: reply daily, read Rockie on Mondays, fix one issue a week. Button: Product Education Hub. |

### Live: health, renewal, re-engagement

| Email | Subject | Preview | Body |
| --- | --- | --- | --- |
| O-H1 | `{{ company }} in {{month}}` | `Reviews, ratings and replies across your locations` | Phase 2: 4-number block from `monthly_health` + top issue + one recommended action. Phase 1: link to monthly report. |
| R1 | `Planning your next year with Momos` | `Your renewal and what we'd add` | Results so far (from health data), renewal date, invite to plan. Button: Book a planning call. |
| O-R1 | `We miss you at {{ company }}` | `What's waiting in your inbox` | Gentle: X reviews waiting (from event data) or generic. Button: Open Momos. |
| O-R2 | `Need a hand with Momos?` | `Your CSM can walk you through it` | Offer a 15-minute session. Button: Book time. |

### Nurture (W10), first quarter's editions

| Email | Subject | Preview | Body |
| --- | --- | --- | --- |
| N1 · Benchmark | `How restaurant brands did on reviews this year` | `Ratings, reply rates and what changed` | 2 sourced figures (BrightLocal 2026) + link to a Momos benchmark or blog post. Persona variants swap one paragraph. |
| N2 · Switching story | `What changed when {{peer brand}} switched` | `From scattered tools to one platform` | Same story as A1 in a shorter form. |
| N3 · Event invite | `Join us: {{event}}` | `{{date}}, {{city or online}}` | Event or webinar invite. Signing up starts W12 (intent). |

---

## 7. Testing (before anything is turned on)

1. **Test opportunity:** set up an opportunity on a Momos test account in Salesforce with 3 contact roles (personas Ops, C-Level, Unknown; one in each segment variant on the company).
2. **Stage walk:** move it SQL → SAL → SQO → Trial → Closed Won. Then put a second opportunity into Closed Lost. Check each enrolment, exit, branch, task and Slack message in the workflow run history.
3. **Time compression:** temporarily set waits to minutes on copies (`… (test)`), then delete the copies.
4. **Rendering:** render every email in Conversion's preview (desktop + mobile) and send it to marketing@ before turning it on.
5. **Limits:** confirm the communication limits and topic unsubscribes behave as planned. For example, unsubscribe from Sales lifecycle and make sure onboarding still sends.
6. **Turn on in order:** W8 + W8c → W11–W13 → W1 → W2 → W3 → W4 → W5 → W6/W7 → W10 → W14/W15.

## 8. Build order and counts

| Phase | Items | Depends on |
| --- | --- | --- |
| 1 Foundation | 3 topics, 4 fields, 4 audiences, Salesforce campaign + statuses, 3 workflow edits | Salesforce admin fields (F2, F7) |
| 2 Sales stages | W1, W2, W3, W8, W8c, W11–W13, W10 + 30 emails | Contact roles in Salesforce, assets marked `[ASSET]` |
| 3 Pilot | W4, W4b, W4c + 3 emails | `Days_To_Trial_End__c` |
| 4 Live | W5, W5b, W6, W7 + 12 emails | Onboarding owner on the opportunity |
| 5 Product data | W14, W15, activation skips, scorecard numbers | Product events (section 5) |

**Totals:** 18 workflows, about 50 workflow emails (with variants), 4 audiences, 3 topics, 4 fields, 1 Salesforce campaign.

## 9. Open decisions

1. **Stage mapping:** confirm where Value Identified, Proposal, Negotiation and Billing go (defaults in section 0).
2. **Sender:** one sender per AE (who are the AEs?), or "Thy from Momos" for now.
3. **Assets:** which `[ASSET]` items exist today: segment case studies, 60s video, product tour, switching story, benchmarks, persona kits, security / POS one-pager, reference video, app store links.
4. **Product events:** who in engineering owns section 5, and when.
5. **Slack:** which channel, and whether AEs want DMs instead.
