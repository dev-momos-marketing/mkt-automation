import json, sys
V=1
DEMO_DATE_C="3b744ae5-d69a-4cd6-bcd4-3a163ab5f3ee"; LEAD="fe7e3044-1383-4c00-ba5b-fbe27b335bce"
OPP_STAGE="22cd35c3-b030-4e22-94c3-6a637609722b"; OPP_DEMO="82535cf0-0889-4d31-b58c-d8e14d77fa85"
LC_STAGE="2dd0e91a-8b5a-45d1-ab10-e7f1ebe6474b"; LC_STALL="3af78b0c-4011-49be-ab3f-6554203c0cd5"
FIRST="64a3ce3b-d6b3-4c5e-98f3-e92604d83547"; LAST="05c95b84-1027-4aeb-8238-4ec06694da2f"; COMPANY="5f7e0ba6-7a4e-483b-b619-75675b06ec48"
D1,D2,D3="1f709071-a066-4ba4-93cd-6d4eec9398b1","767478a6-e1d9-499d-91e5-5eb66f09877a","cdb53350-cb27-42f2-a9f9-16c10d2350a3"
D2B="fac19a13-2b72-4660-bd71-060cbe84fa5f"
SLACK={"workspaceId":"T01EKU6SKT9","channelId":"C041HCUBV3K"}
DAY=86400000000000; HOUR=3600000000000
SELF = sys.argv[1] if len(sys.argv)>1 else None

def L(op,*ops,**kw): d={"operator":op,"operands":list(ops)}; d.update(kw); return {"version":V,"type":"LOGICAL","logical":d}
def A(n): return {"version":V,"type":"ATTRIBUTE","attribute":{"name":n}}
def C(v): return {"version":V,"type":"CONSTANT","constant":{"value":v}}
def T(unit,dur): return {"version":V,"type":"TIME","time":{"type":"RELATIVE","relative":{"unit":unit,"duration":dur}}}
def var(fid, cmp): return {"version":V,"type":"VARIABLE","variable":{"variableSchemaId":fid,"where":L("AND",cmp)}}
def NOT(x): return L("NOT",x)
def opp(fid, cmp): return {"version":V,"type":"COMPANY","company":{"where":{"version":V,"type":"OPPORTUNITY","opportunity":{"where":L("AND",{"version":V,"type":"VARIABLE","variable":{"variableSchemaId":fid,"where":L("AND",cmp)}})}}}}
def stmt(*groups): return L("OR",*[L("AND",*g) for g in groups])
eq=lambda v: L("EQUALS",A("value"),C(v))

status_demo = var(LEAD, eq("Demo Scheduled"))
open_opp = opp(OPP_STAGE, L("ANY_OF",A("value"),C("SQL"),C("SAL"),C("SQO"),C("Trial")))

def lex(*parts):
    kids=[]
    for p in parts:
        if isinstance(p,tuple): kids.append({"type":"variable","variableId":p[0],"fallback":p[1],"version":1})
        elif p=="\n": kids.append({"type":"linebreak","version":1})
        else: kids.append({"type":"text","text":p,"format":0,"style":"","detail":0,"mode":"normal","version":1})
    return {"root":{"type":"root","format":"","indent":0,"version":1,"direction":None,"children":[{"type":"paragraph","format":"","indent":0,"version":1,"direction":None,"textStyle":"","textFormat":0,"children":kids}]}}
def liq(*parts):
    kids=[]
    for p in parts:
        if p.startswith("{"): kids.append({"type":"liquid","value":p,"version":1})
        else: kids.append({"type":"text","text":p,"format":0,"version":1})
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

trigger = {"type":"CRITERIA","reenrollmentPolicy":"ALWAYS",
  "condition": stmt([var(DEMO_DATE_C, L("GREATER_THAN",A("value"),T("DAY",3)))],
                    [status_demo, NOT(var(DEMO_DATE_C, L("KNOWN",A("value")))), NOT(var(LC_STAGE, L("ANY_OF",A("value"),C("Demo booked"),C("Stalled"))))]),
  "exitCondition": stmt([var(LEAD, L("ANY_OF",A("value"),C("Sales Accepted (SQL)"),C("Disqualified"),C("Nurture / Recycle")))],
                        [{"version":V,"type":"CONTACT","contact":{"where":L("AND",L("EQUALS",A("subscriptionStatus"),C("UNSUBSCRIBED")))}}])}
n("trigger","TRIGGER",trigger)
prev="trigger"
if SELF:
    n("if-guard","IF_ELSE",{"defaultNodeId":"b-fresh","branches":[{"nodeId":"b-recent","statement":stmt([
        {"version":V,"type":"ENGAGEMENT","engagement":{"type":"AUTOMATION","where":L("AND",
            L("EQUALS",A("data.automationId"),C(SELF)),
            L("GREATER_THAN",A("createdAt"),T("DAY",30)))}}])}]},"Already in W0 (30d)?")
    n("b-recent","BRANCH",{},"In W0 last 30 days"); n("b-fresh","BRANCH",{})
    e("trigger","if-guard"); e("if-guard","b-recent"); e("if-guard","b-fresh")
    prev="b-fresh"
n("set-stage","UPDATE_VARIABLE",{"updateVariableSchemaId":LC_STAGE,"overwriteVariable":True,"value":"Demo booked"},"LC Stage = Demo booked")
n("clear-stall","UPDATE_VARIABLE",{"updateVariableSchemaId":LC_STALL,"overwriteVariable":True,"clear":True},"Clear stall reason")
n("d1","SEND_EMAIL",{"emailId":D1},"D1 · Thanks for booking")
n("task-prep","CREATE_SALESFORCE_TASK",{"subject":lex("Pre-demo prep: ",CO),
   "description":lex("Before the demo with ",NAME," ",LNAME,": pull Google rating, review count and reply rate for 3 of their locations, pick one unanswered review to show live, and add it to the opportunity notes. They got a thank-you email (no questions asked)."),
   "priority":"High","status":"Not Started","dueIn":4*HOUR,"remind":False,"assignToContactOwner":True},"Task: pre-demo prep")
n("slack-booked","SEND_SLACK_MESSAGE",{**SLACK,"message":liq("📅 Demo booked: ","{{ contact.first_name }} {{ contact.last_name }}",", ","{{ company.company_name | default: 'no company' }}"," (","{{ company.Merchant_Segment__c | default: 'no segment' }}","). Owner ",OWNER,".")},"Slack: demo booked")
chain(prev,"set-stage","clear-stall","d1","task-prep","slack-booked")

# Reminder path
future = opp(OPP_DEMO, L("GREATER_THAN",A("value"),T("HOUR",0)))
n("if-date","IF_ELSE",{"defaultNodeId":"b-nodate","branches":[{"nodeId":"b-date","statement":stmt([future])}]},"Demo date on opp?")
n("b-date","BRANCH",{},"Future demo date set"); n("b-nodate","BRANCH",{})
REM="30fcf8b4-f994-4d6c-8952-763f55a25ad8"
LQ = "{% assign today = now | date: '%Y-%m-%d' %}{% assign best = '' %}{% for o in company._opportunities %}{% if o.DemoDate__c %}{% assign d = o.DemoDate__c | date: '%Y-%m-%d' %}{% if d > today %}{% if best == '' or d < best %}{% assign best = d %}{% endif %}{% endif %}{% endif %}{% endfor %}{% if best != '' %}{{ best | date: '%s' | minus: 86400 | date: '%Y-%m-%d' }}{% endif %}"
n("set-rem","UPDATE_VARIABLE",{"updateVariableSchemaId":REM,"overwriteVariable":True,"value":{"root":{"type":"root","format":"","indent":0,"version":1,"direction":None,"children":[{"type":"paragraph","format":"","indent":0,"version":1,"direction":None,"textStyle":"","textFormat":0,"children":[{"type":"liquid","value":LQ,"version":1}]}]}}},"Reminder date = next demo date - 1 day")
n("wfc-tomorrow","WAIT_FOR_CONDITION",{"condition":stmt([var(REM, L("LESS_THAN",A("value"),T("HOUR",0)))],[var(DEMO_DATE_C, L("LESS_THAN",A("value"),T("DAY",14)))])},"Wait: reminder date reached (max ~14d)")
n("if-still","IF_ELSE",{"defaultNodeId":"b-passed","branches":[{"nodeId":"b-upcoming","statement":stmt([future])}]},"Demo still ahead?")
n("b-upcoming","BRANCH",{},"Demo still upcoming"); n("b-passed","BRANCH",{})
n("win-9am","WAIT_FOR_WINDOW",{"days":{str(i):True for i in range(7)},"start":9*HOUR,"end":12*HOUR,"timeZoneType":"RECIPIENT","timeZone":"America/Los_Angeles"},"Window 9am-12pm recipient time")
n("d2","SEND_EMAIL",{"emailId":D2},"D2 · See you tomorrow")
n("join-still","JOIN",{"conditionNodeId":"if-still"})
n("wait-post","WAIT",{"duration":2*DAY},"Wait 2 days after demo")
n("wait-1","WAIT",{"duration":1*DAY},"Wait 1 day")
n("win-9am-b","WAIT_FOR_WINDOW",{"days":{str(i):True for i in range(7)},"start":9*HOUR,"end":12*HOUR,"timeZoneType":"RECIPIENT","timeZone":"America/Los_Angeles"},"Window 9am-12pm recipient time")
n("d2b","SEND_EMAIL",{"emailId":D2B},"D2b · Before our call (no date)")
n("wait-9b","WAIT",{"duration":9*DAY},"Wait 9 days")
n("join-date","JOIN",{"conditionNodeId":"if-date"})
e("slack-booked","if-date"); e("if-date","b-date"); e("if-date","b-nodate")
chain("b-date","set-rem","wfc-tomorrow","if-still"); e("if-still","b-upcoming"); e("if-still","b-passed")
chain("b-upcoming","win-9am","d2","join-still"); e("b-passed","join-still")
chain("join-still","wait-post","join-date"); chain("b-nodate","wait-1","win-9am-b","d2b","wait-9b","join-date")

# Show check
n("task-status","CREATE_SALESFORCE_TASK",{"subject":lex("Demo status: did ",NAME," show?"),
   "description":lex(NAME," ",LNAME," (",CO,") is still Demo Scheduled.","\n","Held: set Lead Status to Sales Accepted (SQL) / create the opportunity at SQL.","\n","No-show: send a new Google Calendar invite or reply to their email.","\n","Not a fit: set Lead Status to Disqualified."),
   "priority":"High","status":"Not Started","dueIn":1*DAY,"remind":False,"assignToContactOwner":True},"Task: did they show?")
n("wait-2","WAIT",{"duration":2*DAY},"Wait 2 days")
n("if-d3","IF_ELSE",{"defaultNodeId":"b-moved","branches":[{"nodeId":"b-stuck","statement":stmt([status_demo, NOT(open_opp), NOT(future)])}]},"Likely no-show?")
n("b-stuck","BRANCH",{},"Likely no-show"); n("b-moved","BRANCH",{})
n("d3","SEND_EMAIL",{"emailId":D3},"D3 · Find another time (no-show)")
n("join-d3","JOIN",{"conditionNodeId":"if-d3"})
n("wait-9","WAIT",{"duration":9*DAY},"Wait 9 days")
chain("join-date","task-status","wait-2","if-d3"); e("if-d3","b-stuck"); e("if-d3","b-moved")
chain("b-stuck","d3","join-d3"); e("b-moved","join-d3"); chain("join-d3","wait-9")

# Day ~21 outcome
n("if-21","IF_ELSE",{"defaultNodeId":"b-ok","branches":[
    {"nodeId":"b-opp","statement":stmt([status_demo, open_opp])},
    {"nodeId":"b-noshow","statement":stmt([status_demo])}]},"Day 21 check")
n("b-opp","BRANCH",{},"Has opp, still Demo"); n("b-noshow","BRANCH",{},"No-show, no opp"); n("b-ok","BRANCH",{})
n("slack-opp","SEND_SLACK_MESSAGE",{**SLACK,"message":liq("⚠️ ","{{ company.company_name | default: 'A company' }}"," has an open opportunity but ","{{ contact.first_name }} {{ contact.last_name }}"," is still Demo Scheduled. Owner ",OWNER,": set the lead status / stage.")},"Slack: set the stage")
n("set-stall","UPDATE_VARIABLE",{"updateVariableSchemaId":LC_STALL,"overwriteVariable":True,"value":"No-show, not rebooked"},"Stall = No-show, not rebooked")
n("set-stage-stall","UPDATE_VARIABLE",{"updateVariableSchemaId":LC_STAGE,"overwriteVariable":True,"value":"Stalled"},"LC Stage = Stalled")
n("slack-stall","SEND_SLACK_MESSAGE",{**SLACK,"message":liq("🟠 No-show, not rebooked after 21 days: ","{{ contact.first_name }} {{ contact.last_name }}",", ","{{ company.company_name | default: 'no company' }}",". Owner ",OWNER,". Moving to nurture (W8).")},"Slack: stalled")
n("join-21","JOIN",{"conditionNodeId":"if-21"})
chain("wait-9","if-21"); [e("if-21",b) for b in ("b-opp","b-noshow","b-ok")]
chain("b-opp","slack-opp","join-21"); chain("b-noshow","set-stall","set-stage-stall","slack-stall","join-21"); e("b-ok","join-21")
if SELF: e("b-recent","join-guard") if False else None
if SELF:
    n("join-guard","JOIN",{"conditionNodeId":"if-guard"}); e("join-21","join-guard"); e("b-recent","join-guard")
json.dump({"name":"[LC27] W0 · Demo booked","nodes":nodes,"edges":edges},open(sys.argv[2] if len(sys.argv)>2 else "/dev/stdout","w"))
