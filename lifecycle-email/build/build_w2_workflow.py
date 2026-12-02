"""W2 · SAL sequence graph. Usage: python3 build_w2_workflow.py out.json
Reuses the helpers (statement, Lexical, node builders) from build_w1_workflow.py."""
import json, sys
src = open(__file__.replace("build_w2_workflow.py", "build_w1_workflow.py")).read().split("LATER = ")[0]
exec(src)  # defines field ids, L/A/C/T/var/opp/comp/stmt/eq/anyof, lex/liq, n/e/chain/task/wait/window, nodes, edges

OPP_SAL_DATE = "114cee58-d31a-4b04-ad2e-281ff6a787da"  # Opportunity Date_Reached_SAL__c
E2 = {"a1": "6d2b9c59-6e30-45af-a3a6-c7b36f48571c", "a2": "6510a7f3-1bab-41d0-854e-913ef9aedbd6",
      "smb": "c7d1b055-6af8-4301-86c4-94c1aeed2198", "mid": "8e2a4419-9f57-4350-ad86-fc8ebb4cf10f",
      "ent": "b315f706-d5ec-4306-a073-4353afcae111", "other": "f01d9f31-b122-4ac3-94d1-85be7500e764"}
LATER = ["SQO", "Trial", "Value Identified", "Proposal", "Negotiation", "Billing", "Closed Won"]

trigger = {"type": "CRITERIA", "reenrollmentPolicy": "ALWAYS",
  "condition": stmt([opp(OPP_STAGE, eq("SAL")), opp(OPP_SAL_DATE, L("GREATER_THAN", A("value"), T("DAY", 3)))]),
  "exitCondition": stmt([opp(OPP_STAGE, anyof(*LATER))],
                        [var(LEAD, anyof("Disqualified", "Nurture / Recycle"))],
                        [{"version": V, "type": "CONTACT", "contact": {"where": L("AND", L("EQUALS", A("subscriptionStatus"), C("UNSUBSCRIBED")))}}])}
n("trigger", "TRIGGER", trigger)
n("set-stage", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STAGE, "overwriteVariable": True, "value": "SAL"}, "LC Stage = SAL")
n("clear-stall", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STALL, "overwriteVariable": True, "clear": True}, "Clear stall reason")

# D0
task("task-recap", lex("Meeting recap + ROI snapshot to ", NAME),
     lex("Recap in their words: problems named, locations, current tools. Attach the ROI snapshot (template in Drive)."),
     "Task: recap + ROI snapshot", "High", 8*HOUR)
# D3 A1
wait("wait-3", 3); window("win-a1"); n("a1", "SEND_EMAIL", {"emailId": E2["a1"]}, "A1 · Surveys, reviews and recovery")
# D5 committee
wait("wait-5", 2)
task("task-committee", lex("Map champion + buying committee: ", CO),
     lex("Add every person as a contact role on the opportunity with a role: Ops, CX, IT, Finance, exec. They get the SQO persona emails."),
     "Task: map buying committee")
# D8 check (replaces the Slack contact-role count: no count field in Conversion)
wait("wait-8", 3)
task("task-roles", lex("Confirm 2+ contact roles on the deal: ", CO),
     lex("If ", CO, " still has one contact on the opportunity, add the committee before SQO."),
     "Task: confirm 2+ contact roles")
# D10 A2
wait("wait-10", 2); window("win-a2"); n("a2", "SEND_EMAIL", {"emailId": E2["a2"]}, "A2 · A quick tour of Momos")
# D12 dinner
wait("wait-12", 2)
task("task-dinner", lex("Conference dinner invite: ", NAME, " ", LNAME),
     lex("Only if a Momos event or dinner is within 60 days in their region. Otherwise close this task."),
     "Task: conference dinner invite")
chain("trigger", "set-stage", "clear-stall", "task-recap", "wait-3", "win-a1", "a1", "wait-5", "task-committee",
      "wait-8", "task-roles", "wait-10", "win-a2", "a2", "wait-12", "task-dinner")

# D17 A3 by segment
wait("wait-17", 5); window("win-a3")
n("if-seg", "IF_ELSE", {"defaultNodeId": "b-other", "branches": [
    {"nodeId": "b-smb", "statement": stmt([comp(SEG, eq("SMB"))])},
    {"nodeId": "b-mid", "statement": stmt([comp(SEG, eq("Mid-Market"))])},
    {"nodeId": "b-ent", "statement": stmt([comp(SEG, anyof("Enterprise", "Mega Enterprise"))])}]}, "Merchant segment")
n("b-smb", "BRANCH", {}, "SMB"); n("b-mid", "BRANCH", {}, "Mid-Market"); n("b-ent", "BRANCH", {}, "Enterprise or Mega"); n("b-other", "BRANCH", {})
n("a3-smb", "SEND_EMAIL", {"emailId": E2["smb"]}, "A3 · Caribou Coffee (SMB)")
n("a3-mid", "SEND_EMAIL", {"emailId": E2["mid"]}, "A3 · Lee's (Mid-Market)")
n("a3-ent", "SEND_EMAIL", {"emailId": E2["ent"]}, "A3 · Potbelly (Enterprise)")
n("a3-other", "SEND_EMAIL", {"emailId": E2["other"]}, "A3 · Roundup (unclassified)")
n("join-seg", "JOIN", {"conditionNodeId": "if-seg"})
chain("task-dinner", "wait-17", "win-a3", "if-seg")
for k in ("smb", "mid", "ent", "other"): e("if-seg", f"b-{k}"); chain(f"b-{k}", f"a3-{k}", "join-seg")

# D30 stall
wait("wait-30", 13)
n("set-stall", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STALL, "overwriteVariable": True, "value": "No next step in 30 days"}, "Stall = No next step in 30 days")
n("set-stage-stall", "UPDATE_VARIABLE", {"updateVariableSchemaId": LC_STAGE, "overwriteVariable": True, "value": "Stalled"}, "LC Stage = Stalled")
n("slack-stall", "SEND_SLACK_MESSAGE", {**SLACK, "message": liq("🟠 SAL stalled 30 days: ", "{{ contact.first_name }} {{ contact.last_name }}", ", ", "{{ company.company_name | default: 'no company' }}", ". Owner ", OWNER, ". No SQO yet.")}, "Slack: SAL stalled")
chain("join-seg", "wait-30", "set-stall", "set-stage-stall", "slack-stall")

json.dump({"name": "[LC27] W2 · SAL", "nodes": nodes, "edges": edges}, open(sys.argv[1], "w"))
print(len(nodes), "nodes", len(edges), "edges")
