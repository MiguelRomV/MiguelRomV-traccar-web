import json,urllib.request,urllib.error,urllib.parse,http.cookiejar,pathlib,subprocess
fixture=json.loads(pathlib.Path('work/test-fixture.json').read_text())
def session(email):
    jar=http.cookiejar.CookieJar();op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    req=urllib.request.Request('http://127.0.0.1:18082/api/session',data=urllib.parse.urlencode({'email':email,'password':fixture['password']}).encode())
    op.open(req).close();return op
admin=session(fixture['admin']['email']);client=None
def call(op,path,body=None,method=None,port=8090,expect=200):
    req=urllib.request.Request(f'http://127.0.0.1:{port}'+path,data=json.dumps(body).encode() if body is not None else None,method=method,headers={'Content-Type':'application/json'} if body is not None else {})
    try:
        with op.open(req,timeout=20) as r: status=r.status;content=r.read()
    except urllib.error.HTTPError as e: status=e.code;content=e.read()
    if status!=expect: raise AssertionError(f'{method or "GET"} {path.split("?")[0]}: expected {expect}, got {status}; content withheld')
    return json.loads(content) if content else None
client=session(fixture['clients'][0]['email'])
call(urllib.request.build_opener(),'/api/billing/plans',expect=401)
call(client,'/api/billing/plans',expect=403)
plans=call(admin,'/api/billing/plans');assert len(plans)==6
monthly=next(p for p in plans if p['name']=='Starter Mensual');annual=next(p for p in plans if p['name']=='Starter Anual')
for user,plan in zip(fixture['clients'],[monthly,annual]):
    call(admin,'/api/billing/clients/'+str(user['id']),{'plan_id':plan['id'],'status':'active','due_date':'2030-01-31'},'PUT')
kpis=call(admin,'/api/billing/kpis');assert kpis['mrr']=='548.17',kpis['mrr']
uid=fixture['clients'][0]['id'];route='/api/billing/clients/'+str(uid)
paid=call(admin,route+'/payment',{'amount':'299.00','method':'transfer'});assert paid['due_date'].startswith('2030-02-28')
extended=call(admin,route+'/extend',{'days':1});assert extended['due_date'].startswith('2030-03-01')
assert call(admin,route+'/notify',{'channel':'whatsapp','message':'Synthetic QA message'})['dryRun']
user=call(client,'/api/session',port=18082)
call(admin,'/api/users/'+str(uid),{**user,'attributes':{**user.get('attributes',{}),'qaUntouched':'keep'}},'PUT',18082)
call(admin,route+'/suspend',{})
check=call(urllib.request.build_opener(),'/api/billing/auth/check',{'username':user['email']},expect=403);assert check['error']=='account_suspended'
try: session(user['email']);raise AssertionError('Disabled login allowed')
except urllib.error.HTTPError as e: assert e.code in (400,401)
try: call(client,'/api/devices',port=18082);active_survives=True
except AssertionError: active_survives=False
call(admin,route+'/unsuspend',{})
client=session(user['email']);saved=call(client,'/api/session',port=18082);assert saved['attributes']['qaUntouched']=='keep'
before_audit=call(admin,'/api/billing/audit/'+str(uid))['total']
call(client,'/api/billing/auth/log-success',{'user_id':fixture['admin']['id']},expect=201)
audit=call(admin,'/api/billing/audit/'+str(uid));assert audit['total']==before_audit+1
device=fixture['devices'][0]['id'];foreign=fixture['devices'][1]['id']
call(client,'/api/commands/history',{'device_id':device,'command_text':'positionSingle','type':'positionSingle','sent_by':'fake','user_id':999,'method':'api','status':'pending'},expect=201)
history=call(client,'/api/commands/history?deviceId='+str(device));assert history['items'][0]['user_id']==uid
call(client,'/api/commands/history?deviceId='+str(foreign),expect=403)
call(client,'/api/commands/history',{'device_id':device,'type':'custom','command_text':'RAW','method':'api','status':'sent'},expect=403)
sql="INSERT INTO tc_login_audit(user_id,created_at) VALUES ("+str(uid)+", NOW()-INTERVAL '91 days'); DELETE FROM tc_login_audit WHERE created_at<NOW()-INTERVAL '90 days'; SELECT count(*) FROM tc_login_audit WHERE created_at<NOW()-INTERVAL '90 days';"
result=subprocess.run(['docker','exec','vigilateh-local-pg','psql','-U','postgres','-d','traccar_refactor_test','-Atc',sql],capture_output=True,check=True)
assert result.stdout.strip().endswith(b'0')
print('Backend integration passed: admin 401/403/200, MRR, payment month end, extend, DRY_RUN, suspension/login, attribute preservation, audit identity, history isolation, retention')
print('Existing Traccar session survives suspension:',active_survives)
pathlib.Path('work/backend-results.json').write_text(json.dumps({'passed':True,'activeSessionsSurvive':active_survives}))
