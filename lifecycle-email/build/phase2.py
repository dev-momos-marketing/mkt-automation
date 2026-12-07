"""Phase 2 rules on the LC27 sales graphs (run after the build_w*_workflow.py scripts).
Usage: python3 phase2.py <plan dir>   reads w0..w3_graph.json there, writes w0..w3_p2.json

1. 3-day gap: before every send window in W1-W3, wait until the contact has had no LC27 email
   (any of W0-W3) in the last 3 days. W0 is exempt: its emails are tied to the demo date.
2. 90-day no-repeat: right after the trigger, a contact who got any email from this same workflow
   in the last 90 days goes no further. Checked on email sends, not enrolments, so the run that is
   starting never counts itself. W0's old 30-day enrolment guard is replaced by this check."""
import json, sys, os
V = 1
def L(op, *ops): return {"version": V, "type": "LOGICAL", "logical": {"operator": op, "operands": list(ops)}}
def A(n): return {"version": V, "type": "ATTRIBUTE", "attribute": {"name": n}}
def C(v): return {"version": V, "type": "CONSTANT", "constant": {"value": v}}
def T(days): return {"version": V, "type": "TIME", "time": {"type": "RELATIVE", "relative": {"unit": "DAY", "duration": days}}}
def sent(ids, days):
    return {"version": V, "type": "ENGAGEMENT", "engagement": {"type": "EMAIL", "where": L("AND",
        L("EQUALS", A("data.eventType"), C("EMAIL_SEND")),
        L("ANY_OF", A("data.sentEmail.emailId"), *[C(i) for i in ids]),
        L("GREATER_THAN", A("createdAt"), T(days)))}}
def stmt(*ops): return L("OR", L("AND", *ops))

d = sys.argv[1]
G = {k: json.load(open(os.path.join(d, f"{k}_graph.json"))) for k in ("w0", "w1", "w2", "w3")}
ids = lambda g: sorted({x["data"]["emailId"] for x in g["nodes"] if x["type"] == "SEND_EMAIL"})
ALL = sorted({i for g in G.values() for i in ids(g)})

for k, g in G.items():
    nodes, edges = g["nodes"], g["edges"]
    own = ids(g)
    if k == "w0":
        for x in nodes:
            if x["id"] == "if-guard":
                x["data"]["branches"][0]["statement"] = stmt(sent(own, 90)); x["name"] = "Got W0 email in last 90 days?"
            if x["id"] == "b-recent": x["name"] = "W0 email in last 90d"
    else:
        # 90-day guard after the trigger
        first = [e for e in edges if e["fromNodeId"] == "trigger"]
        assert len(first) == 1
        nxt = first[0]["toNodeId"]; edges.remove(first[0])
        nodes[1:1] = [
            {"id": "if-guard", "type": "IF_ELSE", "name": f"Got {k.upper()} email in last 90 days?",
             "data": {"defaultNodeId": "b-fresh", "branches": [{"nodeId": "b-recent", "statement": stmt(sent(own, 90))}]}},
            {"id": "b-recent", "type": "BRANCH", "name": f"{k.upper()} email in last 90d", "data": {}},
            {"id": "b-fresh", "type": "BRANCH", "data": {}}]
        edges += [{"fromNodeId": "trigger", "toNodeId": "if-guard"}, {"fromNodeId": "if-guard", "toNodeId": "b-recent"},
                  {"fromNodeId": "if-guard", "toNodeId": "b-fresh"}, {"fromNodeId": "b-fresh", "toNodeId": nxt}]
        # 3-day gap before each send window
        for w in [x for x in list(nodes) if x["type"] == "WAIT_FOR_WINDOW"]:
            gid = "gap-" + w["id"]
            nodes.insert(nodes.index(w), {"id": gid, "type": "WAIT_FOR_CONDITION", "name": "Wait: no LC27 email in last 3 days",
                                          "data": {"condition": stmt(L("NOT", sent(ALL, 3)))}})
            for e in edges:
                if e["toNodeId"] == w["id"]: e["toNodeId"] = gid
            edges.append({"fromNodeId": gid, "toNodeId": w["id"]})
    json.dump(g, open(os.path.join(d, f"{k}_p2.json"), "w"), separators=(",", ":"), ensure_ascii=False)
    print(k, len(nodes), "nodes", len(edges), "edges", len(own), "own emails")
print("LC27 emails in the gap check:", len(ALL))
