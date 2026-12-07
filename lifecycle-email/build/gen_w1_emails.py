"""W1 (SQL) emails: S1 x4 segment variants, S2, S3. Numbers come from blog-migration/tools/momos.json (case-study sources)."""
import json, os, sys
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gen_v2.py")).read().split("out = {}")[0])
H_PERSONAL = IMG("0c245b79-6447-412c-9c86-8868ee79cba9")
HERO, HERO_ALT = IMG("7c3c751c-4dbe-4f25-9bc3-fec2d621d61f"), "One platform for every location"  # W1 banner, email-images/build_lc27_banners.py
CS = "https://www.momos.com/case-studies/"
def lq(v): return {"type": "liquid", "value": v, "version": 1}
SENDER = "{{ sender.Name | default: 'The Momos team' }}"
def sign(e, line="Best,"):
    e.text(doc(para(t(line)), para({**lq(SENDER)}), para(t("Momos", 0, f"color: {MUTED};"))), pad=P(16, 32, 32, 32))
out = {}

CASES = {
 "smb": dict(photo="condado", brand="Condado Tacos", url=CS+"condado-tacos", eyebrow="Customer story · Condado Tacos",
   head="How Condado Tacos spots the same complaint across 30+ locations",
   body=[para(t("Condado Tacos runs 30+ locations. Momos tags every complaint by type, such as order accuracy, wait time and service quality, so the team sees when the same problem repeats across the chain.")),
         para(t("Reviews and messages from DoorDash, Facebook, Google, Grubhub, Olo, Punchh, Uber Eats and Yelp land in one place."))],
   stats=None),
 "mid": dict(photo="justsalad", brand="Just Salad", url=CS+"just-salad-consolidated-1000-monthly-customer-interactions-with-momos", eyebrow="Customer story · Just Salad",
   head="How Just Salad handles guest feedback across 120+ locations",
   body=[para(t("Just Salad brought 1,000+ guest interactions a month into the Momos Inbox. Recovery offers go out from the same place, and when a guest redeems a winback offer, Momos asks them for an updated review."))],
   stats=[("1,200+", "hours saved a month"), ("95%", "review response rate, up from 75%"), ("99%", "faster response time")]),
 "ent": dict(photo="papa", brand="Papa Murphy's", url=CS+"papa-murphys-turns-guest-feedback-into-2m-in-recovered-revenue", eyebrow="Customer story · Papa Murphy's",
   head="How Papa Murphy's turned guest feedback into $2M+ in recovered revenue",
   body=[para(t("Papa Murphy's partnered with Momos in July 2024 across 1,000+ locations. One year in, 97.7% of review replies were automated and offers sent to unhappy guests had recovered more than $2M in revenue."))],
   stats=[("4.72", "average rating, up from 3.96"), ("$2M+", "recovered revenue"), ("93.7%", "CSAT, up from 73.7%")]),
 "other": dict(brand="restaurant brands", url=CS.rstrip("/"), eyebrow="Customer stories",
   head="What changed for three restaurant brands on Momos",
   body=[para(t("Papa Murphy's, 1,000+ locations: ", 1, f"color: {INK};"), t("$2M+ in recovered revenue and 97.7% of review replies automated in the first year.")),
         para(t("Just Salad, 120+ locations: ", 1, f"color: {INK};"), t("review response rate up from 75% to 95%, and 1,200+ hours saved a month.")),
         para(t("Lee's Famous Recipe Chicken, 130 locations: ", 1, f"color: {INK};"), t("review response rate up from 77.8% to 96.5%, with 85% of reviews answered automatically."))],
   stats=None),
}
for k, c in CASES.items():
    e = Email(); e.hero(HERO, HERO_ALT, f"{c['url']}?{U}sql-s1-{k}-hero")
    e.eyebrow(c["eyebrow"]); e.heading(t(c["head"]))
    if k != "other":
        e.photo(PHOTO[c["photo"]], c["brand"], f"{c['url']}?{U}sql-s1-{k}-photo")
    else:
        e.photo_row([(PHOTO_SQ["papa"], "Papa Murphy's", f"{CS}papa-murphys-turns-guest-feedback-into-2m-in-recovered-revenue?{U}sql-s1-other-photo"),
                     (PHOTO_SQ["justsalad"], "Just Salad", f"{CS}just-salad-consolidated-1000-monthly-customer-interactions-with-momos?{U}sql-s1-other-photo"),
                     (PHOTO_SQ["lees"], "Lee's Famous Recipe Chicken", f"{CS}how-lees-famous-recipe-chicken-boosted-review-response-rates-by-24-driving-faster-recovery-and-smarter-guest-feedback?{U}sql-s1-other-photo")])
    intro = para(t("Following up on our conversation: here's how a brand close to "), co(), t(" in size runs guest experience on Momos.")) if k != "other" else \
            para(t("Following up on our conversation: here's what a few brands changed after moving guest experience to Momos."))
    body = [hi(), intro] + c["body"]
    e.text(spaced(*body))
    if c["stats"]:
        e.spacer(8); e.stats(c["stats"], RED, BLUSH)
    e.button("Read the full story" if k != "other" else "See all customer stories", f"{c['url']}?{U}sql-s1-{k}")
    e.text(doc(para(t("Happy to walk you through how they set it up. Just reply here."))), pad=P(0, 32, 0, 32))
    sign(e)
    out[f"s1_{k}"] = e.data()

# S2 Alfie + Rockie in 60 seconds
e = Email(); e.hero(HERO, HERO_ALT, f"https://www.momos.com/alfie?{U}sql-s2-hero")
e.eyebrow("60-second read"); e.heading(t("Two agents, 60 seconds"))
e.text(spaced(hi(), para(t("A quick recap of the two agents we talked about, and what each would do for "), co(), t("."))))
e.spacer(8)
e.agent_row("alfie", "Alfie, the Experience Agent", [t("Replies to reviews and guest messages in your brand voice, on Google, Yelp, delivery apps, social DMs, website chat and email. Issues points, coupons and offers from your loyalty platform, and hands a case to your team with the history when it needs a person.")])
e.spacer(8)
e.agent_row("rockie", "Rockie, the Intelligence Agent", [t("Finds incidents, root causes and risks across your locations, ranks them, answers questions in chat and sends each operator a report on their phone.")])
e.spacer(8)
e.text(doc(para(t("Going live takes about a week with our team: you share brand guidelines on day 1, we train Alfie on your voice, menu and recovery playbooks on days 2 to 5, and you approve its replies before it goes live."))), pad=P(16, 32, 8, 32))
e.button("See Alfie at work", f"https://www.momos.com/alfie?{U}sql-s2")
sign(e)
out["s2"] = e.data()

# S3 Peer proof, personal note style
e = Email(); e.logo()
e.text(spaced(hi(),
    para(t("A quick one while you weigh things up for "), co(), t(". These are a few of the restaurant brands running guest experience on Momos today:")),
), pad=P(16, 32, 8, 32))
e.text(doc(
    para(t("Potbelly", 1, f"color: {INK};"), t(": reviews, cases and guest messages for 472 locations in one view.")),
    para(t("Papa Murphy's", 1, f"color: {INK};"), t(": $2M+ in recovered revenue across 1,000+ locations.")),
    para(t("Caribou Coffee", 1, f"color: {INK};"), t(" (FoodVest Group, 57 locations): replies went from 19 days to 1 hour, with 61% more Google reviews.")),
    para(t("Lee's Famous Recipe Chicken", 1, f"color: {INK};"), t(" (130 locations): review response rate from 77.8% to 96.5%.")),
), pad=P(0, 32, 8, 32), lineHeight=1.8)
e.text(spaced(para(t("If one of them looks like "), co(), t(", reply and I can walk you through how they set it up. "),
                   link(f"https://www.momos.com/case-studies?{U}sql-s3", t("Their stories are here")), t("."))), pad=P(8, 32, 8, 32))
sign(e)
e.image(STRIP, "Potbelly, Caribou Coffee, Hopdoddy and Papa Murphy's run guest experience on Momos", f"https://www.momos.com/case-studies?{U}sql-s3-logos", pad=P(0, 0, 16, 0))
out["s3"] = e.data()

d = sys.argv[1]; os.makedirs(d, exist_ok=True)
for k, v in out.items():
    json.dump(v, open(os.path.join(d, k + ".json"), "w"), separators=(",", ":")); print(k, len(json.dumps(v, separators=(",", ":"))))
