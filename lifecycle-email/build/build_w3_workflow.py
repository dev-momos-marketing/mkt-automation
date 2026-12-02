"""W3 · SQO committee drip graph. Usage: python3 build_w3_workflow.py out.json
Reuses the helpers (statement, Lexical, node builders) from build_w1_workflow.py."""
import json, sys
src = open(__file__.replace("build_w3_workflow.py", "build_w1_workflow.py")).read().split("LATER = ")[0]
exec(src)  # defines field ids, L/A/C/T/var/opp/comp/stmt/eq/anyof, lex/liq, n/e/chain/task/wait/window, nodes, edges

OPP_SQO_DATE = "60ba09d2-4395-405a-87b5-c377a63bde91"   # Opportunity Date_Reached_SQO__c
OPP_LOST_DATE = "f317117e-2d18-493d-bbad-8110f155bd49"  # Opportunity ClosedLostDate__c
PERSONA = "476a8d9d-e41d-41a4-afd2-f3a8c5eee932"        # Contact persona
E3 = {"ops1": "acdb35d5-273a-45db-bc7b-fbc8cc51d966", "ops2": "79a3b789-953e-4969-ac8a-78a56d157a34",
      "cx1": "c0522323-8635-4104-ac43-2f274b6e8dd8", "cx2": "4d57c23b-2f75-4cd6-a702-f24c6e46dc14",
      "exec1": "c1b7e561-c97b-43c8-bb9f-67b7f3119b40", "exec2": "b6ba4d93-1079-4eca-9001-650ec3869f74",
      "mkt1": "8a1434c2-7b0b-433d-8cfd-fc61130b2646", "mkt2": "5a6ef34c-ec39-42f4-b5e2-7997f41f217f",
      "gen1": "fcf3c27b-27b6-491a-ab11-9a3c18fac67e", "gen2": "d5eacbfd-f650-44f9-9962-bd7acf3695c2",
      "ref": "2b0cc478-02f8-48c7-9b02-e538cee2b7f2"}
LATER = ["Trial", "Proposal", "Negotiation", "Billing", "Closed Won"]
OPEN = ("SQO", "Value Identified")

def same_opp(*cmps):  # several conditions on one opportunity
    return {"version": V, "type": "COMPANY", "company": {"where": {"version": V, "type": "OPPORTUNITY",
            "opportunity": {"where": L("AND", *cmps)}}}}

trigger = {"type": "CRITERIA", "reenrollmentPolicy": "ALWAYS",
  "condition": stmt([same_opp(var(OPP_STAGE, anyof(*OPEN)), var(OPP_SQO_DATE, L("GREATER_THAN", A("value"), T("DAY", 3))))]),
  "exitCondition": stmt([opp(OPP_STAGE, anyof(*LATER))],
                        [{"version": V, "type": "CONTACT", "contact": {"where": L("AND", L("EQUALS", A("subscriptionStatus"), C("UNSUBSCRIBED")))}}])}
n("trigger", "TRIGGER", trigger)
n("set-stage", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STAGE, "overwriteVariable": True, "value": "SQO"}, "LC Stage = SQO")
n("clear-stall", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STALL, "overwriteVariable": True, "clear": True}, "Clear stall reason")

# D1 persona kits
wait("wait-1", 1)
task("task-kits", lex("Send persona kits to the committee: ", CO),
     lex("Ops, CX, IT and Finance each get the case for their role. Check every committee member is a contact role on the opportunity with a persona set."),
     "Task: persona kits")
chain("trigger", "set-stage", "clear-stall", "wait-1", "task-kits")

PERSONAS = [("ops", "Operations", "Ops"), ("cx", "Customer Service", "CX"),
            ("exec", "C-Level", "Exec"), ("mkt", "Marketing", "Mkt")]
def persona_split(tag, n_, prev):
    """IF_ELSE on persona sending the n_-th email of each track; returns the JOIN id."""
    w = f"win-{tag}"; window(w); e(prev, w)
    iff = f"if-{tag}"
    n(iff, "IF_ELSE", {"defaultNodeId": f"b-{tag}-gen", "branches": [
        {"nodeId": f"b-{tag}-{k}", "statement": stmt([var(PERSONA, eq(v))])} for k, v, _ in PERSONAS]}, "Contact persona")
    e(w, iff)
    j = f"join-{tag}"; n(j, "JOIN", {"conditionNodeId": iff})
    for k, v, short in PERSONAS + [("gen", None, "Gen")]:
        b = f"b-{tag}-{k}"
        n(b, "BRANCH", {}, v) if v else n(b, "BRANCH", {})
        s = f"{tag}-{k}"; n(s, "SEND_EMAIL", {"emailId": E3[f"{k}{n_}"]}, f"Q-{short}-{n_}")
        e(iff, b); chain(b, s, j)
    return j

wait("wait-2", 1); e("task-kits", "wait-2")
j1 = persona_split("d2", 1, "wait-2")
# D3 IT one-pager, D7 sandbox
wait("wait-3", 1)
task("task-it", lex("Security + POS one-pager to the IT contact: ", CO),
     lex("Send the security overview and POS integration one-pager to IT at ", CO, ". No IT contact yet? Ask the champion who signs off on integrations."),
     "Task: IT one-pager")
wait("wait-7", 4)
task("task-sandbox", lex("Share Momos Demo sandbox access with the champion: ", NAME, " ", LNAME),
     lex("Give the champion at ", CO, " sandbox access so the committee can try it before Trial."),
     "Task: sandbox access")
wait("wait-9", 2)
chain(j1, "wait-3", "task-it", "wait-7", "task-sandbox", "wait-9")
j2 = persona_split("d9", 2, "wait-9")

# D16 reference email to everyone
wait("wait-16", 7); window("win-ref")
n("ref", "SEND_EMAIL", {"emailId": E3["ref"]}, "Q-Ref · Hear it from a customer")
chain(j2, "wait-16", "win-ref", "ref")

# D16 -> D45: Closed Lost, or 45 days since SQO with no stage move (exit catches moves forward)
lost = same_opp(var(OPP_STAGE, eq("Closed Lost")), var(OPP_LOST_DATE, L("GREATER_THAN", A("value"), T("DAY", 46))))
stale = same_opp(var(OPP_STAGE, anyof(*OPEN)), var(OPP_SQO_DATE, L("LESS_THAN", A("value"), T("DAY", 45))))
n("wfc-outcome", "WAIT_FOR_CONDITION", {"condition": stmt([lost], [stale])}, "Wait: Closed Lost or 45 days in SQO")
n("if-lost", "IF_ELSE", {"defaultNodeId": "b-stale", "branches": [{"nodeId": "b-lost", "statement": stmt([lost])}]}, "Closed Lost?")
n("b-lost", "BRANCH", {}, "Closed Lost"); n("b-stale", "BRANCH", {})
n("stall-lost", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STALL, "overwriteVariable": True, "value": "Closed Lost"}, "Stall = Closed Lost")
n("stall-stale", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STALL, "overwriteVariable": True, "value": "No stage move in 45 days"}, "Stall = No stage move in 45 days")
n("set-stage-stall", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STAGE, "overwriteVariable": True, "value": "Stalled"}, "LC Stage = Stalled")
n("slack-stale", "SEND_SLACK_MESSAGE", {**SLACK, "message": liq("🟠 SQO stalled 45 days: ", "{{ contact.first_name }} {{ contact.last_name }}", ", ", "{{ company.company_name | default: 'no company' }}", ". Owner ", OWNER, ". No move to Trial.")}, "Slack: SQO stalled")
chain("ref", "wfc-outcome", "if-lost")
e("if-lost", "b-lost"); e("if-lost", "b-stale")
chain("b-lost", "stall-lost")
chain("b-stale", "stall-stale", "set-stage-stall", "slack-stale")

json.dump({"name": "[LC27] W3 · SQO", "nodes": nodes, "edges": edges}, open(sys.argv[1], "w"))
print(len(nodes), "nodes", len(edges), "edges")
