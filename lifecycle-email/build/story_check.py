"""Check that no contact sees the same customer story twice across W0 -> W1 -> W2 -> W3.

A "story asset" is a customer photo, an outcome number (95%, 1,200+, $2M+, 1 hour...) or a
customer quote. Location counts ("120+ locations") don't count. The script walks every path
(company size x persona), plus a size change mid-journey, and fails if any story asset shows
up in two emails on one path.

Usage: python3 story_check.py <dir with w0/ w1/ w2/ w3/ JSON from gen_w*_emails.py>
"""
import json, os, re, sys
from itertools import product

D = sys.argv[1]
SIZES = ["smb", "mid", "ent", "other"]
PERSONAS = ["ops", "cx", "exec", "mkt", "gen"]
BRANDS = {"Caribou Coffee", "Lee's Famous Recipe Chicken", "Papa Murphy's", "Just Salad", "Condado Tacos", "Potbelly"}
NUM = re.compile(r"(\$?\d[\d,]*(?:\.\d+)?(?:%|\+|M\+)|\b\d+ (?:hours?|days?)\b)(?! locations)")


def load(w, k):
    return json.load(open(os.path.join(D, w, k + ".json")))


def texts(node):
    if isinstance(node, dict):
        if node.get("type") == "text" and isinstance(node.get("text"), str):
            yield node["text"]
        for v in node.values():
            yield from texts(v)
    elif isinstance(node, list):
        for v in node:
            yield from texts(v)


def assets(data):
    out = set()
    for c in data["components"]:
        if c.get("type") == "image" and c.get("data", {}).get("alt") in BRANDS:
            out.add("photo:" + c["data"]["alt"])
    body = " ".join(texts(data))
    for m in NUM.finditer(body):
        out.add("number:" + m.group(1))
    for q in re.findall(r"“([^”]{30,})”", body):
        out.add("quote:" + q[:40])
    return out


def path(size, persona, size_w3=None):
    s3 = size_w3 or size
    return [("w0", "d1"), ("w0", "d2"), ("w0", "d3"),
            ("w1", f"s1_{size}"), ("w1", "s2"), ("w1", "s3"),
            ("w2", "a1"), ("w2", "a2"), ("w2", f"a3_{size}"),
            ("w3", f"{persona}1"), ("w3", f"{persona}2"), ("w3", "ref" if s3 == "other" else f"ref_{s3}")]


def missing(w, k):
    return not os.path.exists(os.path.join(D, w, k + ".json"))


fails = 0
cases = [(s, p, None) for s, p in product(SIZES, PERSONAS)]
cases += [(s, p, s2) for s, s2 in product(SIZES, SIZES) if s != s2 for p in ["gen"]]  # size changes before W3
for size, persona, s3 in cases:
    seen = {}
    for w, k in path(size, persona, s3):
        if missing(w, k):  # e.g. no exec persona email -> skip quietly
            continue
        got = assets(load(w, k))
        # W3 D16 fallback (built into the workflow): if the contact already got this story's
        # email, they get the quotes-only "ref" instead.
        if w == "w3" and k.startswith("ref_") and any(a.startswith("photo:") and a in seen for a in got):
            k = "ref"; got = assets(load(w, k))
        for a in got:
            if a in seen:
                fails += 1
                label = f"{size}/{persona}" + (f" (size -> {s3} at SQO)" if s3 else "")
                print(f"REPEAT  {label}: {a}  in {seen[a]} and {w}/{k}")
            else:
                seen[a] = f"{w}/{k}"
print("PASS: no story repeats on any path" if not fails else f"FAIL: {fails} repeats")
sys.exit(1 if fails else 0)
