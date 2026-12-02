import os
D = os.path.dirname(os.path.abspath(__file__))
FONT = '<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&display=swap" rel="stylesheet">'
BASE = """
*{margin:0;padding:0;box-sizing:border-box}
body{width:%(w)dpx;height:%(h)dpx;overflow:hidden;font-family:Poppins,sans-serif;position:relative;background:%(bg)s;color:#15181E}
.abs{position:absolute}
.logo{position:absolute;left:60px;top:60px;width:190px}
h1{position:absolute;left:60px;font-weight:600;font-size:56px;line-height:64px;letter-spacing:-0.5px}
.sub{position:absolute;left:60px;font-weight:400;font-size:24px;line-height:32px;color:#4D4D4D}
.panel{position:absolute;border-radius:24px;overflow:hidden}
.dots{position:absolute;left:0;bottom:0;width:1200px;height:330px}
"""

def page(name, body, w=1200, h=400, bg="#FBF8F4", css=""):
    html = f"<!doctype html><html><head><meta charset=utf-8>{FONT}<style>{BASE % dict(w=w, h=h, bg=bg)}{css}</style></head><body>{body}</body></html>"
    open(os.path.join(D, name + ".html"), "w").write(html)

A = "a/"

# 1. Content drop: header 01 style, Rockie studying the data, line graph, coral-blush panel
page("h_content", f"""
<img class=dots src="{A}dots.svg">
<img class=logo src="{A}logo_full.svg">
<h1 style="top:128px">Stories from teams<br>like <span style="color:#D73E33">yours</span></h1>
<div class=sub style="top:272px">How restaurant brands run guest<br>experience across every location</div>
<div class=panel style="left:660px;top:60px;width:480px;height:280px;background:linear-gradient(135deg,#FF787A 0%,#FFEBEB 100%)">
  <img class=abs src="{A}line_momos.svg" style="left:250px;top:30px;width:200px">
  <img class=abs src="{A}rockie_study.png" style="left:56px;top:28px;width:220px">
  <img class=abs src="{A}star_white.svg" style="left:400px;top:206px;width:48px">
  <img class=abs src="{A}star_white.svg" style="left:440px;top:186px;width:20px">
</div>
""")

# 2. Onboarding: header 02 announcement on red, group cheering, flame burst
page("h_onboarding", f"""
<img class=abs src="{A}burst_flame.svg" style="left:820px;top:10px;width:420px;opacity:.55">
<img class=logo src="{A}logo_white.svg">
<h1 style="top:128px;color:#fff">Welcome to<br>Momos</h1>
<div class=sub style="top:272px;color:#FFEBEB">Your agents are ready. Here's<br>how to set up your first week.</div>
<img class=abs src="{A}group_cheer.png" style="left:590px;top:160px;width:620px">
<img class=abs src="{A}star_white.svg" style="left:740px;top:44px;width:56px">
<img class=abs src="{A}star_white.svg" style="left:690px;top:120px;width:28px">
<img class=abs src="{A}star_white.svg" style="left:1110px;top:70px;width:20px">
""", bg="#D73E33")

# 3. Scorecard: Rockie agent layout, olive accents
page("h_scorecard", f"""
<img class=dots src="{A}dots.svg">
<img class=logo src="{A}logo_full.svg">
<h1 style="top:128px">Your week,<br>in <span style="color:#5F7536">numbers</span></h1>
<div class=sub style="top:272px">What Momos handled at your<br>locations, from Rockie</div>
<div class=panel style="left:660px;top:60px;width:480px;height:280px;background:linear-gradient(135deg,#CAD7C0 0%,#F7F9F2 100%)">
  <img class=abs src="{A}line_rockie.svg" style="left:24px;top:40px;width:200px">
  <img class=abs src="{A}rockie_inspect.png" style="left:210px;top:30px;width:230px">
  <img class=abs src="{A}star_rockie_blush.svg" style="left:40px;top:200px;width:44px">
  <img class=abs src="{A}star_rockie_blush.svg" style="left:96px;top:184px;width:20px">
</div>
""")

# 4. Event invite: header 04, Alfie peace sign, blush panel, bar graph fade
page("h_event", f"""
<img class=dots src="{A}dots.svg">
<img class=logo src="{A}logo_full.svg">
<h1 style="top:128px">You're <span style="color:#D73E33">invited</span></h1>
<div class=sub style="top:208px">Join restaurant operators and the<br>Momos team for a live session</div>
<div class=panel style="left:800px;top:60px;width:340px;height:280px;background:#FFEBEB">
  <img class=abs src="{A}bar_momos.svg" style="left:110px;top:70px;width:220px">
  <img class=abs src="{A}alfie_peace.png" style="left:20px;top:40px;width:250px">
  <img class=abs src="{A}star_coral.svg" style="left:270px;top:24px;width:44px">
  <img class=abs src="{A}star_coral.svg" style="left:246px;top:80px;width:20px">
</div>
<img class=abs src="{A}star_solid.svg" style="left:744px;top:96px;width:32px">
""")

# 5. Personal note: trusted-by strip (cream), partner logos at size-m
page("strip_trusted", f"""
<div class=abs style="left:0;top:32px;width:1200px;text-align:center;font-size:24px;font-weight:500;color:#4D4D4D">Restaurant teams that run guest experience on Momos</div>
<div class=abs style="left:60px;top:96px;width:1080px;height:96px;display:flex;align-items:center;justify-content:space-around">
  <img src="{A}p_potbelly.svg" style="height:64px"><img src="{A}p_caribou.svg" style="height:64px"><img src="{A}p_hopdoddy.svg" style="height:64px"><img src="{A}p_papamurphys.svg" style="height:64px">
</div>
""", h=224)

# 6. Agent avatars for onboarding steps (square, cream circle)
for n in ["alfie", "rockie", "rosie"]:
    page(f"av_{n}", f'<img class=abs src="{A}av_{n}.png" style="left:0;top:0;width:240px;height:240px">', w=240, h=240, bg="transparent")

# 6. Personal note: header 01 layout, the three agents standing on a coral-blush panel
page("h_personal", f"""
<img class=dots src="{A}dots.svg">
<img class=logo src="{A}logo_full.svg">
<h1 style="top:128px">Guest experience<br>for every <span style="color:#D73E33">location</span></h1>
<div class=sub style="top:272px">Reviews, guest messages and insights<br>for restaurant brands, in one place</div>
<div class=panel style="left:660px;top:60px;width:480px;height:280px;background:linear-gradient(135deg,#FF787A 0%,#FFEBEB 100%)">
  <img class=abs src="{A}group_standing.png" style="left:-30px;top:44px;width:560px">
  <img class=abs src="{A}star_white.svg" style="left:28px;top:24px;width:44px">
  <img class=abs src="{A}star_white.svg" style="left:84px;top:16px;width:20px">
</div>
""")
