# Builds the alternatives banner HTML for one tool: python3 build.py <name>
import sys, pathlib, base64
S = pathlib.Path(__file__).parent
name = sys.argv[1]; slot = sys.argv[2] if len(sys.argv) > 2 else ""; industry = sys.argv[3] if len(sys.argv) > 3 else ""
gear = (S/"assets/gear.d").read_text(); star = (S/"assets/star.d").read_text()
mfile = S/f"logos/{name}.mark.svg"
def mark_svg():
    # fit the mark in a box centred on the circle (600,324): 72px square, or up to 124px wide for wordmarks
    if mfile.exists():
        m = mfile.read_text(); vb = [float(v) for v in m.split('viewBox="')[1].split('"')[0].split()]
        inner = m.split('>',1)[1].rsplit('</svg>',1)[0]; ratio = vb[2]/vb[3]
    else:
        from PIL import Image
        png = S/f"logos/{name}.mark.png"; w,h = Image.open(png).size; ratio = w/h
        inner = None
    # per-logo size tweaks so each reads at about the same weight in the circle
    scale = {'repugen': 1.22, 'dealerrater': 1.3, 'chatmeter': 1.2, 'reviewtrackers': 1.2, 'yext': 1.35, 'smg': 1.3, 'medallia': 1.15, 'rinsed': 1.1, 'tattle': 1.3, 'marqii': 1.2}.get(name, 1.0)
    bw, bh = (124, 124/ratio) if ratio > 1.8 else ((72*ratio, 72) if ratio < 1 else (72, 72/ratio))
    bw, bh = bw*scale, bh*scale
    x, y = 600 - bw/2, 324 - bh/2
    if inner is None:
        b64 = base64.b64encode(png.read_bytes()).decode()
        return f'<image href="data:image/png;base64,{b64}" x="{x:.1f}" y="{y:.1f}" width="{bw:.1f}" height="{bh:.1f}"/>'
    return f'<svg x="{x:.1f}" y="{y:.1f}" width="{bw:.1f}" height="{bh:.1f}" viewBox="{' '.join(str(v) for v in vb)}">{inner}</svg>'
chatdots = (S/"assets/chat-dots.inner").read_text()
chat = base64.b64encode((S/"assets/item-typing-bubble-dark.png").read_bytes()).decode()
red_item = (f'<svg x="134" y="418" width="104" height="104" viewBox="0 0 24 24" style="color:#D73E33">{(S/f"assets/icon-{industry}.inner").read_text()}</svg>' if industry
            else f'<g transform="translate(128 420) scale(4.2)"><path d="{gear}" fill="#D73E33" fill-rule="evenodd"/></g>')
INK, RED, CORAL = "#15181E", "#D73E33", "#FF787A"
def arrow(x, y, d):  # chevron arrowhead at (x,y) pointing left (-1) or right (1)
    return f'M {x-22*d} {y-22} L {x} {y} L {x-22*d} {y+22}'
paths = [
  # coral: up from the bottom, turns left near the top
  (CORAL, "M 372 640 L 372 140 Q 372 112 344 112 L 150 112", arrow(150,112,-1)),
  # ink: up, turns left in the middle
  (INK,   "M 468 640 L 468 382 Q 468 350 436 350 L 96 350", arrow(96,350,-1)),
  # ink: up, steps right twice
  (INK,   "M 614 640 L 614 490 Q 614 462 642 462 L 752 462 Q 784 462 784 430 L 784 316 Q 784 286 814 286 L 1070 286", arrow(1070,286,1)),
  # red: up, turns right low down
  (RED,   "M 536 640 L 536 552 Q 536 526 562 526 L 1040 526", arrow(1040,526,1)),
]
strokes = "\n".join(f'<path d="{p}" /><path d="{a}" />'.replace("<path", f'<path stroke="{c}"') for c,p,a in paths)
stars = "".join(f'<g transform="translate({690+i*46} 133) scale(1.5)"><path d="{star}" fill="{RED}"/></g>' for i in range(5))
html = f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{{margin:0;padding:0}} html,body{{width:1200px;height:628px;background:#FBF8F4;overflow:hidden}}
</style></head><body>
<svg width="1200" height="628" viewBox="0 0 1200 628" xmlns="http://www.w3.org/2000/svg">
<defs>
  <filter id="crayon" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="4.2" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="7" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.6 2.25" result="holes"/>
    <feComposite in="d" in2="holes" operator="in"/>
  </filter>
  <filter id="crayon-soft" x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed="5" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.6 2.25" result="holes"/>
    <feComposite in="SourceGraphic" in2="holes" operator="in"/>
  </filter>
</defs>
<g fill="none" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" filter="url(#crayon)">
{strokes}
</g>
<!-- outline gear (icon set, stroked) and solid red gear -->
<g filter="url(#crayon-soft)"><g transform="translate(248 144) scale(3.9)"><path d="{gear}" fill="none" stroke="{INK}" stroke-width="1.5" stroke-linejoin="round"/></g></g>
{red_item}
<!-- star rating bubble, hand-drawn outline -->
<g filter="url(#crayon)"><path d="M 686 116 Q 666 116 666 136 L 666 166 Q 666 186 686 186 L 700 186 L 708 210 L 724 186 L 920 186 Q 940 186 940 166 L 940 136 Q 940 116 920 116 Z" fill="none" stroke="{INK}" stroke-width="5.5" stroke-linejoin="round"/></g>
{stars}
<!-- dark chat bubble (design system) -->
<svg x="842" y="356" width="150" height="150" viewBox="0 0 24 24" style="color:{INK}">{chatdots}</svg>
<!-- tool mark in the ink circle -->
<circle cx="600" cy="324" r="88" fill="{INK}"/>
{mark_svg()}
</svg></body></html>'''
(S/f".page-{slot or name}.html").write_text(html)
