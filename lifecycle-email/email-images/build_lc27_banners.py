"""LC27 email hero banners, one per sales workflow (W0-W3), on the Momos Marketing Design System.
Usage: python3 build_lc27_banners.py <dir>   (dir holds a/ with the design-system assets; writes <dir>/b_*.html)
1200x400, shown at 600 wide in the email. Headline only (56/64, rendered 28px) so it reads on a phone.
Dots: way 4 (gradient-masked): plain ground under the copy, dots reveal toward the panel."""
import os, sys
D = sys.argv[1]
CSS = """*{margin:0;padding:0;box-sizing:border-box}
body{width:1200px;height:400px;overflow:hidden;font-family:Poppins,sans-serif;position:relative;background:#FBF8F4;color:#15181E}
.abs{position:absolute}
.dots{position:absolute;left:0;bottom:0;width:1200px;-webkit-mask-image:linear-gradient(90deg,transparent 0,transparent 46%,#000 72%);mask-image:linear-gradient(90deg,transparent 0,transparent 46%,#000 72%)}
.logo{position:absolute;left:64px;top:60px;width:176px}
h1{position:absolute;left:64px;top:148px;width:552px;font-weight:600;font-size:56px;line-height:64px;letter-spacing:0}
h1 em{font-style:normal;color:#D73E33}
.panel{position:absolute;left:648px;top:40px;width:512px;height:320px;border-radius:24px;overflow:hidden}
.blush{background:#FFEBEB}
.flame{background:linear-gradient(135deg,#FF787A 0%,#FFEBEB 100%)}
.snip{position:absolute;filter:drop-shadow(0 8px 24px rgba(21,24,30,.08))}"""
FONT = '<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&display=swap" rel="stylesheet">'
def star(x, y, w, kind="star4_white"): return f'<img class=abs src="a/{kind}.svg" style="left:{x}px;top:{y}px;width:{w}px">'
def page(name, headline, panel, panel_cls="flame"):
    html = (f"<!doctype html><html><head><meta charset=utf-8>{FONT}<style>{CSS}</style></head><body>"
            f'<img class=dots src="a/dots.svg"><img class=logo src="a/logo_full.svg"><h1>{headline}</h1>'
            f'<div class="panel {panel_cls}">{panel}</div></body></html>')
    open(os.path.join(D, name + ".html"), "w").write(html)

# W0 demo booked: Alfie taking a call, chat + info bubbles (event-banner family cues)
page("b_w0_demo", "Let's make your<br>demo <em>count</em>",
     '<img class=snip src="a/sn_chat.svg" style="left:300px;top:40px;width:176px">'
     '<img class=snip src="a/sn_info.svg" style="left:316px;top:196px;width:160px">'
     '<img class=abs src="a/pose-taking-a-call.png" style="left:24px;top:84px;width:300px">'
     + star(56, 40, 40) + star(236, 20, 24) + star(20, 176, 28))

# W1 SQL: the three agents, whole faces inside the panel, cut at the legs
page("b_w1_sql", "One platform for<br>every <em>location</em>",
     '<img class=abs src="a/group_standing.png" style="left:20px;top:146px;width:472px">'
     + star(64, 64, 40) + star(236, 36, 24) + star(416, 80, 32))

# W2 SAL: Alfie holding a star, rating + donut snippets on a coral halo
page("b_w2_sal", "Every review<br>in <em>one place</em>",
     '<img class=abs src="a/halo_coral.svg" style="left:44px;top:48px;width:300px;opacity:.9">'
     '<img class=snip src="a/sn_rating.svg" style="left:300px;top:52px;width:176px">'
     '<img class=snip src="a/sn_donut.svg" style="left:372px;top:200px;width:104px">'
     '<img class=abs src="a/pose-holding-a-star.png" style="left:56px;top:96px;width:280px">'
     + star(36, 48, 24, "star4_solid") + star(320, 132, 28, "star4_solid") + star(20, 196, 40, "star4_solid"), "blush")

# W3 SQO: Rockie studying the numbers, bar chart for the committee case
page("b_w3_sqo", "The case for your<br>whole <em>team</em>",
     '<img class=snip src="a/sn_bar.svg" style="left:300px;top:44px;width:172px">'
     '<img class=abs src="a/rockie_study.png" style="left:64px;top:56px;width:228px">'
     + star(28, 56, 32) + star(300, 220, 40) + star(420, 196, 24))
# W2 A2 tour: Alfie answering on a tablet, chat + rating snippets on a coral halo (links to the Alfie page)
page("b_w2_agents", "Agents that do<br>the <em>work</em>",
     '<img class=abs src="a/halo_coral.svg" style="left:48px;top:44px;width:288px;opacity:.9">'
     '<img class=snip src="a/sn_chat.svg" style="left:316px;top:48px;width:176px">'
     '<img class=snip src="a/sn_rating.svg" style="left:332px;top:196px;width:160px">'
     '<img class=abs src="a/alfie_tablet.png" style="left:52px;top:84px;width:280px">'
     + star(20, 40, 40, "star4_solid") + star(264, 20, 24, "star4_solid") + star(24, 228, 32, "star4_solid"), "blush")
print("ok")
