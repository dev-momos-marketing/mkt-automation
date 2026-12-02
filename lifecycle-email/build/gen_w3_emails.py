"""W3 (SQO) emails: two per persona (Ops, CX, Exec, Marketing, General) and Q-Ref.
Numbers and quotes come from the case studies in blog-migration/tools/momos.json and their
momos.com pages. The one outside number is Michael Luca's Yelp study (Harvard Business School, 2011).
Usage: python3 gen_w3_emails.py <out_dir>"""
import json, os, sys
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gen_v2.py")).read().split("out = {}")[0])
H_PERSONAL = IMG("0c245b79-6447-412c-9c86-8868ee79cba9")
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

# --- Inbox story (Ops-1 and Gen-1) -------------------------------------------------
def inbox(key, eyebrow, head, intro):
    e = Email(); e.hero(H_CONTENT, "Stories from teams like yours", f"{JS}?{U}sqo-{key}-hero")
    e.eyebrow(eyebrow); e.heading(t(head))
    e.photo(PHOTO["justsalad"], "Just Salad", f"{JS}?{U}sqo-{key}-photo")
    e.text(spaced(hi(), para(t(intro)),
        para(t("Momos puts Google reviews, App Store feedback, social DMs and delivery-app messages in one Unified Inbox. Alfie, the Experience Agent, replies in your brand voice and hands a case to a person when it needs one.")),
        para(b("Just Salad"), t(" runs 120+ locations on Momos and consolidates 1,000+ guest interactions a month in that one inbox."))))
    e.spacer(8)
    e.stats([("1,200+", "hours saved a month"), ("95%", "review response rate, up from 75%"), ("99%", "faster response time")], RED, BLUSH)
    e.spacer(8); e.quote(*Q_JS)
    e.button("Read the Just Salad story", f"{JS}?{U}sqo-{key}")
    close(e, t("Want to see it with "), co(), t("'s own locations? Reply and I'll set it up."))
    sign(e); return e.data()
out["ops1"] = inbox("ops1", "For operations", "Less time in review apps, more time on the floor",
    "Most managers check reviews and guest messages one app at a time: Google, Yelp, delivery apps, social. That's time away from the floor.")
out["gen1"] = inbox("gen1", "One place for guest feedback", "Every guest conversation in one inbox",
    "Guest feedback usually arrives in a dozen places: review sites, delivery apps, social DMs, website chat. Here's how teams bring it together.")

# --- Rockie (Ops-2 and Gen-2) --------------------------------------------------------
def rockie(key, eyebrow, head, intro):
    e = Email(); e.hero(H_PERSONAL, "Guest experience for every location", f"{M}/rockie?{U}sqo-{key}-hero")
    e.eyebrow(eyebrow); e.heading(t(head))
    e.text(spaced(hi(), para(t(intro))))
    e.spacer(8)
    e.agent_row("rockie", "Rockie, the Intelligence Agent", [t("Finds incidents, root causes and risks across your locations, ranks them, and sends each operator a report on their phone. It plugs into POS, CDP, loyalty and review data, and answers questions in chat.")])
    e.spacer(8)
    e.photo(PHOTO["condado"], "Condado Tacos", f"{CON}?{U}sqo-{key}-photo")
    e.text(doc(para(b("Condado Tacos"), t(" (30+ locations) uses AI tagging to sort every complaint by type: order accuracy, wait time, service quality. Patterns that repeat across the chain show up without anyone reading every review."))))
    e.quote(*Q_CON)
    e.button("Meet Rockie", f"{M}/rockie?{U}sqo-{key}")
    close(e, t("Reply with the location you'd most like to understand, and I'll show you what Rockie would say about it."))
    sign(e); return e.data()
out["ops2"] = rockie("ops2", "For operations", "Find the location that needs you this week",
    "With dozens of locations, the hard part is knowing where to look first. Rockie points to the location, the issue and the reviews behind it.")
out["gen2"] = rockie("gen2", "Insights across locations", "See which location needs attention",
    "Reviews and surveys tell you a lot, once someone reads them across every location. Rockie does that reading for you.")

# --- CX-1 · Alfie ----------------------------------------------------------------------
e = Email(); e.hero(H_PERSONAL, "Guest experience for every location", f"{M}/alfie?{U}sqo-cx1-hero")
e.eyebrow("For guest care"); e.heading(t("Every guest answered in minutes"))
e.text(spaced(hi(), para(t("Here's how Alfie handles guest messages for teams like yours."))))
e.spacer(8)
e.agent_row("alfie", "Alfie, the Experience Agent", [t("Replies to guests in minutes, remembers visit history and preferences, and is trained on your brand voice. It can issue points, coupons and offers from your loyalty platform.")])
e.spacer(8)
e.text(spaced(
    para(b("Where it works: "), t("Google, Yelp, OpenTable and TripAdvisor reviews; Instagram DMs, SMS, WhatsApp, Facebook and X; Uber, DoorDash and Grubhub; website chat, your app, surveys, email and phone.")),
    para(b("When a person is needed: "), t("Alfie hands the case to your team with the conversation history and a suggested next step. Replies can go out in the guest's language.")),
    para(b("Caribou Coffee"), t(" (57 locations) went from replying in 19 days to 1 hour."))))
e.spacer(8)
e.stats([("1 hour", "to reply, down from 19 days"), ("61%", "more Google reviews"), ("94%", "CSAT")], RED, BLUSH)
e.button("Meet Alfie", f"{M}/alfie?{U}sqo-cx1")
close(e, t("Happy to show you Alfie on a few of "), co(), t("'s real reviews. Just reply."))
sign(e); out["cx1"] = e.data()

# --- CX-2 · Recovery -------------------------------------------------------------------
e = Email(); e.hero(H_CONTENT, "Stories from teams like yours", f"{PM}?{U}sqo-cx2-hero")
e.eyebrow("For guest care"); e.heading(t("Win back the guest who left a 2-star"))
e.photo(PHOTO["papa"], "Papa Murphy's", f"{PM}?{U}sqo-cx2-photo")
e.text(spaced(hi(),
    para(t("When a guest has a bad visit, Alfie can apologize and issue points, a coupon or an offer straight from your loyalty platform. Momos then tracks whether that guest comes back.")),
    para(b("Papa Murphy's"), t(" (1,000+ locations) recovered $2M+ in revenue through offers in its first year on Momos.")),
    para(b("Just Salad"), t(" sends winback offers from the Momos Inbox. When a guest redeems one, they're prompted to update their review."))))
e.spacer(8)
e.stats([("$2M+", "recovered through offers"), ("93.7%", "CSAT, up from 73.7%"), ("45%", "drop in incident rate")], RED, BLUSH)
e.button("See customer recovery", f"{M}/product/customer-recovery?{U}sqo-cx2")
close(e, t("Reply with the loyalty or POS platform you use, and I'll show you how recovery would work with it."))
sign(e); out["cx2"] = e.data()

# --- Exec-1 · Ratings and revenue ------------------------------------------------------
e = Email(); e.hero(H_CONTENT, "Stories from teams like yours", f"{PM}?{U}sqo-exec1-hero")
e.eyebrow("For leadership"); e.heading(t("What a star is worth"))
e.text(spaced(hi(),
    para(t("A Harvard Business School study by Michael Luca found that one more star on Yelp brought independent restaurants 5–9% more revenue.")),
    para(t("Ratings slip on small things: reviews nobody answered, the same complaint at the same location, a guest who never heard back. Momos gives one team the view across every location, and acts on it.")),
    para(b("Papa Murphy's"), t(" (1,000+ locations) took its average rating from 3.96 to 4.72 in its first year on Momos."))))
e.spacer(8)
e.stats([("4.72", "average rating, up from 3.96"), ("$2M+", "recovered through offers"), ("97.7%", "of review replies automated")], RED, BLUSH)
src(e, "Sources: Michael Luca, “Reviews, Reputation, and Revenue: The Case of Yelp.com”, Harvard Business School working paper, 2011. Papa Murphy's case study, momos.com.")
e.button("Read the Papa Murphy's story", f"{PM}?{U}sqo-exec1")
close(e, t("If a one-page summary for your leadership team would help, reply and I'll put one together for "), co(), t("."))
sign(e); out["exec1"] = e.data()

# --- Exec-2 · Rollout -------------------------------------------------------------------
e = Email(); e.hero(H_CONTENT, "Stories from teams like yours", f"{PM}?{U}sqo-exec2-hero")
e.eyebrow("For leadership"); e.heading(t("Papa Murphy's first year on Momos, across 1,000+ locations"))
e.photo(PHOTO["papa"], "Papa Murphy's", f"{PM}?{U}sqo-exec2-photo")
e.text(spaced(hi(),
    para(t("Papa Murphy's partnered with Momos in July 2024. Here's how setup with Momos works, and what changed for Papa Murphy's in its first year.")),
    para(b("Day 1: "), t("you share your brand guidelines.")),
    para(b("Days 2–5: "), t("Momos trains Alfie on your brand voice, menu, FAQs and recovery playbooks.")),
    para(b("Week 1: "), t("your team reviews and approves Alfie's replies before going live. An onboarding specialist works with you, and customer success stays on after.")),
    para(b("One year in at Papa Murphy's: "), t("571,946 survey submissions, CSAT from 73.7% to 93.7%, and a 45% drop in incident rate."))))
e.spacer(8)
e.stats([("4.72", "average rating, up from 3.96"), ("571,946", "survey submissions"), ("45%", "drop in incident rate")], RED, BLUSH)
e.button("Read the Papa Murphy's story", f"{PM}?{U}sqo-exec2")
close(e, t("Want the same plan sketched for "), co(), t("? Reply and I'll send it."))
sign(e); out["exec2"] = e.data()

# --- Mkt-1 · Reviews are marketing -----------------------------------------------------
e = Email(); e.hero(H_CONTENT, "Stories from teams like yours", f"{CAR}?{U}sqo-mkt1-hero")
e.eyebrow("For marketing"); e.heading(t("Your reviews are marketing"))
e.photo(PHOTO["caribou"], "Caribou Coffee", f"{CAR}?{U}sqo-mkt1-photo")
e.text(spaced(hi(),
    para(t("Guests read your replies as well as your ratings. Momos handles both in one place: Alfie replies in your brand voice, and listings management keeps every location's details right.")),
    para(t("Three brands on Momos:"))))
e.spacer(8)
e.stats([("61%", "more Google reviews at Caribou Coffee"), ("4.72", "Papa Murphy's rating, up from 3.96"), ("96.5%", "of reviews answered at Lee's")], RED, BLUSH)
e.spacer(8); e.quote(*Q_CAR_FB)
e.button("See listings management", f"{M}/product/listings-management?{U}sqo-mkt1")
close(e, t("Reply and I'll pull a quick read of "), co(), t("'s reviews and replies across a few locations."))
sign(e); out["mkt1"] = e.data()

# --- Mkt-2 · Feedback into campaigns ---------------------------------------------------
e = Email(); e.hero(H_PERSONAL, "Guest experience for every location", f"{M}/product/direct-marketing?{U}sqo-mkt2-hero")
e.eyebrow("For marketing"); e.heading(t("Turn guest feedback into campaigns"))
e.photo_row([(PHOTO_SQ["lees"], "Lee's Famous Recipe Chicken", f"{LEE}?{U}sqo-mkt2-photo"), (PHOTO_SQ["papa"], "Papa Murphy's", f"{PM}?{U}sqo-mkt2-photo")])
e.text(spaced(hi(),
    para(t("Momos includes post-visit surveys, a customer data platform, and direct email and SMS, so the guests who tell you about a visit can hear from you next.")),
    para(b("Lee's Famous Recipe Chicken"), t(" gets an 86% survey response rate. ")),
    para(b("Papa Murphy's"), t(" collected 571,946 survey submissions in its first year on Momos.")),
    para(t("Momos connects with Paytronix, Square and Otter."))))
e.spacer(8)
e.stats([("86%", "survey response rate at Lee's"), ("571,946", "survey submissions at Papa Murphy's, year one")], RED, BLUSH)
e.button("See direct marketing", f"{M}/product/direct-marketing?{U}sqo-mkt2")
close(e, t("Reply with the email or SMS tool you use today, and I'll show you how it would fit."))
sign(e); out["mkt2"] = e.data()

# --- Q-Ref · Hear it from a customer ---------------------------------------------------
e = Email(); e.hero(H_CONTENT, "Stories from teams like yours", f"{CS}?{U}sqo-ref-hero")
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
