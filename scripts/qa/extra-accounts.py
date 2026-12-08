import json, pathlib, urllib.request, urllib.parse, urllib.error, http.cookiejar, secrets, uuid

fixture = json.loads(pathlib.Path('work/test-fixture.json').read_text())
def session(email, password, expected=200):
    opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    req=urllib.request.Request('http://127.0.0.1:18082/api/session',data=urllib.parse.urlencode({'email':email,'password':password}).encode())
    try:
        with opener.open(req,timeout=20) as response: status=response.status
    except urllib.error.HTTPError as error: status=error.code
    if expected==200: assert status==200, 'Login failed; details withheld'
    else: assert status in (400,401), 'Disabled account accepted'
    return opener
def call(opener,path,body=None,method=None,expected=200):
    req=urllib.request.Request('http://127.0.0.1:8090'+path,data=json.dumps(body).encode() if body is not None else None,method=method,headers={'Content-Type':'application/json'} if body is not None else {})
    try:
        with opener.open(req,timeout=20) as response: status=response.status; content=response.read()
    except urllib.error.HTTPError as error: status=error.code; content=error.read()
    assert status==expected, f'{method or "GET"} {path.split("?")[0]} expected {expected}, got {status}; details withheld'
    return json.loads(content) if content else None

admin=session(fixture['admin']['email'],fixture['password'])
anonymous=urllib.request.build_opener()
call(anonymous,'/api/admin/users',expected=401)
password='Aa9!'+secrets.token_urlsafe(20)
email='extra-'+uuid.uuid4().hex+'@example.invalid'
created=call(admin,'/api/admin/users',{'name':'Extra QA Viewer','email':email,'password':password,'role':'VIEWER'},expected=201)
uid=created['id']; route='/api/admin/users/'+str(uid)
assert created['disabled']
session(email,password,expected=401)
call(admin,route+'/permissions',{'devices':[{'id':fixture['devices'][0]['id'],'canCommand':False}],'global':{'commands':False,'reports':True,'geofences':False,'export':False}})
plans=call(admin,'/api/billing/plans')
call(admin,route+'/subscription',{'planId':plans[0]['id'],'expirationDate':'2035-01-31','notes':'Synthetic QA only'})
client=session(email,password)
call(client,'/api/admin/users',expected=403)
call(client,'/api/commands/send',{'deviceId':fixture['devices'][0]['id'],'type':'engineStop','attributes':{}},expected=403)
call(client,'/api/geofences',{'name':'Forbidden'},expected=403)
profile=call(client,'/api/account/profile',{'name':'Extra QA Renamed','administrator':True},'PUT')
assert profile['name']=='Extra QA Renamed' and not profile['administrator']
call(client,'/api/billing/auth/log-success',{},expected=201)
account=call(client,'/api/account')
assert account['user']['id']==uid and account['session']['first_seen']
assert any(item['current'] for item in account['sessions']['items'])
call(client,'/api/account/revoke-other-sessions',{},expected=501)
users=call(admin,'/api/admin/users?search='+urllib.parse.quote(email))
assert users['total']==1 and users['items'][0]['vehicleCount']==1
call(admin,route+'/extend',{'days':7})
call(admin,route+'/suspend',{})
session(email,password,expected=401)
call(admin,route+'/suspend',{'disabled':False})
client=session(email,password)
new_password='Bb8!'+secrets.token_urlsafe(20)
call(client,'/api/account/password',{'currentPassword':'not-the-password','password':new_password},expected=400)
call(client,'/api/account/password',{'currentPassword':password,'password':new_password})
session(email,new_password)
call(admin,route,method='DELETE')
session(email,new_password,expected=401)
print('Extra accounts QA passed: provision disabled, assign, subscription, 401/403, scoped permissions, profile whitelist, session audit, password verification, extend, suspend/reactivate, soft delete')
