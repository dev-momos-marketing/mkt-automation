import json, os, sys, re
src = open(os.path.join(os.path.dirname(__file__), "gen_v2.py")).read()
exec(src.split("out = {}")[0])
H_PERSONAL = IMG("0c245b79-6447-412c-9c86-8868ee79cba9")
HERO, HERO_ALT = IMG("7f07c6b7-41a5-43bc-b511-9aeeaa1cf879"), "Let's make your demo count"  # W0 banner, email-images/build_lc27_banners.py
D = "demo-w0"
def num(n, *kids): return para(t(f"{n}.  ", 1, f"color: {RED};"), *kids)
out = {}

# D1 Thanks for booking (straight away)
e = Email(); e.hero(HERO, HERO_ALT, f"https://www.momos.com/?{U}{D}-d1-hero")
e.eyebrow("Your demo is booked")
e.heading(t("Thanks for booking a call with us"))
e.text(spaced(hi(),
    para(t("Thanks for booking time with us. On the call we'll show you how Momos answers every guest review and message, and spots problems across "), co(), t("'s locations.")),
    para(t("Nothing to prepare. Just bring your questions.")),
))
e.signoff("See you soon,", "The Momos team", "Reply here and it goes straight to the person running your demo.")
out["d1"] = e.data()

# D2 Day-before reminder + a quick look at Momos (demo date known)
# D2b same email for contacts with no demo date in Salesforce, sent 1 day after booking
for key, eyebrow, heading, opener, close in [
    ("d2", "Tomorrow", "See you tomorrow", "Looking forward to tomorrow.", "See you tomorrow,"),
    ("d2b", "Before our call", "Before our call", "Looking forward to our call.", "See you soon,"),
]:
    e = Email(); e.hero(HERO, HERO_ALT, f"https://www.momos.com/?{U}{D}-{key}-hero")
    e.eyebrow(eyebrow)
    e.heading(t(heading))
    e.text(spaced(hi(),
        para(t(opener + " We'll show you how Momos answers every guest review and message, and spots problems across your locations.")),
        para(t("Teams like Potbelly and Papa Murphy's already run on it.")),
    ))
    e.button("See how Momos works", f"https://www.momos.com/product/unified-inbox?{U}{D}-{key}-product")
    e.text(doc(para(t("Need another time? Just reply."))), pad=P(0, 32, 0, 32))
    e.signoff(close, "The Momos team", "")
    e.image(STRIP, "Potbelly, Caribou Coffee, Hopdoddy and Papa Murphy's run guest experience on Momos", f"https://www.momos.com/case-studies?{U}{D}-{key}-logos", pad=P(0, 0, 16, 0))
    out[key] = e.data()

# D3 No-show rebook
e = Email(); e.hero(HERO, HERO_ALT, f"https://www.momos.com/?{U}{D}-d3-hero")
e.eyebrow("Let's reschedule")
e.heading(t("Want to find another time?"))
e.text(spaced(hi(),
    para(t("Looks like we didn't get to meet. No problem, schedules shift.")),
    para(t("Reply with two times that work for you this week and we'll send a new invite. If now isn't the right time for "), co(), t(", just say so and we'll check back later.")),
))
e.signoff("Talk soon,", "The Momos team", "")
e.image(STRIP, "Potbelly, Caribou Coffee, Hopdoddy and Papa Murphy's run guest experience on Momos", f"https://www.momos.com/case-studies?{U}{D}-d3-logos", pad=P(0, 0, 16, 0))
out["d3"] = e.data()

os.makedirs(sys.argv[1], exist_ok=True)
for k, v in out.items():
    json.dump(v, open(os.path.join(sys.argv[1], k + ".json"), "w"), separators=(",", ":")); print(k, len(json.dumps(v)))
