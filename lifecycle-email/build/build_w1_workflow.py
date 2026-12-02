"""W1 · SQL sequence graph. Usage: python3 build_w1_workflow.py out.json [company-operand-style]"""
import json, sys
V=1
LEAD="fe7e3044-1383-4c00-ba5b-fbe27b335bce"; OPP_STAGE="22cd35c3-b030-4e22-94c3-6a637609722b"
OPP_SQL_DATE="5e512100-9119-4ba7-8668-927c415e782f"; CON_SQL_DATE="aeab9d8e-0ea8-4951-b071-78663da65a44"
SEG="bf7037a3-9320-4994-81b0-25b824f78528"
LC_STAGE="2dd0e91a-8b5a-45d1-ab10-e7f1ebe6474b"; LC_STALL="3af78b0c-4011-49be-ab3f-6554203c0cd5"
FIRST="64a3ce3b-d6b3-4c5e-98f3-e92604d83547"; LAST="05c95b84-1027-4aeb-8238-4ec06694da2f"; COMPANY="5f7e0ba6-7a4e-483b-b619-75675b06ec48"
W0="f344f967-8d8e-46b2-a103-d349ebb64efb"
E={"smb":"d49e89d0-8cff-4a07-a8a0-b2540e55f324","mid":"8f188266-26c0-4912-a3d2-d7bdc6065614","ent":"e77aebf8-8274-4947-ba74-aedbbf9377a1",
   "other":"96d60c77-9a3b-4e9b-9750-c80cd8f402d3","s2":"c9af78d3-a70d-439f-ad3c-c3c338d20db5","s3":"da71d4cf-3173-4740-862b-200afb27c054"}
SLACK={"workspaceId":"T01EKU6SKT9","channelId":"C041HCUBV3K"}
DAY=86400000000000; HOUR=3600000000000
STYLE = sys.argv[2] if len(sys.argv)>2 else "direct"

def L(op,*ops,**kw): d={"operator":op,"operands":list(ops)}; d.update(kw); return {"version":V,"type":"LOGICAL","logical":d}
def A(n): return {"version":V,"type":"ATTRIBUTE","attribute":{"name":n}}
def C(v): return {"version":V,"type":"CONSTANT","constant":{"value":v}}
def T(unit,dur): return {"version":V,"type":"TIME","time":{"type":"RELATIVE","relative":{"unit":unit,"duration":dur}}}
def var(fid, cmp): return {"version":V,"type":"VARIABLE","variable":{"variableSchemaId":fid,"where":L("AND",cmp)}}
def opp(fid, cmp): return {"version":V,"type":"COMPANY","company":{"where":{"version":V,"type":"OPPORTUNITY","opportunity":{"where":L("AND",var(fid,cmp))}}}}
def comp(fid, cmp):
    if STYLE=="and": return {"version":V,"type":"COMPANY","company":{"where":L("AND",var(fid,cmp))}}
    return {"version":V,"type":"COMPANY","company":{"where":var(fid,cmp)}}
def stmt(*groups): return L("OR",*[L("AND",*g) for g in groups])
eq=lambda v: L("EQUALS",A("value"),C(v))
anyof=lambda *v: L("ANY_OF",A("value"),*[C(x) for x in v])

def lex(*parts):
    kids=[]
    for p in parts:
        if isinstance(p,tuple): kids.append({"type":"variable","variableId":p[0],"fallback":p[1],"version":1})
        elif p=="\n": kids.append({"type":"linebreak","version":1})
        else: kids.append({"type":"text","text":p,"format":0,"style":"","detail":0,"mode":"normal","version":1})
    return {"root":{"type":"root","format":"","indent":0,"version":1,"direction":None,"children":[{"type":"paragraph","format":"","indent":0,"version":1,"direction":None,"textStyle":"","textFormat":0,"children":kids}]}}
def liq(*parts):
    kids=[{"type":"liquid","value":p,"version":1} if p.startswith("{") else {"type":"text","text":p,"format":0,"version":1} for p in parts]
    return {"root":{"type":"root","format":"","indent":0,"version":1,"direction":None,"children":[{"type":"paragraph","format":"","indent":0,"version":1,"direction":None,"textStyle":"","textFormat":0,"children":kids}]}}
NAME=(FIRST,""); LNAME=(LAST,""); CO=(COMPANY,"(no company)")
OWNER="{{ contact.owner.Name | default: 'unassigned' }}"

nodes=[]; edges=[]
def n(id,type,data,name=None):
    d={"id":id,"type":type,"data":data}
    if name: d["name"]=name
    nodes.append(d); return id
def e(a,b): edges.append({"fromNodeId":a,"toNodeId":b})
def chain(*ids):
    for a,b in zip(ids,ids[1:]): e(a,b)
def task(id, subj, desc, name, prio="Normal", due=1*DAY):
    return n(id,"CREATE_SALESFORCE_TASK",{"subject":subj,"description":desc,"priority":prio,"status":"Not Started","dueIn":due,"remind":False,"assignToContactOwner":True},name)
def wait(id, days): return n(id,"WAIT",{"duration":days*DAY},f"Wait {days} day{'s' if days>1 else ''}")
def window(id): return n(id,"WAIT_FOR_WINDOW",{"days":{str(i):(1<=i<=4) for i in range(7)},"start":9*HOUR,"end":11*HOUR,"timeZoneType":"RECIPIENT","timeZone":"America/Los_Angeles"},"Window Mon-Thu 9-11am recipient time")
came_w0 = {"version":V,"type":"ENGAGEMENT","engagement":{"type":"AUTOMATION","where":L("AND",
            L("EQUALS",A("data.automationId"),C(W0)), L("GREATER_THAN",A("createdAt"),T("DAY",30)))}}

LATER = ["SAL","SQO","Trial","Value Identified","Proposal","Negotiation","Billing","Closed Won"]
trigger = {"type":"CRITERIA","reenrollmentPolicy":"ALWAYS",
  "condition": stmt([opp(OPP_STAGE, eq("SQL")), opp(OPP_SQL_DATE, L("GREATER_THAN",A("value"),T("DAY",3)))],
                    [var(CON_SQL_DATE, L("GREATER_THAN",A("value"),T("DAY",3)))]),
  "exitCondition": stmt([opp(OPP_STAGE, anyof(*LATER))],
                        [var(LEAD, anyof("Disqualified","Nurture / Recycle"))],
                        [{"version":V,"type":"CONTACT","contact":{"where":L("AND",L("EQUALS",A("subscriptionStatus"),C("UNSUBSCRIBED")))}}])}
n("trigger","TRIGGER",trigger)
n("set-stage","UPDATE_VARIABLE",{"updateVariableSchemaId":LC_STAGE,"overwriteVariable":True,"value":"SQL"},"LC Stage = SQL")
n("clear-stall","UPDATE_VARIABLE",{"updateVariableSchemaId":LC_STALL,"overwriteVariable":True,"clear":True},"Clear stall reason")
chain("trigger","set-stage","clear-stall")

# D0-D2: path by source
n("if-src","IF_ELSE",{"defaultNodeId":"b-direct","branches":[{"nodeId":"b-w0","statement":stmt([came_w0])}]},"Came through W0 (30d)?")
n("b-w0","BRANCH",{},"Came through W0"); n("b-direct","BRANCH",{})
e("clear-stall","if-src"); e("if-src","b-w0"); e("if-src","b-direct")
task("task-recap", lex("Post-demo recap to ",NAME," within 24h"),
     lex("From your inbox: their 3 problems in their words, what you showed, the next step with a date. Attach the review teardown from your prep."),
     "Task: post-demo recap", "High", 8*HOUR)
wait("wait-w0-2", 2)
chain("b-w0","task-recap","wait-w0-2")
wait("wait-d-1", 1)
task("task-intro", lex("Personal intro + call: ",NAME," ",LNAME," (",CO,")"),
     lex("Why you, why now, one question. Then call. Script: momos.com/sales/sql-d1."),
     "Task: personal intro + call", "High", 8*HOUR)
wait("wait-d-1b", 1)
chain("b-direct","wait-d-1","task-intro","wait-d-1b")
n("join-src","JOIN",{"conditionNodeId":"if-src"}); e("wait-w0-2","join-src"); e("wait-d-1b","join-src")

# D2: S1 by segment
window("win-s1")
n("if-seg","IF_ELSE",{"defaultNodeId":"b-other","branches":[
    {"nodeId":"b-smb","statement":stmt([comp(SEG, eq("SMB"))])},
    {"nodeId":"b-mid","statement":stmt([comp(SEG, eq("Mid-Market"))])},
    {"nodeId":"b-ent","statement":stmt([comp(SEG, anyof("Enterprise","Mega Enterprise"))])}]},"Merchant segment")
n("b-smb","BRANCH",{},"SMB"); n("b-mid","BRANCH",{},"Mid-Market"); n("b-ent","BRANCH",{},"Enterprise or Mega"); n("b-other","BRANCH",{})
n("s1-smb","SEND_EMAIL",{"emailId":E["smb"]},"S1 · Condado Tacos (SMB)")
n("s1-mid","SEND_EMAIL",{"emailId":E["mid"]},"S1 · Just Salad (Mid-Market)")
n("s1-ent","SEND_EMAIL",{"emailId":E["ent"]},"S1 · Papa Murphy's (Enterprise)")
n("s1-other","SEND_EMAIL",{"emailId":E["other"]},"S1 · Roundup (unclassified)")
n("join-seg","JOIN",{"conditionNodeId":"if-seg"})
chain("join-src","win-s1","if-seg")
for k in ("smb","mid","ent","other"): e("if-seg",f"b-{k}"); chain(f"b-{k}",f"s1-{k}","join-seg")

# D4: LinkedIn task (direct path only)
wait("wait-4", 2)
n("if-src2","IF_ELSE",{"defaultNodeId":"b-direct2","branches":[{"nodeId":"b-w02","statement":stmt([came_w0])}]},"Came through W0 (30d)?")
n("b-w02","BRANCH",{},"Came through W0"); n("b-direct2","BRANCH",{})
task("task-li", lex("LinkedIn connect + review teardown: ",NAME," ",LNAME),
     lex("Connect on LinkedIn with a one-line note, and send the review teardown for 3 of ",CO,"'s locations."),
     "Task: LinkedIn + teardown")
n("join-src2","JOIN",{"conditionNodeId":"if-src2"})
chain("join-seg","wait-4","if-src2"); e("if-src2","b-w02"); e("if-src2","b-direct2")
chain("b-direct2","task-li","join-src2"); e("b-w02","join-src2")

# D7-D14
wait("wait-7",3); window("win-s2"); n("s2","SEND_EMAIL",{"emailId":E["s2"]},"S2 · Two agents, 60 seconds")
wait("wait-10",3)
task("task-fu", lex("Follow-up call: ",NAME," ",LNAME," (",CO,")"),
     lex("Follow-up call: confirm next step and who else should be involved."), "Task: follow-up call")
wait("wait-12",2); window("win-s3"); n("s3","SEND_EMAIL",{"emailId":E["s3"]},"S3 · Who else is running Momos")
wait("wait-14",2)
task("task-close", lex("Close-the-loop email: ",NAME," ",LNAME),
     lex("Short and honest: we'll stop following up, here's the one link to come back to."), "Task: close-the-loop email")
wait("wait-21",7)
n("set-stall","UPDATE_VARIABLE",{"updateVariableSchemaId":LC_STALL,"overwriteVariable":True,"value":"No next step by D21"},"Stall = No next step by D21")
n("set-stage-stall","UPDATE_VARIABLE",{"updateVariableSchemaId":LC_STAGE,"overwriteVariable":True,"value":"Stalled"},"LC Stage = Stalled")
n("slack-stall","SEND_SLACK_MESSAGE",{**SLACK,"message":liq("🟠 SQL stalled 21 days: ","{{ contact.first_name }} {{ contact.last_name }}",", ","{{ company.company_name | default: 'no company' }}",". Owner ",OWNER,". Moving to nurture (W8).")},"Slack: SQL stalled")
chain("join-src2","wait-7","win-s2","s2","wait-10","task-fu","wait-12","win-s3","s3","wait-14","task-close","wait-21","set-stall","set-stage-stall","slack-stall")

json.dump({"name":"[LC27] W1 · SQL","nodes":nodes,"edges":edges},open(sys.argv[1],"w"))
print(len(nodes),"nodes",len(edges),"edges")
