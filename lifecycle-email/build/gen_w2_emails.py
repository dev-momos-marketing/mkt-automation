"""W2 (SAL) emails: A1 feedback story, A2 product tour, A3 x4 segment peer stories.
Numbers come from blog-migration/tools/momos.json (case-study sources)."""
import json, os, sys
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gen_v2.py")).read().split("out = {}")[0])
H_PERSONAL = IMG("0c245b79-6447-412c-9c86-8868ee79cba9")
HERO, HERO_ALT = IMG("a07eecaa-0c7c-486b-befb-620c02404c80"), "Every review in one place"  # W2 banner, email-images/build_lc27_banners.py
CS = "https://www.momos.com/case-studies"
HUB = "https://www.momos.com/product/unified-inbox"
def lq(v): return {"type": "liquid", "value": v, "version": 1}
SENDER = "{{ sender.Name | default: 'The Momos team' }}"
def sign(e, line="Best,"):
    e.text(doc(para(t(line)), para(lq(SENDER)), para(t("Momos", 0, f"color: {MUTED};"))), pad=P(16, 32, 32, 32))
def b(x): return t(x, 1, f"color: {INK};")
out = {}

LEE = CS + "/how-lees-famous-recipe-chicken-boosted-review-response-rates-by-24-driving-faster-recovery-and-smarter-guest-feedback"

# A1 · Surveys, reviews and recovery in one place (no customer story: every SAL contact gets it)
e = Email(); e.hero(HERO, HERO_ALT, f"{HUB}?{U}sal-a1-hero")
e.eyebrow("Guest feedback"); e.heading(t("Surveys, reviews and recovery in one place"))
e.text(spaced(hi(),
    para(t("One question that comes up after a first meeting: where does survey feedback live today, and who acts on it?")),
    para(t("On Momos it all sits together:"))))
e.text(doc(
    para(b("Post-visit surveys "), t("go out after each visit, and the answers land next to that guest's reviews and messages.")),
    para(b("Reviews and messages "), t("from Google, Yelp, delivery apps and social DMs arrive in the same Unified Inbox.")),
    para(b("Recovery "), t("happens in the same place: Alfie can apologize and issue points, a coupon or an offer from your loyalty platform.")),
), pad=P(0, 32, 8, 32), lineHeight=1.8)
e.button("See how it fits together", f"{HUB}?{U}sal-a1")
e.text(doc(para(t("If it helps, reply with the survey tool you use today and I'll show you how the move would look for "), co(), t("."))), pad=P(0, 32, 0, 32))
sign(e); out["a1"] = e.data()

# A2 · A quick tour
e = Email(); e.hero(HERO, HERO_ALT, f"{HUB}?{U}sal-a2-hero")
e.eyebrow("Product tour"); e.heading(t("A quick tour of Momos"))
e.text(spaced(hi(), para(t("Here's Momos in four parts, so your team can see what they'd use day to day."))))
e.text(doc(
    para(b("1. The Unified Inbox. "), t("Google reviews, App Store feedback, social DMs, delivery apps, website chat and surveys land in one place, with AI tagging, real-time alerts and summaries of long threads.")),
), pad=P(8, 32, 8, 32))
e.spacer(8)
e.agent_row("alfie", "2. Alfie, the Experience Agent", [t("Replies to reviews and guest messages in your brand voice, issues points, coupons and offers from your loyalty platform, and hands a case to your team with the history when it needs a person.")])
e.spacer(8)
e.agent_row("rockie", "3. Rockie, the Intelligence Agent", [t("Finds incidents, root causes and risks across your locations, ranks them, and sends each operator a report on their phone.")])
e.spacer(8)
e.text(doc(
    para(b("4. Surveys and recovery. "), t("Post-visit surveys, customer recovery, direct email and SMS, listings management, and integrations including Paytronix, Square and Otter.")),
), pad=P(16, 32, 8, 32))
e.text(doc(para(t("Going live takes about a week with our team: you share brand guidelines on day 1, we train Alfie on your voice, menu and recovery playbooks on days 2 to 5, and you approve its replies before it goes live."))), pad=P(8, 32, 8, 32))
e.button("Take the tour", f"{HUB}?{U}sal-a2")
sign(e); out["a2"] = e.data()

# A3 · one more peer story per segment
CAR = CS + "/caribou-coffee-achieves-61-more-google-reviews-and-boosts-revenue-across-57-locations"
POT = CS + "/potbelly"
A3 = {
 "smb": dict(url=CAR, eyebrow="Customer story · Caribou Coffee", head="How Caribou Coffee went from 19-day replies to 1 hour",
   body=[para(t("FoodVest Group runs Caribou Coffee in Bahrain and Saudi Arabia. Across 57 locations on Momos, replies to guests went from 19 days to 1 hour, and Google reviews went up 61%."))],
   stats=[("1 hour", "to reply, down from 19 days"), ("61%", "more Google reviews"), ("94%", "CSAT")]),
 "mid": dict(url=LEE, eyebrow="Customer story · Lee's Famous Recipe Chicken", head="How Lee's Famous Recipe Chicken answers 96.5% of reviews",
   body=[para(t("Lee's runs 130 locations and has been on Momos since early 2025. Its review response rate went from 77.8% to 96.5%, and 85% of reviews are now answered automatically."))],
   stats=[("96.5%", "review response rate, up from 77.8%"), ("85%", "of reviews answered automatically"), ("86%", "survey response rate")]),
 "ent": dict(url=POT, eyebrow="Customer story · Potbelly", head="How Potbelly brings 472 locations into one view",
   body=[para(t("Potbelly partnered with Momos in 2025. Reviews, cases and guest messages for all 472 locations now sit in one view.")),
         para(t("The Guest Care team recovers loyalty guests with loyalty actions right in the Unified Inbox, with the guest's full history beside the conversation."))],
   stats=None),
 "other": dict(url=CS, eyebrow="Customer stories", head="Three more restaurant brands on Momos",
   body=[para(b("Caribou Coffee, 57 locations: "), t("replies went from 19 days to 1 hour, with 61% more Google reviews.")),
         para(b("Lee's Famous Recipe Chicken, 130 locations: "), t("review response rate up from 77.8% to 96.5%.")),
         para(b("Potbelly, 472 locations: "), t("reviews, cases and guest messages in one view, with loyalty recovery from the Unified Inbox."))],
   stats=None),
}
for k, c in A3.items():
    e = Email(); e.hero(HERO, HERO_ALT, f"{c['url']}?{U}sal-a3-{k}-hero")
    e.eyebrow(c["eyebrow"]); e.heading(t(c["head"]))
    ph = {"smb": ("caribou", "Caribou Coffee"), "mid": ("lees", "Lee's Famous Recipe Chicken"), "ent": ("potbelly", "Potbelly")}
    if k in ph:
        e.photo(PHOTO[ph[k][0]], ph[k][1], f"{c['url']}?{U}sal-a3-{k}-photo")
    else:
        e.photo_row([(PHOTO_SQ["caribou"], "Caribou Coffee", f"{CAR}?{U}sal-a3-other-photo"),
                     (PHOTO_SQ["lees"], "Lee's Famous Recipe Chicken", f"{LEE}?{U}sal-a3-other-photo"),
                     (PHOTO_SQ["potbelly"], "Potbelly", f"{POT}?{U}sal-a3-other-photo")])
    intro = para(t("One more brand close to "), co(), t(" in size, and what changed for them on Momos.")) if k != "other" else \
            para(t("Three more restaurant brands running guest experience on Momos, and what changed for them."))
    e.text(spaced(hi(), intro, *c["body"]))
    if c["stats"]:
        e.spacer(8); e.stats(c["stats"], RED, BLUSH)
    e.button("Read the full story" if k != "other" else "See all customer stories", f"{c['url']}?{U}sal-a3-{k}")
    e.text(doc(para(t("Happy to walk you through how they set it up. Just reply here."))), pad=P(0, 32, 0, 32))
    sign(e); out[f"a3_{k}"] = e.data()

d = sys.argv[1]; os.makedirs(d, exist_ok=True)
for k, v in out.items():
    json.dump(v, open(os.path.join(d, k + ".json"), "w"), separators=(",", ":")); print(k, len(json.dumps(v, separators=(",", ":"))))
