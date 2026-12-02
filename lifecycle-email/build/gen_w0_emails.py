import json, os, sys, re
src = open(os.path.join(os.path.dirname(__file__), "gen_v2.py")).read()
exec(src.split("out = {}")[0])
H_PERSONAL = IMG("0c245b79-6447-412c-9c86-8868ee79cba9")
D = "demo-w0"
def num(n, *kids): return para(t(f"{n}.  ", 1, f"color: {RED};"), *kids)
out = {}

# D1 Before your demo
e = Email(); e.hero(H_PERSONAL, "Guest experience for every location", f"https://www.momos.com/?{U}{D}-d1-hero")
e.eyebrow("Your demo is booked")
e.heading(t("Before we meet: 3 quick things"))
e.text(spaced(hi(),
    para(t("Thanks for booking time with us. In the demo we'll show how Momos handles reviews, guest messages and insights across "), co(), t("'s locations, using your own locations where we can.")),
    para(t("So we spend the 30 minutes on what matters to you, reply with quick answers to these:")),
))
e.text(doc(
    num(1, t("How many locations do you run?")),
    num(2, t("Where do guests leave most reviews and messages? Google, Yelp, Instagram, delivery apps?")),
    num(3, t("What do you use today to keep up with them?")),
), pad=P(0, 32, 8, 48))
e.text(doc(para(t("Short on time? This 2-minute video shows Alfie and Rockie, two of our agents, at work."))), pad=P(8, 32, 0, 32))
e.button("Watch the 2-minute intro", f"https://www.momos.com/product-education-hub?{U}{D}-d1-video")
e.signoff("See you soon,", "The Momos team", "Reply here and it goes straight to the person running your demo.")
e.image(STRIP, "Potbelly, Caribou Coffee, Hopdoddy and Papa Murphy's run guest experience on Momos", f"https://www.momos.com/case-studies?{U}{D}-d1-logos", pad=P(0, 0, 16, 0))
out["d1"] = e.data()

# D2 Day-before reminder
e = Email(); e.hero(H_PERSONAL, "Guest experience for every location", f"https://www.momos.com/?{U}{D}-d2-hero")
e.eyebrow("Tomorrow")
e.heading(t("Here's the plan for our 30 minutes"))
e.text(spaced(hi(), para(t("Looking forward to tomorrow. Here's how we'll use the time:"))))
e.text(doc(
    num(1, t("Your locations today", 1, f"color: {INK};"), t(" (5 min): how "), co(), t(" handles reviews and guest messages now.")),
    num(2, t("Momos on your data", 1, f"color: {INK};"), t(" (20 min): reviews, messages and agents, live on your locations.")),
    num(3, t("Questions and next steps", 1, f"color: {INK};"), t(" (5 min).")),
), pad=P(0, 32, 8, 48))
e.text(doc(para(t("Need another time? Reply here or propose a new time on the calendar invite."))), pad=P(8, 32, 8, 32))
e.signoff("See you tomorrow,", "The Momos team", "")
out["d2"] = e.data()

# D3 No-show rebook
e = Email(); e.hero(H_PERSONAL, "Guest experience for every location", f"https://www.momos.com/?{U}{D}-d3-hero")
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
