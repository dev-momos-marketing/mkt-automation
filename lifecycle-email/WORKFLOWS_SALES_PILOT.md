# LC27 sales and pilot workflows: detailed build spec

Covers W0 (new: demo booked), W1 SQL, W2 SAL, W3 SQO, W4 Pilot, W4b Weekly scorecard and W4c Lost after pilot. This file is the build sheet: every workflow is built **paused** in the Conversion folder `[Lifecycle 2027]` and turned on only after the tests in `BUILD_PLAN.md` section 7.

Read from Conversion on 2026-12-02.

## How a demo booking shows up in the data

| Field | Object | State | Use |
| --- | --- | --- | --- |
| `Date_Reached_Demo_Scheduled__c` (`3b744ae5…`) | Contact | Current (latest value 2026-11-26) | **W0 trigger** |
| Lead Status = `Demo Scheduled` (`fe7e3044-1383…`) | Contact | 46 contacts now | Backup trigger and W0's exit check |
| `Product Demo Date` `DemoDate__c` (`82535cf0…`) | Opportunity | Current, holds future dates (to 2026-12-31) | Reminder the day before the demo, when the demo sits on an opportunity |
| `[Workflow] Date Reached Demo Booked` / `Demo Completed` | Opportunity | **Stale**: last values Dec 2025 / Jan 2026 | Not used. Ask Salesforce admin whether to retire them. |
| Form `Book a demo_test 0224` | Form | 82 submissions, last 2026-10-08 | A demo *request*, not a booked meeting. Stays with the inbound lead routing. |

Lead Status runs `Engaged → Demo Scheduled → Sales Accepted (SQL)`. So the order is: **demo booked (W0) → demo held → SQL (W1) → SAL (W2) → SQO (W3) → Trial (W4)**.

**Every step here is set by hand.** Demos are booked in Google Calendar, which writes nothing to Salesforce. W0 starts when the SDR or AE sets Lead Status to `Demo Scheduled`, which stamps the date. W1 starts only when the AE sets an opportunity to SQL. So:
- A demo the rep never logs gets no W0 emails.
- A demo held but not moved to SQL stays in W0 until the D10 check-in task.
- There's no booking link. Rescheduling goes through a reply to the email or the Google Calendar invite.

## Shared settings

| Setting | Value |
| --- | --- |
| Sender | Contact owner (Salesforce user) as From and Reply-To, fallback `marketing@momos.com`. Pilot emails: "Momos Guest AI" from `marketing@`. |
| Topic | Sales emails: Default. Pilot emails: `Customer onboarding` (new topic, F1). |
| Send window | Mon–Thu 9:00–11:00 recipient time, except W0's confirmation email, which goes straight away. |
| Limits | Workspace limit of 2 emails per contact per day, plus the LC27 weekly cap of 3 (F5). |
| Tasks | `CREATE_SALESFORCE_TASK`, assigned to the contact owner, reminder 9:00. |
| Slack | `#lifecycle-alerts`, owner @-mentioned. |
| Campaign | `LC27 Lifecycle`, a status per stage (F4). New status for W0: `Enrolled - Demo booked`. |
| Global exits | Unsubscribed, or in audience `LC27 · Live customer`. |
| Templates | Personal note `2ccb50e1…`, Content drop `7eb04d20…`, Onboarding step `d4d75b25…`, Scorecard `01922538…`. |

---

## W0 `LC27 · Demo · Booked` (new)

**Goal:** the prospect turns up to the demo, prepared, and the AE walks in knowing their reviews.

**Trigger:** Contact meets criteria:
`Date_Reached_Demo_Scheduled__c` is in the last 3 days
OR (Lead Status = `Demo Scheduled` AND `Date_Reached_Demo_Scheduled__c` is empty), as a backup for leads the date stamp missed.

**Re-enrol:** Always, with the guard in step 1.
**Exit:** Lead Status is `Disqualified` or `Not Interested`, or any global exit.
**Hand-off:** ends once the contact reaches SQL; W1 takes over.

| # | When | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | If/else | Enrolled in W0 in the last 30 days → end (no double confirmations when a demo is rebooked) |
| 2 | D0 | Update field | `LC_Stage` = Demo booked |
| 3 | D0 | Campaign member | `LC27 Lifecycle` → `Enrolled - Demo booked` |
| 4 | D0, straight away | Send email | **D1 · Thanks for booking** (redesigned 2026-12-07). From `marketing@momos.com` as "Momos", Reply-To = contact owner. Subject `Thanks for booking a call with us`. Preview `Here's what we'll cover. Nothing to prepare.` Body: thank you, what the call covers, "Nothing to prepare. Just bring your questions." No questions, no homework. |
| 5 | D0 | Task (High, due today) | "Pre-demo prep: {{company}}". Description: "Before the demo: pull Google rating, review count and reply rate for 3 of their locations. Note one unanswered review to show live. Add to the opportunity notes." |
| 6 | D0 | Slack | "📅 Demo booked: {{first name}} {{last name}}, {{company}} ({{segment}}). Owner {{owner}}." |
| 7 | D0 | If/else | Contact role on an opportunity with `Product Demo Date` in the future? |
| 7a | Yes | Wait for condition (max 21 days) | `Product Demo Date` is tomorrow, then wait for 9:00 recipient time |
| 7b | | Send email | **D2 · See you tomorrow** (from marketing, Reply-To owner). Subject `See you tomorrow, {{first name}}`. Preview `The agenda, and how to move it if you need to`. Reminder + light content in one email: what we'll show, "Teams like Potbelly and Papa Murphy's already run on it." (no numbers, no quotes), button `See how Momos works`, "Need another time? Just reply.", logo strip. Preview `A quick look at what we'll show you.` |
| 7c | No | Wait 1 day, send email | **D2b · Before our call**: same as D2 without "tomorrow", sent 1 day after booking (9am–12pm recipient time). |
| 8 | D0 → D10 | Wait for condition (max 10 days) | Lead Status = `Sales Accepted (SQL)` OR contact role on an opportunity with Stage SQL or later → **end** (W1 picks them up) |
| 9 | D10, timed out | Task (High) | "Demo status: did {{first name}} show?" Description: "Held: set Lead Status to Sales Accepted (SQL), or create the opportunity at SQL. No-show: send a new Google Calendar invite or reply to their email. Not a fit: set Disqualified." |
| 10 | D12 | If/else | **Likely no-show?** Lead Status still `Demo Scheduled` AND no open opp (SQL/SAL/SQO/Trial) AND no future demo date (not rebooked). Any sign it happened or was rebooked → skip D3. |
| 10a | Yes | Send email | **D3 · Sorry we missed you** (from marketing, Reply-To owner). Subject `Want to find another time?`. Preview `Send me two times that work this week`. Two lines, no blame: "Reply with two times that suit you and I'll send a new invite." |
| 10b | No | End | |
| 11 | D21 | If/else | Still `Demo Scheduled`, and **no** opportunity on the contact or the account → `LC_Stall_Reason` = "No-show, not rebooked", Slack "🟠 Demo no-show: …", Start W8 Nurture. Still `Demo Scheduled` **with** an opportunity → Slack "⚠️ {{company}} has an opportunity but the lead is still Demo Scheduled. Set the stage.", no nurture (it was probably held and not logged). Otherwise end. |

**Measure:** demo show rate (Sales Accepted within 10 days ÷ enrolled), D1 open rate, rebook rate after D3.

---

## W1 `LC27 · SQL · Sequence`

**Goal:** turn the demo into an accepted opportunity (SAL) within 21 days.

**Trigger:** Contact meets criteria. Contact → opportunity contact role → Opportunity where Stage (`22cd35c3…`) = SQL AND Date Reached SQL (`5e512100…`) is in the last 3 days. SQL is set by hand by the AE, so W1 starts on the day the AE sets it, not on the demo date.
Backup when there's no contact role: Contact `Date_Reached_Sales_Accepted_SQL__c` (`aeab9d8e…`) is in the last 3 days.

**Re-enrol:** Always.
**Exit:** no contact role on an opportunity at Stage SQL (the deal moved on, so W2 or a later workflow takes over), or any global exit.

| # | Day | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | Update field, campaign member | `LC_Stage` = SQL. Status `Enrolled - SQL`. |
| 2 | D0 | If/else | **Came through W0** (enrolled in W0 in the last 30 days) vs **Direct** (the AE created the opportunity without a booked demo, e.g. an event or outbound) |
| 3a | D0 · W0 path | Task (High, due today) | "Post-demo recap to {{first name}} within 24h". Description: "From your inbox: their 3 problems in their words, what you showed, the next step with a date. Attach the review teardown from your prep." |
| 3b | D1 · Direct path | Task (High) | "Personal intro + call". Description: "Why you, why now, one question. Then call. Script: momos.com/sales/sql-d1." |
| 4 | D1 | Join | |
| 5 | D2 | If/else on company Merchant Segment (`bf7037a3…`) | SMB · Mid-Market · Enterprise + Mega Enterprise · All others (incl. "To be Classified") |
| 6 | D2, send window | Send email (Content drop template) | **S1 · Case study by segment**, 4 variants. Subject `How {{peer brand}} runs guest experience`. Preview `What changed across their locations, in their words`. Variants: SMB `[ASSET]`; Mid-Market Papa Murphy's; Enterprise/Mega Potbelly or Caribou `[ASSET]`; Others: case study hub. |
| 7 | D2 | Join | |
| 8 | D4 | Task | "LinkedIn connect + review teardown" (Direct path only; the W0 path already did the teardown) |
| 9 | D7, send window | Send email (Content drop) | **S2 · Alfie + Rockie in 60 seconds**. Subject `Two agents, 60 seconds`. |
| 10 | D10 | Task | "Follow-up call: confirm next step and who else should be involved" |
| 11 | D12, send window | Send email (Personal note) | **S3 · Peer brand proof**. Subject `Who else is running Momos`. |
| 12 | D14 | Task | "Close-the-loop email". Description: "Short and honest: we'll stop following up, here's the one link to come back to." |
| 13 | D21 | Wait | Anyone still here hasn't left SQL (the exit removes anyone who did) |
| 14 | D21 | Update field, Slack, Start workflow | `LC_Stall_Reason` = "No next step by D21". Slack "🟠 SQL stalled 21 days: … Moved to nurture." Start W8. |

**Emails:** 3 (S1 ×4 variants, S2, S3). **Tasks:** 4–5.
**Measure:** SQL → SAL rate within 21 days, and days from SQL to SAL.

---

## W2 `LC27 · SAL · Sequence`

**Goal:** get the buying committee mapped and the deal to SQO within 30 days.

**Trigger:** opportunity Stage = SAL AND Date Reached SAL (`114cee58…`) is in the last 3 days.
**Re-enrol:** Always.
**Exit:** no contact role on an opportunity at Stage SAL, or any global exit.

| # | Day | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | Update field, campaign member | `LC_Stage` = SAL. Status `Enrolled - SAL`. |
| 2 | D0 | Task (High) | "Meeting recap + ROI snapshot to {{first name}}". Description: "Recap in their words: problems named, locations, current tools. Attach ROI snapshot (template in Drive `[ASSET]`)." |
| 3 | D3, send window | Send email (Content drop) | **A1 · Switching story**. Subject `Why brands moved off their survey tool`. |
| 4 | D5 | Task | "Map champion + buying committee". Description: "Add every person as a contact role with a role: Ops, CX, IT, Finance, exec. They get the SQO persona emails." |
| 5 | D8 | If/else | Opportunity has fewer than 2 contact roles → Slack "ℹ️ {{company}} has one contact on the deal. Add the committee before SQO." |
| 6 | D10, send window | Send email (Content drop) | **A2 · Product tour**. Subject `A 5-minute tour of Momos`. |
| 7 | D12 | Task | "Conference dinner invite (if an event is within 60 days in their region)" |
| 8 | D17 | If/else on segment, send email | **A3 · Segment benchmark**. Subject `How {{segment}} brands compare on reviews`. Same 4 branches as W1. |
| 9 | D30 | Update field, Slack, Start workflow | Stall reason "No next step in 30 days". Start W8. |

**Measure:** SAL → SQO rate, and contact roles per opportunity at SQO.

---

## W3 `LC27 · SQO · Committee drip`

**Goal:** every person on the committee gets the case for their role, and the deal moves to Trial.

**Trigger:** opportunity Stage = SQO or Value Identified AND Date Reached SQO (`60ba09d2…`) is in the last 3 days.
**Re-enrol:** Always.
**Exit:** opportunity moves to Trial or Closed Won, or any global exit. Closed Lost doesn't exit here; step 9 catches it.

| # | Day | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | Update field, campaign member | `LC_Stage` = SQO. Status `Enrolled - SQO`. |
| 2 | D1 | Task | "Send persona kits to the committee: Ops, CX, IT, Finance" |
| 3 | D2 | If/else on contact persona (`476a8d9d…`) | Operations · Customer Service · C-Level · Marketing · IT* · Finance* · All others (*once enrichment adds these values) |
| 4 | D2 / D9 | Send email in each branch, send window | 2 per persona: Q-Ops-1/2, Q-CX-1/2, Q-Exec-1/2, Q-Mkt-1/2, Q-IT-1, Q-Fin-1, Q-Gen-1/2. Subjects are in `BUILD_PLAN.md` section 6. |
| 5 | D3 | Task | "Security + POS one-pager to the IT contact" |
| 6 | D7 | Task | "Share Momos Demo sandbox access with the champion" |
| 7 | D16, send window | Send email (everyone) | **Q-Ref · Customer reference video**. Subject `Hear it from a customer`. |
| 8 | D16 → D45 | Wait for condition (max 45 days from entry) | Stage = Closed Lost |
| 9 | | If/else | **Closed Lost:** stall reason "Closed Lost", Start W8. **Timed out at D45:** stall reason "No stage move in 45 days", Slack, Start W8. |

**Measure:** SQO → Trial rate, and opens by persona.

---

## W4 `LC27 · Pilot · Program`

**Goal:** the pilot proves 3 agreed success criteria and is read out before it ends.

**Trigger:** opportunity Stage = Trial AND Date Reached Trial (`f9b92d17…`) is in the last 3 days.
**Re-enrol:** Always.
**Exit:** Closed Won (W5 takes over), or any global exit.
**Needs:** `Days_To_Trial_End__c` formula field on Opportunity (F7) = Trial End (`0bb6c6c3…`) − TODAY().

| # | When | Node | Detail |
| --- | --- | --- | --- |
| 1 | D0 | Update field, campaign member | `LC_Stage` = Pilot. Status `Enrolled - Pilot`. |
| 2 | D0 | Task (High) | "Pilot kickoff: write down 3 success criteria with {{company}} and put them in the opportunity's Decision Criteria" |
| 3 | D1, send window | Send email (Onboarding step template, topic Customer onboarding) | **P1 · Your pilot starts here**. Subject `Your Momos pilot starts here`. |
| 4 | D5, send window | Send email (Onboarding step) | **P2 · Tips for your pilot locations**. Subject `What the best pilot locations do`. |
| 5 | D7 | Start workflow | W4b Weekly scorecard |
| 6 | Mid-pilot | Wait for condition: `Days_To_Trial_End__c` ≤ 15 | Task: "Mid-pilot win: send one result from their own locations" |
| 7 | 14 days before end | Wait for condition: ≤ 14 | Task (High): "Book the results readout before {{Trial End}}". Slack "⏳ {{company}} pilot ends in 14 days." |
| 8 | Pilot end | Wait for condition: ≤ 0 | Task (High): "Pilot ended: send the results summary and the proposal" |
| 9 | End + 30 | Wait for condition: ≤ −30 | Still Trial, Proposal, Negotiation or Billing → stall reason "No decision 30 days after pilot end", Slack, Start W8 |

### W4b `LC27 · Pilot · Weekly scorecard`
- **Trigger:** started by W4. **Exit:** Stage is no longer Trial.
- **Loop, up to 6 times:** wait until Monday 9:00 recipient time → send **P3 · Your week in the pilot** (Scorecard template, subject `Your pilot, week {{week}}`) → wait 7 days.
- **Before product data is connected:** the email links to the pilot dashboard, and the numbers are left out.
- **After:** it shows reviews replied, issues resolved and guests won back from the `pilot_week` event (section 5).

### W4c `LC27 · Pilot · Lost after pilot`
- **Trigger:** opportunity Stage = Closed Lost AND Closed Lost Date (`f317117e…`) is in the last 3 days AND Date Reached Trial is set.
- **Steps:**
  1. `LC_Stall_Reason` = "Lost after pilot".
  2. Campaign status `Lost`.
  3. Slack "🔴 Lost after pilot: {{company}}. Reason: {{Closed Lost reason}}".
  4. Start W8 (nurture, with a 90-day pause before the first nurture email).

**Measure:** Trial → Closed Won rate, readouts booked before trial end, P3 opens.

---

## Decided
- **Calendar:** Google Calendar only, no booking link. Reschedule and rebook go through a reply or the calendar invite (D2, D3).
- **SQL:** set by hand by the AE (to be confirmed with sales ops). W1's Direct path covers SQLs set without a logged demo.

- **W0 emails:** sent from marketing (`marketing@momos.com`, "Momos") with Reply-To set to the contact owner.
- **Demo Scheduled:** reps set it for every demo (to be confirmed). If W0 enrolments look low against demos held, add a daily Slack list of opportunities with a `Product Demo Date` and no Demo Scheduled lead.

## Still to decide before building
1. **The two stale demo fields** on Opportunity: retire them, or fix the Salesforce flow that stamps them?

---

## Build log: W0 (built 2026-12-02, PAUSED, emails are unpublished drafts)

Everything lives in the Conversion folder **[Lifecycle 2027]** (`3a1e96a1-027a-483d-b50e-e827eaa7b247`).

| Item | ID | Notes |
|---|---|---|
| Workflow `[LC27] W0 · Demo booked` | `f344f967-8d8e-46b2-a103-d349ebb64efb` | Status PAUSED, never activated |
| D1 `Thanks for booking a call with us` | `1f709071-a066-4ba4-93cd-6d4eec9398b1` | Draft |
| D2 `See you tomorrow, {first name}` | `767478a6-e1d9-499d-91e5-5eb66f09877a` | Draft |
| D2b `Before our call, {first name}` (no demo date) | `fac19a13-2b72-4660-bd71-060cbe84fa5f` | Draft |
| D3 `Want to find another time?` | `cdb53350-cb27-42f2-a9f9-16c10d2350a3` | Draft |
| Contact field `lc_stage` | `2dd0e91a-8b5a-45d1-ab10-e7f1ebe6474b` | STRING |
| Contact field `lc_stall_reason` | `3af78b0c-4011-49be-ab3f-6554203c0cd5` | STRING |
| Contact field `lc_demo_reminder_date` | `30fcf8b4-f994-4d6c-8952-763f55a25ad8` | DATE, helper for D2 timing |

All three emails: From `marketing@momos.com` as "Momos", Reply-To = contact owner (falls back to marketing@), Default topic, Personal-note banner design.

### What was built vs the spec above

- **Trigger:** as specced. Re-enrol Always. Loop guard: the "status only, no date" path also needs `lc_stage` not already `Demo booked` / `Stalled` (Conversion can't reference the workflow's own ID at creation).
- **Exit:** Lead Status = Sales Accepted (SQL), Disqualified or Nurture / Recycle, or unsubscribed. There is no "Not Interested" lead status in the data. SQL is an exit, which replaces spec step 8 (wait for SQL then end). No "live customer" exit yet.
- **Steps 2, 4, 5, 6:** as specced. Step 3 (campaign status) is skipped until the `LC27 Lifecycle` campaign exists.
- **Step 7 (D2):** Conversion can't put two date checks on one opportunity field, so a Liquid step writes the earliest future `DemoDate__c` minus 1 day into `lc_demo_reminder_date`. The workflow then waits for that date (max ~14 days after the contact's demo-scheduled date), checks the demo is still ahead, and sends D2 between 9am and 12pm recipient time. The Liquid only runs live, so test it on one contact before go-live.
- **Step 9 timing:** no demo date → task on day 10. Demo date known → task 2 days after the D2 step.
- **Step 10:** D3 two days after the task, only if still Demo Scheduled, no open opp and no future demo date. Replies can't be checked (Conversion has no reply event), so the rep task stays the main check.
- **Step 11:** nine days later. Still Demo Scheduled with an open opp (SQL/SAL/SQO/Trial) → Slack ⚠️. Still Demo Scheduled without one → `lc_stall_reason` = "No-show, not rebooked", `lc_stage` = Stalled, Slack 🟠. **Start W8 is not wired** (W8 isn't built yet).
- **Slack:** posts to the channel used by `[Lifecycle] Slack automation (SDR leads - hot leads)` (`C041HCUBV3K`). Swap it if W0 should post elsewhere.
- **Redesign 2026-12-07:** D1 is now a thank-you (no questions). D2 carries the reminder plus a light brand mention and a product button. New D2b for contacts with no demo date (day 1, then wait 9 days to the task). D3 only on a likely no-show.

### Before go-live

1. Review and publish D1, D2, D2b and D3 in Conversion (a person publishes).
2. Test the reminder-date Liquid on one contact with a future `DemoDate__c`.
3. Confirm the Slack channel and that reps set Lead Status = Demo Scheduled.
4. Activate the workflow.

Rebuild sources: `build/gen_w0_emails.py` (email JSON) and `build/build_w0_workflow.py` (workflow graph).

## Build log: W1 (built 2026-12-02, PAUSED, emails are unpublished drafts)

Same folder: **[Lifecycle 2027]** (`3a1e96a1-027a-483d-b50e-e827eaa7b247`).

| Item | ID | Notes |
|---|---|---|
| Workflow `[LC27] W1 · SQL` | `9032b0ca-f90b-4cd7-ac4f-8b1fe0732c4e` | Status PAUSED, never activated. 43 nodes |
| S1 SMB `How Condado Tacos runs guest experience` | `d49e89d0-8cff-4a07-a8a0-b2540e55f324` | Draft |
| S1 Mid-Market `How Just Salad runs guest experience` | `8f188266-26c0-4912-a3d2-d7bdc6065614` | Draft |
| S1 Enterprise + Mega `How Papa Murphy's runs guest experience` | `e77aebf8-8274-4947-ba74-aedbbf9377a1` | Draft |
| S1 To be Classified `How restaurant brands run guest experience` | `96d60c77-9a3b-4e9b-9750-c80cd8f402d3` | Draft, 3-brand roundup |
| S2 `Two agents, 60 seconds` | `c9af78d3-a70d-439f-ad3c-c3c338d20db5` | Draft |
| S3 `Who else is running Momos` | `da71d4cf-3173-4740-862b-200afb27c054` | Draft |

All six emails: From = contact owner (falls back to `marketing@momos.com`), Reply-To = contact owner (same fallback), Default topic. The sign-off is the sender's name, `{{ sender.Name | default: 'The Momos team' }}`.

Every number comes from a case study listed in `blog-migration/tools/momos.json`: Papa Murphy's, Just Salad, Lee's Famous Recipe Chicken, Caribou Coffee, Condado Tacos and Potbelly. The S2 agent copy and the one-week setup come from the same file.

### What was built vs the spec above

- **Trigger:** OR of (opportunity Stage = SQL AND opportunity Date Reached SQL in the last 3 days) and (contact `Date_Reached_Sales_Accepted_SQL__c` in the last 3 days). Re-enrol Always.
- **Exit:** any opportunity on the company at SAL, SQO, Trial, Value Identified, Proposal, Negotiation, Billing or Closed Won. Also exits on Lead Status Disqualified or Nurture / Recycle, or on unsubscribe. Closed Lost is left out because old Closed Lost opps would exit live deals.
- **D0:** `lc_stage` = SQL and the stall reason is cleared. Campaign status is skipped until the `LC27 Lifecycle` campaign exists.
- **W0 vs Direct:** decided by "enrolled in W0 in the last 30 days".
  - W0 path: recap task (High, due in 8h), then a 2-day wait.
  - Direct path: 1-day wait, intro + call task (High), then a 1-day wait.
- **D2 segment mapping differs from the spec.** The spec put Papa Murphy's on Mid-Market, but Papa Murphy's has 1,000+ locations. The build uses:
  - SMB: Condado Tacos.
  - Mid-Market: Just Salad.
  - Enterprise and Mega Enterprise: Papa Murphy's.
  - Everyone else: a roundup that links to the case-study hub. This covers "To be Classified", which is 8,678 contacts.
- **Condado Tacos has no published numbers.** The SMB email talks about complaint tagging and channels instead of stats.
- **D4:** the LinkedIn + teardown task goes to the Direct path only, as specced.
- **D7 S2:** there's no 60-second video yet, so the button links to momos.com/alfie.
- **D10, D12, D14:** as specced.
- **D21:** `lc_stall_reason` = "No next step by D21", `lc_stage` = Stalled, Slack 🟠 in `C041HCUBV3K`. **Start W8 is not wired** (W8 isn't built).
- **Send window:** Mon–Thu 9–11am recipient time before S1, S2 and S3. Because of the window, real send days can slip a day or two later than D2/D7/D12.

### Before go-live

1. Review and publish the six emails in Conversion (a person publishes).
2. Check that `momos.com/sales/sql-d1` (the call script in the D1 Direct task) exists, or change the task text.
3. Confirm the Slack channel and the exit stage list.
4. Activate the workflow.

Rebuild sources: `build/gen_w1_emails.py` (email JSON) and `build/build_w1_workflow.py` (workflow graph).

## Build log: W2 (built 2026-12-02, PAUSED, emails are unpublished drafts)

Same folder: **[Lifecycle 2027]** (`3a1e96a1-027a-483d-b50e-e827eaa7b247`).

| Item | ID | Notes |
|---|---|---|
| Workflow `[LC27] W2 · SAL` | `b8a527f1-9f84-4cb5-aad0-dc19ddbfbdea` | Status PAUSED, never activated. 32 nodes |
| A1 `Survey feedback and reviews, in one place` | `6d2b9c59-6e30-45af-a3a6-c7b36f48571c` | Draft |
| A2 `A quick tour of Momos` | `6510a7f3-1bab-41d0-854e-913ef9aedbd6` | Draft |
| A3 SMB `How Caribou Coffee handles reviews across 57 locations` | `c7d1b055-6af8-4301-86c4-94c1aeed2198` | Draft |
| A3 Mid-Market `How Lee's Famous Recipe Chicken handles reviews` | `8e2a4419-9f57-4350-ad86-fc8ebb4cf10f` | Draft |
| A3 Enterprise + Mega `How Potbelly runs guest experience across 472 locations` | `b315f706-d5ec-4306-a073-4353afcae111` | Draft, no stats |
| A3 To be Classified `Three more restaurant brands on Momos` | `f01d9f31-b122-4ac3-94d1-85be7500e764` | Draft, 3-brand roundup |

Sender, Reply-To, topic and sign-off are the same as W1. Every number comes from the case studies in `blog-migration/tools/momos.json` (Papa Murphy's, Lee's, Caribou Coffee, Potbelly). The A2 product copy comes from the same file.

### What was built vs the spec above

- **Trigger:** opportunity Stage = SAL AND opportunity Date Reached SAL (`Date_Reached_SAL__c`) in the last 3 days. Re-enrol Always.
- **Exit:** any opportunity on the company at SQO, Trial, Value Identified, Proposal, Negotiation, Billing or Closed Won. Also exits on Lead Status Disqualified or Nurture / Recycle, or on unsubscribe. The spec's "no contact role on an opp at SAL" exit isn't possible: Conversion can't filter on opportunity contact roles.
- **D0:** `lc_stage` = SAL, stall reason cleared, recap + ROI task (High, due in 8h). The task says "template in Drive" because the `[ASSET]` link doesn't exist yet. Campaign status is skipped, as in W1.
- **D3 A1 is reframed.** The sources have no switching story, so A1 covers surveys, reviews and recovery in one place: Papa Murphy's (571,946 survey submissions in year one, CSAT up to 93.7%, incident rate down 45%) and Lee's (86% survey response rate, 85% of reviews answered automatically).
- **D5:** map-committee task, as specced.
- **D8: a task instead of the Slack check.** Conversion has no contact-role count, so the owner gets a task to confirm 2+ contact roles.
- **D10 A2:** subject `A quick tour of Momos`. There's no 5-minute video, so the subject drops "5-minute". It covers the Unified Inbox, Alfie, Rockie, surveys and recovery, and the button goes to the product education hub.
- **D12:** dinner-invite task. The owner checks the 60-day / region condition, since there's no events field.
- **D17 A3 is a second peer story per segment.** There's no sourced segment benchmark, so A3 doesn't use `How {{segment}} brands compare on reviews`. Each segment gets a peer story it hasn't seen in W1:
  - SMB: Caribou Coffee.
  - Mid-Market: Lee's.
  - Enterprise and Mega: Potbelly.
  - Everyone else: a roundup.
- **D30:** `lc_stall_reason` = "No next step in 30 days", `lc_stage` = Stalled, Slack 🟠. **Start W8 is not wired.**
- **Send window:** Mon–Thu 9–11am recipient time before A1, A2 and A3.

### Before go-live

1. Review and publish the six emails (a person publishes).
2. Add the ROI snapshot template to Drive and put its link in the D0 task.
3. Confirm the exit stage list (is SAL → SQO the only forward move?).
4. Activate the workflow.

Rebuild sources: `build/gen_w2_emails.py` (email JSON) and `build/build_w2_workflow.py` (workflow graph, reuses W1's helpers).

## Update 2026-12-02: real customer photos in the case-study emails

Photos come from the momos.com case-study pages. They're re-hosted on Conversion assets, and each one links to its case study (`utm_campaign=...-photo`). Only drafts changed; a person publishes.

| Email | Photo |
|---|---|
| W1 S1 SMB | Condado Tacos |
| W1 S1 Mid-Market | Just Salad |
| W1 S1 Enterprise and Mega | Papa Murphy's |
| W1 S1 Roundup | Row of Papa Murphy's, Just Salad and Lee's |
| W2 A1 | Row of Papa Murphy's and Lee's |
| W2 A3 SMB | Caribou Coffee |
| W2 A3 Mid-Market | Lee's Famous Recipe Chicken |
| W2 A3 Enterprise and Mega | Potbelly |
| W2 A3 Roundup | Row of Caribou Coffee, Lee's and Potbelly |

- **Image ids:** `PHOTO` (full width) and `PHOTO_SQ` (pre-cropped 4:3 for rows) in `build/gen_v2.py`. Photos in rows are pre-cropped because the editor ignores `aspectRatio`.
- **Photos taken from the case-study hub card:** Potbelly and Condado. Their own pages have no unique photo.
- **No photo needed:** S2, S3 and A2 aren't customer-story emails, so they're unchanged.

## Build log: W3 (built 2026-12-02, PAUSED, emails are unpublished drafts)

Same folder: **[Lifecycle 2027]** (`3a1e96a1-027a-483d-b50e-e827eaa7b247`).

| Item | ID | Notes |
|---|---|---|
| Workflow `[LC27] W3 · SQO` | `10b0dd7e-e4ce-4369-be00-b2388d1236fd` | Status PAUSED, never activated. 48 nodes |
| D2 Q-Ops-1 `What your managers stop doing with Momos` | `acdb35d5-273a-45db-bc7b-fbc8cc51d966` | Draft |
| D9 Q-Ops-2 | `79a3b789-953e-4969-ac8a-78a56d157a34` | Draft |
| D2 Q-CX-1 `Every guest answered in minutes` | `c0522323-8635-4104-ac43-2f274b6e8dd8` | Draft |
| D9 Q-CX-2 | `4d57c23b-2f75-4cd6-a702-f24c6e46dc14` | Draft |
| D2 Q-Exec-1 | `c1b7e561-c97b-43c8-bb9f-67b7f3119b40` | Draft. Cites Luca, HBS working paper 12-016 (2011): one Yelp star = 5–9% revenue |
| D9 Q-Exec-2 `Papa Murphy's first year on Momos` | `b6ba4d93-1079-4eca-9001-650ec3869f74` | Draft. Setup steps are generic Momos setup, not Papa Murphy's own |
| D2 Q-Mkt-1 | `8a1434c2-7b0b-433d-8cfd-fc61130b2646` | Draft |
| D9 Q-Mkt-2 `Turn guest feedback into campaigns` | `5a6ef34c-ec39-42f4-b5e2-7997f41f217f` | Draft |
| D2 Q-Gen-1 `Every guest conversation in one inbox` | `fcf3c27b-27b6-491a-ab11-9a3c18fac67e` | Draft |
| D9 Q-Gen-2 `See which location needs attention` | `d5eacbfd-f650-44f9-9962-bd7acf3695c2` | Draft |
| D16 Q-Ref `Hear it from a customer` | `2b0cc478-02f8-48c7-9b02-e538cee2b7f2` | Draft, 3 customer quotes |

Sender, Reply-To, topic and sign-off are the same as W1. Case-study numbers and quotes come from `blog-migration/tools/momos.json` and the momos.com case-study pages (Just Salad, Condado Tacos, Caribou Coffee / FoodVest, Papa Murphy's, Lee's).

### What was built vs the spec above

- **Trigger:** an opportunity at SQO or Value Identified whose Date Reached SQO (`60ba09d2…`) is in the last 3 days. Both conditions sit on the same opportunity. Re-enrol Always.
- **Exit:** any opportunity on the company at Trial, Proposal, Negotiation, Billing or Closed Won, or unsubscribe. Closed Lost doesn't exit; the end of the workflow catches it.
- **D0:** `lc_stage` = SQO, stall reason cleared. Campaign status is skipped, as in W1.
- **D1, D3, D7 tasks:** persona kits, the Security + POS one-pager to IT, and sandbox access for the champion.
- **D2 / D9 persona split** on contact `persona`, with five tracks: Operations, Customer Service, C-Level, Marketing, and everyone else (Gen).
  - **Q-IT-1 and Q-Fin-1 aren't built:** the persona field has no IT or Finance value. The IT one-pager stays a task.
  - **No persona kits or ops/exec assets exist yet,** so buttons go to case studies and product pages.
  - **Q-CX-1 subject** is `Every guest answered in minutes`; "around the clock" had no source.
- **D16 Q-Ref is a quotes email.** There's no customer reference video, so it shows three customer quotes (Condado Tacos, Just Salad, Caribou Coffee) and offers a reference call.
- **D16 → D45 wait for condition:** the opportunity is Closed Lost with a Closed Lost Date in the last 46 days, OR it is still at SQO / Value Identified and Date Reached SQO is more than 45 days ago. There's no timeout setting, so the second clause stands in for the 45-day timeout.
- **If/else on the outcome:**
  - **Closed Lost:** `lc_stall_reason` = "Closed Lost".
  - **Otherwise:** "No stage move in 45 days", `lc_stage` = Stalled, Slack 🟠.
  - **Start W8 is not wired** on either branch; W8 isn't built.
- **Send window:** Mon–Thu 9–11am recipient time before D2, D9 and D16.
- **Footer:** the "Product education" link (product-education-hub, which returns 404) is now "Product" → `/product/unified-inbox`, for W3 emails onward. W0–W2 drafts still carry the old link.
- **Validation:** the editor flags the 11 send nodes as "subject/sender not set" until each email is published. That is expected for drafts.

### Before go-live

1. Review and publish the 11 emails (a person publishes).
2. Make sure committee members are contact roles on the opportunity with a persona set, or they get the Gen track.
3. Activate the workflow.

Rebuild sources: `build/gen_w3_emails.py` (email JSON) and `build/build_w3_workflow.py` (workflow graph, reuses W1's helpers).

## Update 2026-12-07: one banner per workflow (Momos Marketing Design System)

The two shared banners are replaced by one banner per workflow. Built with `email-images/build_lc27_banners.py` from design-system assets; renders are in `email-images/b_*.png`.

| Workflow | Headline | Art | Asset id |
|---|---|---|---|
| W0 | Let's make your demo **count** | Alfie taking a call, chat and info snippets | `7f07c6b7-41a5-43bc-b511-9aeeaa1cf879` |
| W1 | One platform for every **location** | Alfie, Rockie and Rosie | `7c3c751c-4dbe-4f25-9bc3-fec2d621d61f` |
| W2 | Every review in **one place** | Alfie holding a star on a coral halo, rating and donut snippets | `a07eecaa-0c7c-486b-befb-620c02404c80` |
| W3 | The case for your whole **team** | Rockie with a tablet, bar-chart snippet | `2e214c3e-fceb-44ae-95f8-1a879fb3fc36` |

- **Guideline fixes:**
  - Headline only, at 56/64 with letter-spacing 0. The subline is gone because it shrank to about 12px in a 600px email.
  - The dots fade in toward the panel, so there are no dots under the copy.
  - Three stars per banner, at clearly different sizes.
  - Mascots are cut above the feet, and no faces are cropped.
- **Same pass, W0–W2:**
  - The footer link that returned 404 (product-education-hub) now goes to `/product/unified-inbox`.
  - W2 A2's button and banner link go to the same page.
  - W0 D1's "2-minute video" line and button now point to the product page, since there's no video.
- **Swapped in (drafts):** all 26 emails across W0–W3 now carry their workflow's banner and the footer "Product" link to `/product/unified-inbox`. Checked as rendered images in Conversion.

## Update 2026-12-07: no customer story twice (story plan)

Goal: a contact who goes SQL → SAL → SQO never sees the same customer story (brand photo, outcome number or quote) twice. `build/story_check.py` walks every path (company size × persona, plus a size change before SQO) and prints PASS.

| Size (company Segment) | SQL (W1) | SAL (W2) | SQO (W3 reference) |
|---|---|---|---|
| SMB | Condado Tacos | Caribou Coffee | Lee's Famous Recipe |
| Mid-Market | Just Salad | Lee's Famous Recipe | Caribou Coffee |
| Enterprise / Mega | Papa Murphy's | Potbelly | Just Salad |
| Unknown | roundup: Papa Murphy's, Just Salad, Condado | roundup: Caribou, Lee's, Potbelly | customer quotes only |

What changed in Conversion (all drafts, all workflows still PAUSED):
- W1 S1 (unknown size) roundup: Condado replaces Lee's; photo row is Papa Murphy's + Just Salad. W1 S3 lists brands with no outcome numbers.
- W2 A1: no brand story. Now "Surveys, reviews and recovery in one place" (subject and preview changed too).
- W3 role emails (Ops, CX, Exec, Marketing, General × 2): no customer stories. CX-2 subject "Win back the guest who had a bad visit"; Exec-2 subject "What rolling out Momos takes" (previews changed too). Exec-1 keeps the Luca/HBS study with its source line.
- W3 day-16 reference email is now split by size, with 3 new emails:
  - SMB, Lee's story `e3fdbf18-3038-45ab-918c-70add5616377`
  - Mid-Market, Caribou story `f0c17b2f-efa0-4a42-a46c-db5b9aeb1c9e`
  - Enterprise + Mega, Just Salad story `a2f5fa7a-f7c2-45ec-8cb4-626579b3baa0`
  - Unknown size, customer quotes only `2b0cc478-02f8-48c7-9b02-e538cee2b7f2` (unchanged)
- Fallback: if the company's size changed and the contact already got that brand's email earlier (checked by email-sent events), W3 sends the quotes-only email instead.
- W3 graph pushed with `update_workflow` (72 nodes, 85 edges), built by `build/build_w3_workflow.py`.

Still to do before go-live: publish the changed emails in Conversion (a person does this), then the phase 2 to 4 items (3-day gap, 90-day no-repeat guard, own Slack channel, exclusion on live flows, test contact).

## Update 2026-12-07: fewer emails, one job per stage

SQL → SQO went from 9 emails to 6, and from 3 customer stories to 2. All workflows still PAUSED, all emails drafts.

| Stage | Job | Emails now |
|---|---|---|
| SQL (W1) | Proof | S1 customer story by size |
| SAL (W2) | How it works | A1 surveys, reviews and recovery · A2 tour, trimmed to the two agents + the "live in about a week" line from S2 (inbox and surveys parts removed, A1 covers them) |
| SQO (W3) | Buying team | 2 role emails · day-16 customer story |

- **Cut from the flows** (emails kept as drafts, not deleted): W1 S2 `Two agents, 60 seconds` (repeated the A2 tour), W1 S3 `Who else is running Momos` (repeated the W0 logo strip), W2 A3 by size (third customer story).
- Rep tasks and timings unchanged. W1 now 39 nodes, W2 21 nodes.
- `story_check.py` still PASS.

## Update 2026-12-07: Phase 2 (spacing + no-repeat)

- **3-day gap:** before every send window in W1, W2 and W3 there is a `Wait: no LC27 email in last 3 days` step. It holds the contact until no LC27 email (any of the 24 in W0–W3) was sent in the last 3 days. W0 is exempt because its emails are tied to the demo date.
- **90-day no-repeat:** right after the trigger, each workflow checks `Got Wn email in last 90 days?`. If the contact got one of that workflow's own emails in the last 90 days, they exit. The check uses email sends, so the run that is starting never counts itself.
- **Rebuild order:** build scripts (`build_w*_workflow.py`) first, then `python3 build/phase2.py <plan dir>`. It reads `w0..w3_graph.json` and writes `w0..w3_p2.json`, which get pushed.
- Nodes after Phase 2: W0 44, W1 43, W2 26, W3 78. All four are still paused, all emails are drafts.
- Slack alerts still go to `C041HCUBV3K`; waiting on the name of the new channel.
