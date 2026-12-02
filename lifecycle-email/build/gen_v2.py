import json, uuid, os, sys

FIRST = "64a3ce3b-d6b3-4c5e-98f3-e92604d83547"
COMPANY = "5f7e0ba6-7a4e-483b-b619-75675b06ec48"
LOGO = "https://assets.conversion.ai/i/9d7019ac-359e-4512-8633-0c87f132dc18"
IMG = lambda i: "https://assets.conversion.ai/i/" + i
H_CONTENT = IMG("541598af-efca-4a11-b749-7a6bd2a6f7b2")
H_ONBOARD = IMG("dde647bd-e7a6-4c23-8aad-d4d29d224883")
H_SCORE = IMG("7fcb6655-724a-48aa-8662-10f462e1c96f")
H_EVENT = IMG("c259b579-e8ed-430d-b679-4dbeb5db5424")
STRIP = IMG("e80cdc98-2ab1-48f0-91d6-0252ccb18822")
# Real photos from the momos.com case-study pages (re-hosted on Conversion)
PHOTO = {"caribou": IMG("b2a56345-f12d-4a55-bca6-985daa02156a"), "lees": IMG("5b7c0d8d-ee10-48f9-b450-18c1ddce2a70"),
         "papa": IMG("6fb0fbae-2fec-4413-b351-d44ffefb5de2"), "justsalad": IMG("dfdb9a3a-35bd-441b-b0c2-35c2ce25535f"),
         "condado": IMG("3ca9f4ef-eecd-4052-b826-032fea88598f"), "potbelly": IMG("0d436553-fec6-4bcc-a74e-7388338e5885")}
# 4:3 crops of the same photos, for side-by-side rows
PHOTO_SQ = {"caribou": IMG("08e5b180-862b-44e7-ba7b-03e4bd4feeaf"), "lees": IMG("449c45e2-3b67-4ac5-aded-a458d38fa857"),
            "papa": IMG("663c3030-0103-4a8b-8260-5adf23624133"), "justsalad": IMG("cca65dec-7ec8-443c-96aa-09ec1cf66d61"),
            "potbelly": IMG("a8585cee-ffd2-49c2-b177-adb38616f790")}
AV = {"alfie": IMG("e78ec41e-b0fa-40e7-834f-58152e66be1d"), "rockie": IMG("d853b4d8-dc37-4167-bf2d-549b2a788bcf"), "rosie": IMG("fbe0db40-bd70-4156-8b73-d555f7014305")}

RED = "#D73E33"; INK = "#15181E"; BODY = "#4D4D4D"; MUTED = "#8A8A8A"; CREAM = "#FBF8F4"; BLUSH = "#FFEBEB"; DIVIDER = "#EAEAEA"
OLIVE = "#5F7536"; OLIVE_BG = "#EEF3E4"
POP = {"source": "GOOGLE", "family": "Poppins", "category": "SANS_SERIF", "fallbacks": ["Arial", "sans-serif"]}

def uid(): return str(uuid.uuid4())
def P(t, r, b, l): return {"top": f"{t}px", "right": f"{r}px", "bottom": f"{b}px", "left": f"{l}px"}
def t(text, fmt=0, style=""):
    n = {"type": "text", "text": text, "format": fmt, "version": 1}
    if style: n["style"] = style
    return n
def var(vid, fb): return {"type": "variable", "variableId": vid, "fallback": fb, "version": 1}
def link(url, *k): return {"type": "link", "url": url, "rel": "noreferrer", "version": 1, "children": list(k)}
def para(*k): return {"type": "paragraph", "version": 1, "children": list(k)}
def blank(): return para()
def doc(*b): return {"root": {"type": "root", "version": 1, "children": list(b)}}
def spaced(*blocks):
    out = []
    for i, b in enumerate(blocks):
        if i: out.append(blank())
        out.append(b)
    return doc(*out)

TEXT = {"color": BODY, "fontSize": "16px", "fontFamily": POP, "lineHeight": 1.6, "linkColor": RED, "textAlign": "left"}
U = "utm_source=email&utm_medium=lifecycle&utm_campaign=lc27-"
hi = lambda: para(t("Hi "), var(FIRST, "there"), t(","))
co = lambda: var(COMPANY, "your team")

class Email:
    def __init__(self, accent=RED):
        self.c = []; self.body = []; self.accent = accent
        self.header = {"id": uid(), "type": "header", "styles": {"padding": P(0, 0, 16, 0)}, "children": []}
    def add(self, comp, parent=None):
        comp["id"] = uid(); self.c.append(comp)
        (parent if parent is not None else self.body).append(comp["id"]); return comp
    def hero(self, src, alt, href):
        self.add({"type": "image", "data": {"src": src, "alt": alt, "href": href},
                  "styles": {"scale": "100%", "justify": "center", "padding": P(0, 0, 0, 0), "aspectRatio": "auto", "border": False,
                             "borderRadius": {"topLeft": "24px", "topRight": "24px", "bottomRight": "0px", "bottomLeft": "0px"}}})
    def logo(self):
        self.add({"type": "image", "data": {"src": LOGO, "alt": "Momos", "href": "https://www.momos.com/?" + U + "logo"},
                  "styles": {"scale": "30%", "justify": "start", "padding": P(32, 32, 8, 32), "aspectRatio": "auto", "border": False}})
    def image(self, src, alt, href, pad=P(8, 32, 8, 32), scale="100%"):
        self.add({"type": "image", "data": {"src": src, "alt": alt, "href": href},
                  "styles": {"scale": scale, "justify": "center", "padding": pad, "aspectRatio": "auto", "border": False}})
    def photo(self, src, alt, href, pad=P(8, 32, 8, 32)):
        self.add({"type": "image", "data": {"src": src, "alt": alt, "href": href},
                  "styles": {"scale": "100%", "justify": "center", "padding": pad, "aspectRatio": "auto", "border": False, "borderRadius": "16px"}})
    def photo_row(self, items, pad=P(8, 24, 8, 24)):
        # items: [(src, alt, href)], side by side
        cols = self.section("#FFFFFF", [round(100 / len(items))] * len(items), pad=pad, align="flex-start")
        for (src, alt, href), col in zip(items, cols):
            self.add({"type": "image", "data": {"src": src, "alt": alt, "href": href},
                      "styles": {"scale": "100%", "justify": "center", "padding": P(0, 0, 0, 0), "aspectRatio": "auto", "border": False, "borderRadius": "12px"}}, col["children"])
    def eyebrow(self, label, color=None, top=32):
        c = color or self.accent
        self.add({"type": "text", "data": {"value": doc(para(t(label, 1)))},
                  "styles": {**TEXT, "fontSize": "14px", "color": c, "padding": P(top, 32, 0, 32)}})
    def heading(self, *kids, size=28):
        self.add({"type": "heading", "data": {"value": doc(para(*kids))},
                  "styles": {"level": 2, "padding": P(8, 32, 8, 32), "color": INK, "fontFamily": POP, "fontSize": f"{size}px", "lineHeight": 1.25, "linkColor": RED}})
    def text(self, value, pad=P(8, 32, 8, 32), **kw):
        self.add({"type": "text", "data": {"value": value}, "styles": {**TEXT, "padding": pad, **kw}})
    def button(self, label, href, bg=None):
        self.add({"type": "button", "data": {"value": doc(para(t(label + "  →"))), "href": doc(para(t(href)))},
                  "styles": {"justify": "start", "padding": P(16, 32, 24, 32), "contentPadding": P(14, 24, 14, 24),
                             "backgroundColor": bg or self.accent, "color": "#FFFFFF", "fontSize": "16px", "fontFamily": POP,
                             "bold": True, "border": False, "borderRadius": "12px", "fullWidth": False}})
    def section(self, bg, widths, pad=P(20, 16, 20, 16), radius="0px", gap="8px", align="center", resize=True):
        sec = self.add({"type": "section", "styles": {"padding": pad, "gap": gap, "backgroundColor": bg, "borderRadius": radius,
                        "resizeColumns": resize, "alignItems": align}, "children": []})
        cols = []
        for w in widths:
            cols.append(self.add({"type": "column", "styles": {"width": w}, "children": []}, sec["children"]))
        return cols
    def spacer(self, h=8):
        # sections can't nest, so a blank text with padding acts as gutter between bands
        self.add({"type": "text", "data": {"value": doc(blank())}, "styles": {**TEXT, "fontSize": "4px", "lineHeight": 1, "padding": P(h, 0, 0, 0)}})
    def stats(self, items, num_color, bg):
        cols = self.section(bg, [round(100 / len(items))] * len(items), pad=P(24, 16, 24, 16))
        for (num, label), col in zip(items, cols):
            self.add({"type": "text", "data": {"value": doc(para(t(num, 1, f"color: {num_color}; font-size: 32px;")), para(t(label)))},
                      "styles": {**TEXT, "fontSize": "14px", "lineHeight": 1.4, "textAlign": "center", "padding": P(4, 8, 4, 8)}}, col["children"])
    def agent_row(self, agent, title, body, bg=CREAM):
        av, tx = self.section(bg, [22, 78], pad=P(16, 16, 16, 16), resize=False)
        self.add({"type": "image", "data": {"src": AV[agent], "alt": agent.capitalize()},
                  "styles": {"scale": "100%", "justify": "center", "padding": P(0, 0, 0, 0), "aspectRatio": "auto", "border": False, "borderRadius": "999px"}}, av["children"])
        self.add({"type": "text", "data": {"value": doc(para(t(title, 1, f"color: {INK};")), para(*body))},
                  "styles": {**TEXT, "fontSize": "15px", "lineHeight": 1.5, "padding": P(0, 8, 0, 8)}}, tx["children"])
    def quote(self, text, who, pad=P(16, 32, 8, 32)):
        (col,) = self.section(BLUSH, [100], pad=P(20, 24, 20, 24))
        self.add({"type": "text", "data": {"value": doc(para(t("“" + text + "”", 2, f"color: {INK};")), para(t(who, 0, f"color: {MUTED};")))},
                  "styles": {**TEXT, "fontSize": "17px", "lineHeight": 1.5, "padding": P(0, 8, 0, 8)}}, col["children"])
    def signoff(self, line1, name, title):
        lines = [para(t(line1)), para(t(name, 1, f"color: {INK};"))] + ([para(t(title, 0, f"color: {MUTED};"))] if title else [])
        self.text(doc(*lines), pad=P(16, 32, 32, 32))
    def data(self):
        body = {"id": uid(), "type": "body", "children": self.body,
                "styles": {"padding": P(0, 0, 0, 0), "backgroundColor": "#FFFFFF", "border": False, "shadow": False, "borderRadius": "24px"}}
        r = f"color: {BODY};"
        links = {"id": uid(), "type": "text", "data": {"value": doc(para(
                    link("https://www.momos.com/case-studies?" + U + "footer", t("Case studies", 0, r)), t("   ·   ", 0, r),
                    link("https://www.momos.com/product/unified-inbox?" + U + "footer", t("Product", 0, r)), t("   ·   ", 0, r),
                    link("https://webmomos.freshdesk.com/support/home", t("Help center", 0, r)), t("   ·   ", 0, r),
                    link("https://www.linkedin.com/company/momos-com/", t("LinkedIn", 0, r))))},
                 "styles": {**TEXT, "fontSize": "13px", "textAlign": "center", "color": BODY, "linkColor": BODY, "padding": P(8, 24, 8, 24)}}
        legal = {"id": uid(), "type": "text", "data": {"value": "You are receiving this email because you opted-in to receive updates from Momos.<br />Momos USA Inc., 2869 historic Decatur rd. San Diego 92106."},
                 "styles": {**TEXT, "color": MUTED, "fontSize": "12px", "lineHeight": 1.5, "textAlign": "center", "linkColor": MUTED, "padding": P(4, 24, 4, 24)}}
        unsub = {"id": uid(), "type": "unsubscribe", "data": {"value": "Unsubscribe"},
                 "styles": {"color": MUTED, "fontSize": "12px", "fontFamily": POP, "lineHeight": 1.5, "textAlign": "center", "padding": P(0, 24, 8, 24)}}
        footer = {"id": uid(), "type": "footer", "styles": {"padding": P(16, 0, 8, 0)}, "children": [links["id"], legal["id"], unsub["id"]]}
        return {"version": 5, "pageStyles": {"backgroundColor": CREAM, "backgroundPadding": P(24, 16, 24, 16)},
                "components": [self.header, body, footer, links, legal, unsub] + self.c}

out = {}

# T1 Personal note: reads like a 1:1 email; brand shows in the logo and the trusted-by strip
e = Email(); e.logo()
e.text(spaced(hi(),
    para(t("A quick one. If you're weighing whether a platform like ours fits a brand the size of "), co(), t(", it helps to know who else uses it.")),
    para(t("Potbelly, Caribou Coffee, Hopdoddy and Papa Murphy's all run guest experience on Momos. Their teams use it to reply to reviews, answer guest messages and spot issues across locations.")),
    para(t("If one of those names is a useful comparison, "), link(f"https://www.momos.com/case-studies?{U}personal-note", t("their stories are here")), t(". Happy to walk you through how they set it up.")),
), pad=P(16, 32, 8, 32))
e.signoff("Best,", "[Your name]", "[Title] · Momos")
e.image(STRIP, "Potbelly, Caribou Coffee, Hopdoddy and Papa Murphy's run guest experience on Momos", f"https://www.momos.com/case-studies?{U}personal-note-logos", pad=P(0, 0, 16, 0))
out["t1_personal_note"] = e.data()

# T2 Content drop: case study / video
e = Email(); e.hero(H_CONTENT, "Stories from teams like yours", f"https://www.momos.com/case-studies?{U}content-drop-hero")
e.eyebrow("Customer story")
e.heading(t("How [Peer brand] runs guest experience across [n] locations"))
e.text(spaced(hi(),
    para(t("Before we talk again, here's how a brand close to "), co(), t(" in size uses Momos.")),
    para(t("[Peer brand]'s team used to read reviews and guest messages location by location. Now every review and message lands in one inbox, replies go out in their brand voice, and managers see which issues repeat across locations.")),
))
e.spacer(8)
e.stats([("[00%]", "[Result one]"), ("[00]", "[Result two]"), ("[00x]", "[Result three]")], RED, BLUSH)
e.text(doc(para(t("Source: [Peer brand], [month year]. Replace each number with the figure from the case study.", 2))), pad=P(8, 32, 0, 32), fontSize="12px", color=MUTED)
e.text(doc(para(t("“[One line from the operator, in their words, about what changed for their team.]”", 2, f"color: {INK};")),
           para(t("[Name], [Role] at [Peer brand]", 0, f"color: {MUTED};"))), pad=P(16, 32, 0, 32), fontSize="18px")
e.button("Read the story", f"https://www.momos.com/case-studies?{U}content-drop")
e.signoff("Best,", "[Your name]", "[Title] · Momos")
out["t2_content_drop"] = e.data()

# T3 Onboarding step: red announcement header + one row per agent
e = Email(); e.hero(H_ONBOARD, "Welcome to Momos. Your agents are ready.", f"https://www.momos.com/product-education-hub?{U}onboarding-hero")
e.eyebrow("Setup · step 1 of 6")
e.heading(t("Welcome aboard, "), var(FIRST, "there"))
e.text(doc(para(t("Your team at "), co(), t(" is set up. Three agents are ready to work for you. Here's where each one starts:"))))
e.spacer(8)
e.agent_row("alfie", "Set your reply tone with Alfie", [t("Do it once and Alfie, your Experience Agent, answers reviews and guest messages in your brand voice.")])
e.spacer(8)
e.agent_row("rockie", "Open your first insights with Rockie", [t("Rockie, your Intelligence Agent, shows which issues repeat across locations and since when.")])
e.spacer(8)
e.agent_row("rosie", "Add your managers for Rosie", [t("Each manager sees the guests at their own locations, and Rosie, your Operator Agent, keeps follow-ups moving.")])
e.button("Open your setup checklist", f"https://www.momos.com/product-education-hub?{U}onboarding")
e.text(doc(para(t("Questions? Reply to this email and your Customer Success Manager will pick it up."))), pad=P(0, 32, 8, 32), fontSize="14px")
e.signoff("Talk soon,", "The Momos team", "")
out["t3_onboarding_step"] = e.data()

# T4 Scorecard: Rockie agent layout (olive accents and button)
e = Email(accent=OLIVE); e.hero(H_SCORE, "Your week, in numbers", f"https://www.momos.com/?{U}scorecard-hero")
e.eyebrow("Your pilot · week [N]")
e.heading(t("Your week at "), co())
e.text(doc(hi(), blank(), para(t("Here's what Momos handled at your pilot locations this week."))))
e.spacer(8)
e.stats([("[00]", "Reviews replied"), ("[00]", "Issues resolved"), ("[00]", "Guests won back")], OLIVE, OLIVE_BG)
e.spacer(8)
e.agent_row("rockie", "Rockie's note: [Location] to watch", [t("[One line on what repeated, how often, and since when.]")], bg="#F7F9F2")
e.text(doc(para(t("Your CSM's tip for next week: ", 1, f"color: {INK};"), t("[One sentence on what to try.]"))), pad=P(16, 32, 0, 32))
e.button("Open your pilot dashboard", f"https://www.momos.com/?{U}scorecard")
e.signoff("Talk soon,", "The Momos team", "")
out["t4_scorecard"] = e.data()

# T5 Event invite: Alfie header + blush details card
e = Email(); e.hero(H_EVENT, "You're invited", f"https://www.momos.com/?{U}event-hero")
e.eyebrow("You're invited")
e.heading(t("[Event name]"))
e.text(spaced(hi(),
    para(t("[Two sentences on what operators will take away: the problem, and the brands sharing how they handle it.]")),
))
e.spacer(8)
(card,) = e.section(BLUSH, [100], pad=P(20, 24, 20, 24))
e.add({"type": "text", "data": {"value": doc(
        para(t("When  ", 1, f"color: {RED};"), t("[Day, Month DD · time + timezone]")),
        para(t("Where  ", 1, f"color: {RED};"), t("[City venue or Online]")),
        para(t("Who  ", 1, f"color: {RED};"), t("[Speaker name, role at brand]")))},
       "styles": {**TEXT, "color": INK, "lineHeight": 1.8, "padding": P(0, 0, 0, 0)}}, card["children"])
e.text(doc(para(t("Seats are limited, so save yours if "), co(), t(" would get something out of it."))), pad=P(16, 32, 0, 32))
e.button("Save your seat", f"https://www.momos.com/?{U}event")
e.signoff("Best,", "[Your name]", "[Title] · Momos")
out["t5_event_invite"] = e.data()

d = sys.argv[1]; os.makedirs(d, exist_ok=True)
for k, v in out.items():
    json.dump(v, open(os.path.join(d, k + ".json"), "w"), separators=(",", ":"))
    print(k, len(json.dumps(v, separators=(",", ":"))))
