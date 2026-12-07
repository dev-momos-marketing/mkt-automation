"""W3 (SQO) emails: two per persona (Ops, CX, Exec, Marketing, General) and Q-Ref.
Numbers and quotes come from the case studies in blog-migration/tools/momos.json and their
momos.com pages. The one outside number is Michael Luca's Yelp study (Harvard Business School, 2011).
Usage: python3 gen_w3_emails.py <out_dir>"""
import json, os, sys
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gen_v2.py")).read().split("out = {}")[0])
H_PERSONAL = IMG("0c245b79-6447-412c-9c86-8868ee79cba9")
HERO, HERO_ALT = IMG("2e214c3e-fceb-44ae-95f8-1a879fb3fc36"), "The case for your whole team"  # W3 banner, email-images/build_lc27_banners.py
M = "https://www.momos.com"
CS = M + "/case-studies"
PM = CS + "/papa-murphys-turns-guest-feedback-into-2m-in-recovered-revenue"
JS = CS + "/just-salad-consolidated-1000-monthly-customer-interactions-with-momos"
LEE = CS + "/how-lees-famous-recipe-chicken-boosted-review-response-rates-by-24-driving-faster-recovery-and-smarter-guest-feedback"
CAR = CS + "/caribou-coffee-achieves-61-more-google-reviews-and-boosts-revenue-across-57-locations"
CON = CS + "/condado-tacos"
def lq(v): return {"type": "liquid", "value": v, "version": 1}
SENDER = "{{ sender.Name | default: 'The Momos team' }}"
def sign(e, line="Best,"):
    e.text(doc(para(t(line)), para(lq(SENDER)), para(t("Momos", 0, f"color: {MUTED};"))), pad=P(16, 32, 32, 32))
def b(x): return t(x, 1, f"color: {INK};")
def close(e, *kids): e.text(doc(para(*kids)), pad=P(0, 32, 0, 32))
def src(e, text): e.text(doc(para(t(text, 2))), pad=P(8, 32, 0, 32), fontSize="12px", color=MUTED)
Q_JS = ("Our experience using Momos has been what I call a 'breath of fresh air'. It has brought a lot of positive results to our company and has also provided a ton of data and analytics that are extremely beneficial to Just Salad.",
        "Arielle, Director of Guest Relations, Just Salad")
Q_CON = ("We needed more than a tool — we needed a system that could grow with us. Momos gave us the visibility to actually understand what was happening across every location, and the automation to act on it without adding headcount.",
         "Evan Pardue, Director of Brand & Customer Experience, Condado Tacos")
Q_CAR_WORK = ("Momos automation has definitely cut back my work by about 40%. It’s given me time to focus on areas for growth.",
              "Ebrahim Alhajiri, Marketing Executive, FoodVest Holdings (Caribou Coffee)")
Q_CAR_FB = ("Thanks to direct feedback and analytical reports, we immediately identify areas for improvement.",
            "Ebrahim Alhajiri, Marketing Executive, FoodVest Holdings (Caribou Coffee)")
out = {}

# Story plan (lifecycle-email/build/story_plan.py): the D2/D9 role emails carry no customer
# story; D16 carries the one W3 story for the contact's size (SMB Lee's, Mid Caribou,
# Enterprise Just Salad, unknown size: customer quotes only).
HUB = M + "/product/unified-inbox"
def bullets(e, *rows): e.text(doc(*[para(b(h), t(x)) for h, x in rows]), pad=P(0, 32, 8, 32), lineHeight=1.8)

# --- Inbox (Ops-1 and Gen-1) ------------------------------------------------------------
def inbox(key, eyebrow, head, intro, rows):
    e = Email(); e.hero(HERO, HERO_ALT, f"{HUB}?{U}sqo-{key}-hero")
    e.eyebrow(eyebrow); e.heading(t(head))
    e.text(spaced(hi(), para(t(intro)),
        para(t("Momos puts Google reviews, App Store feedback, social DMs and delivery-app messages in one Unified Inbox. Alfie, the Experience Agent, replies in your brand voice and hands a case to a person when it needs one."))))
    bullets(e, *rows)
    e.button("See the Unified Inbox", f"{HUB}?{U}sqo-{key}")
    close(e, t("Want to see it with "), co(), t("'s own locations? Reply and I'll set it up."))
    sign(e); return e.data()
out["ops1"] = inbox("ops1", "For operations", "Less time in review apps, more time on the floor",
    "Most managers check reviews and guest messages one app at a time: Google, Yelp, delivery apps, social. That's time away from the floor.",
    [("One place to look: ", "every location's reviews and messages in one inbox."),
     ("Fewer replies to write: ", "Alfie answers the routine ones in your voice."),
     ("Real-time alerts: ", "the cases that need a manager reach the right one.")])
out["gen1"] = inbox("gen1", "One place for guest feedback", "Every guest conversation in one inbox",
    "Guest feedback usually arrives in a dozen places: review sites, delivery apps, social DMs, website chat. Here's how teams bring it together.",
    [("Every channel: ", "reviews, DMs, delivery apps, website chat and surveys."),
     ("AI tagging: ", "each message is sorted by topic, so patterns stand out."),
     ("Summaries: ", "long threads come with a short summary.")])

# --- Rockie (Ops-2 and Gen-2) --------------------------------------------------------------
def rockie(key, eyebrow, head, intro):
    e = Email(); e.hero(HERO, HERO_ALT, f"{M}/rockie?{U}sqo-{key}-hero")
    e.eyebrow(eyebrow); e.heading(t(head))
    e.text(spaced(hi(), para(t(intro))))
    e.spacer(8)
    e.agent_row("rockie", "Rockie, the Intelligence Agent", [t("Finds incidents, root causes and risks across your locations, ranks them, and sends each operator a report on their phone. It plugs into POS, CDP, loyalty and review data, and answers questions in chat.")])
    e.spacer(8)
    e.button("Meet Rockie", f"{M}/rockie?{U}sqo-{key}")
    close(e, t("Reply with the location you'd most like to understand, and I'll show you what Rockie would say about it."))
    sign(e); return e.data()
out["ops2"] = rockie("ops2", "For operations", "Find the location that needs you this week",
    "With dozens of locations, the hard part is knowing where to look first. Rockie points to the location, the issue and the reviews behind it.")
out["gen2"] = rockie("gen2", "Insights across locations", "See which location needs attention",
    "Reviews and surveys tell you a lot, once someone reads them across every location. Rockie does that reading for you.")

# --- CX-1 · Alfie ------------------------------------------------------------------------------
e = Email(); e.hero(HERO, HERO_ALT, f"{M}/alfie?{U}sqo-cx1-hero")
e.eyebrow("For guest care"); e.heading(t("Every guest answered in minutes"))
e.text(spaced(hi(), para(t("Here's how Alfie handles guest messages for teams like yours."))))
e.spacer(8)
e.agent_row("alfie", "Alfie, the Experience Agent", [t("Replies to guests in minutes, remembers visit history and preferences, and is trained on your brand voice. It can issue points, coupons and offers from your loyalty platform.")])
e.spacer(8)
e.text(spaced(
    para(b("Where it works: "), t("Google, Yelp, OpenTable and TripAdvisor reviews; Instagram DMs, SMS, WhatsApp, Facebook and X; Uber, DoorDash and Grubhub; website chat, your app, surveys, email and phone.")),
    para(b("When a person is needed: "), t("Alfie hands the case to your team with the conversation history and a suggested next step. Replies can go out in the guest's language."))))
e.button("Meet Alfie", f"{M}/alfie?{U}sqo-cx1")
close(e, t("Happy to show you Alfie on a few of "), co(), t("'s real reviews. Just reply."))
sign(e); out["cx1"] = e.data()

# --- CX-2 · Recovery ---------------------------------------------------------------------------
e = Email(); e.hero(HERO, HERO_ALT, f"{M}/product/customer-recovery?{U}sqo-cx2-hero")
e.eyebrow("For guest care"); e.heading(t("Win back the guest who had a bad visit"))
e.text(spaced(hi(), para(t("A bad visit doesn't have to be the last one. Here's how recovery works on Momos."))))
bullets(e,
    ("1. Apologize fast: ", "Alfie replies in your brand voice, in minutes."),
    ("2. Make it right: ", "it issues points, a coupon or an offer straight from your loyalty platform."),
    ("3. See if it worked: ", "Momos tracks whether that guest comes back, and can ask them to update their review."))
e.button("See customer recovery", f"{M}/product/customer-recovery?{U}sqo-cx2")
close(e, t("Reply with the loyalty or POS platform you use, and I'll show you how recovery would work with it."))
sign(e); out["cx2"] = e.data()

# --- Exec-1 · Ratings and revenue --------------------------------------------------------------
e = Email(); e.hero(HERO, HERO_ALT, f"{HUB}?{U}sqo-exec1-hero")
e.eyebrow("For leadership"); e.heading(t("What a star is worth"))
e.text(spaced(hi(),
    para(t("A Harvard Business School study by Michael Luca found that one more star on Yelp brought independent restaurants 5–9% more revenue.")),
    para(t("Ratings slip on small things: reviews nobody answered, the same complaint at the same location, a guest who never heard back. Momos gives one team the view across every location, and acts on it."))))
src(e, "Source: Michael Luca, “Reviews, Reputation, and Revenue: The Case of Yelp.com”, Harvard Business School working paper, 2011.")
e.button("See how Momos works", f"{HUB}?{U}sqo-exec1")
close(e, t("If a one-page summary for your leadership team would help, reply and I'll put one together for "), co(), t("."))
sign(e); out["exec1"] = e.data()

# --- Exec-2 · Rollout ----------------------------------------------------------------------------
e = Email(); e.hero(HERO, HERO_ALT, f"{HUB}?{U}sqo-exec2-hero")
e.eyebrow("For leadership"); e.heading(t("What rolling out Momos takes"))
e.text(spaced(hi(), para(t("The question leaders ask most: how much of my team's time does this take? Here's the rollout, start to finish."))))
bullets(e,
    ("Day 1: ", "you share your brand guidelines."),
    ("Days 2–5: ", "Momos trains Alfie on your brand voice, menu, FAQs and recovery playbooks."),
    ("Week 1: ", "your team reviews and approves Alfie's replies before going live."),
    ("After launch: ", "an onboarding specialist works with you, and customer success stays on."))
e.button("See how Momos works", f"{HUB}?{U}sqo-exec2")
close(e, t("Want the same plan sketched for "), co(), t("? Reply and I'll send it."))
sign(e); out["exec2"] = e.data()

# --- Mkt-1 · Reviews are marketing --------------------------------------------------------------
e = Email(); e.hero(HERO, HERO_ALT, f"{M}/product/listings-management?{U}sqo-mkt1-hero")
e.eyebrow("For marketing"); e.heading(t("Your reviews are marketing"))
e.text(spaced(hi(),
    para(t("Guests read your replies as well as your ratings. Momos handles both in one place."))))
bullets(e,
    ("Replies in your voice: ", "Alfie answers reviews the way your brand talks."),
    ("Listings kept right: ", "hours, menus and details stay correct at every location."),
    ("What guests say: ", "AI tagging shows the topics guests mention most."))
e.button("See listings management", f"{M}/product/listings-management?{U}sqo-mkt1")
close(e, t("Reply and I'll pull a quick read of "), co(), t("'s reviews and replies across a few locations."))
sign(e); out["mkt1"] = e.data()

# --- Mkt-2 · Feedback into campaigns -------------------------------------------------------------
e = Email(); e.hero(HERO, HERO_ALT, f"{M}/product/direct-marketing?{U}sqo-mkt2-hero")
e.eyebrow("For marketing"); e.heading(t("Turn guest feedback into campaigns"))
e.text(spaced(hi(),
    para(t("Momos includes post-visit surveys, a customer data platform, and direct email and SMS, so the guests who tell you about a visit can hear from you next.")),
    para(t("Momos connects with Paytronix, Square and Otter."))))
e.button("See direct marketing", f"{M}/product/direct-marketing?{U}sqo-mkt2")
close(e, t("Reply with the email or SMS tool you use today, and I'll show you how it would fit."))
sign(e); out["mkt2"] = e.data()

# --- D16 · Hear it from a customer: one story per size --------------------------------------------
REF = {
 "smb": dict(url=LEE, photo="lees", brand="Lee's Famous Recipe Chicken",
   body="Lee's runs 130 locations and has been on Momos since early 2025. Its review response rate went from 77.8% to 96.5%, and 85% of reviews are now answered automatically.",
   stats=[("96.5%", "review response rate, up from 77.8%"), ("85%", "of reviews answered automatically"), ("86%", "survey response rate")], quote=None),
 "mid": dict(url=CAR, photo="caribou", brand="Caribou Coffee",
   body="FoodVest Group runs Caribou Coffee in Bahrain and Saudi Arabia. Across 57 locations on Momos, replies to guests went from 19 days to 1 hour, and Google reviews went up 61%.",
   stats=[("1 hour", "to reply, down from 19 days"), ("61%", "more Google reviews"), ("94%", "CSAT")], quote=Q_CAR_WORK),
 "ent": dict(url=JS, photo="justsalad", brand="Just Salad",
   body="Just Salad runs 120+ locations on Momos and brought 1,000+ guest interactions a month into one inbox. Recovery offers go out from the same place.",
   stats=[("1,200+", "hours saved a month"), ("95%", "review response rate, up from 75%"), ("99%", "faster response time")], quote=Q_JS),
}
for k, c in REF.items():
    e = Email(); e.hero(HERO, HERO_ALT, f"{c['url']}?{U}sqo-ref-{k}-hero")
    e.eyebrow("Customer story"); e.heading(t(f"Hear it from {c['brand']}"))
    e.photo(PHOTO[c["photo"]], c["brand"], f"{c['url']}?{U}sqo-ref-{k}-photo")
    e.text(spaced(hi(), para(t("You've heard from us. Here's one brand close to "), co(), t(" in size, and what changed for them.")), para(t(c["body"]))))
    e.spacer(8); e.stats(c["stats"], RED, BLUSH)
    if c["quote"]: e.spacer(8); e.quote(*c["quote"])
    e.button(f"Read the {c['brand'].split(' Famous')[0]} story", f"{c['url']}?{U}sqo-ref-{k}")
    close(e, t("If a call with a Momos customer would help "), co(), t(" decide, reply and I'll set one up."))
    sign(e); out[f"ref_{k}"] = e.data()

# Unknown size: quotes only
e = Email(); e.hero(HERO, HERO_ALT, f"{CS}?{U}sqo-ref-hero")
e.eyebrow("Customer stories"); e.heading(t("Hear it from a customer"))
e.text(spaced(hi(), para(t("You've heard from us. Here's what three operators who run Momos say, in their own words."))))
e.quote(*Q_CON); e.spacer(8)
e.quote(*Q_JS); e.spacer(8)
e.quote(*Q_CAR_WORK)
e.button("See all customer stories", f"{CS}?{U}sqo-ref")
close(e, t("If a call with a Momos customer would help "), co(), t(" decide, reply and I'll set one up."))
sign(e); out["ref"] = e.data()

d = sys.argv[1]; os.makedirs(d, exist_ok=True)
for k, v in out.items():
    json.dump(v, open(os.path.join(d, k + ".json"), "w"), separators=(",", ":")); print(k, len(json.dumps(v, separators=(",", ":"))))
