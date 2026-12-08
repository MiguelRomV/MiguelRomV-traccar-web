import urllib.request, urllib.error, urllib.parse, http.cookiejar, json, secrets, pathlib, time
base='http://127.0.0.1:18082'
jar=http.cookiejar.CookieJar(); http=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
def request(path,body=None,form=False):
    data=None if body is None else (urllib.parse.urlencode(body).encode() if form else json.dumps(body).encode())
    req=urllib.request.Request(base+path,data=data,headers={'Content-Type':'application/x-www-form-urlencoded' if form else 'application/json'})
    with http.open(req,timeout=20) as r:
        content=r.read();return json.loads(content) if content else None
for attempt in range(3):
    try: request('/api/server');break
    except Exception: time.sleep(5)
password=secrets.token_urlsafe(24)
admin=request('/api/users',{'name':'QA Administrator','email':'admin-refactor@example.invalid','password':password})
request('/api/session',{'email':admin['email'],'password':password},True)
clients=[]
for n in range(2):
    clients.append(request('/api/users',{'name':'QA Client '+str(n+1),'email':'client-'+str(n+1)+'@example.invalid','password':password,'administrator':False}))
devices=[]
for n in range(2):
    device=request('/api/devices',{'name':'QA Vehicle '+str(n+1),'uniqueId':'VIGILATEH-QA-'+str(n+1),'category':'car','attributes':{'qaUntouched':'keep','vehicleType':'sedan','vehicleColor':'#0A76C4'}})
    request('/api/permissions',{'userId':clients[n]['id'],'deviceId':device['id']})
    devices.append(device)
fixture={'admin':admin,'clients':clients,'devices':devices,'password':password}
pathlib.Path('work').mkdir(exist_ok=True)
pathlib.Path('work/test-fixture.json').write_text(json.dumps(fixture))
print('Synthetic admin, two clients and two permission-isolated devices created; credentials withheld')
