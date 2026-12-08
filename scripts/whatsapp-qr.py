import subprocess,json,shlex,time,pathlib,os,datetime,base64

def ssh(cmd):
    r=subprocess.run(['ssh','-o','ClearAllForwardings=yes','-o','BatchMode=yes','vigilateh-oracle',cmd],capture_output=True)
    if r.returncode: raise RuntimeError('SSH operation failed; output withheld')
    return r.stdout

info=json.loads(ssh('sudo docker inspect evolution-api'))[0]
env=dict(v.split('=',1) for v in info['Config'].get('Env',[]) if '=' in v)
key=env.get('AUTHENTICATION_API_KEY')
if not key: raise SystemExit('Effective key absent')
header=shlex.quote('apikey: '+key)
base='http://127.0.0.1:8080/instance/'
def state():
    d=json.loads(ssh('curl -s -H '+header+' '+base+'connectionState/vigilateh'))
    return d.get('instance',{}).get('state',d.get('state','unknown'))

paths=[]
deadline=time.monotonic()+600
try:
    if state()=='open':
        print('Already open; no QR generated',flush=True)
    else:
        connected=False
        for attempt in range(1,6):
            if time.monotonic()>=deadline: break
            cmd='curl -s -H '+header+' '+base+'connect/vigilateh > /tmp/qr.json; python3 -c '+shlex.quote("import json,base64; d=json.load(open('/tmp/qr.json')); b=d.get('base64') or d.get('qrcode',{}).get('base64'); assert b, 'QR unavailable'; open('/tmp/vigilateh-qr.png','wb').write(base64.b64decode(b.split(',')[-1]))")
            try:
                ssh(cmd)
            except RuntimeError:
                print('Attempt',attempt,'POST did not provide usable QR; inspecting only safe status',flush=True)
                d=json.loads(ssh('cat /tmp/qr.json'))
                print('API status:',d.get('status'),'top-level fields:',','.join(d.keys()),flush=True)
                if d.get('pairingCode'): print('Pairing code:',d['pairingCode'],flush=True)
                break
            p=pathlib.Path('E:/VigilaTeh-backups')/('whatsapp-qr-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S')+'.png')
            paths.append(p)
            r=subprocess.run(['scp','-o','ClearAllForwardings=yes','-o','BatchMode=yes','vigilateh-oracle:/tmp/vigilateh-qr.png',str(p)],capture_output=True)
            if r.returncode: raise RuntimeError('QR transfer failed')
            os.startfile(str(p))
            print('Attempt',attempt,'Escanea AHORA (expira en ~60 s): WhatsApp > Dispositivos vinculados > Vincular dispositivo',flush=True)
            until=min(time.monotonic()+60,deadline)
            connected=False
            while time.monotonic()<until:
                time.sleep(3)
                if state()=='open':
                    connected=True
                    print('state=open; checking stability for 60 seconds',flush=True)
                    break
            p.unlink(missing_ok=True)
            if connected: break
        else: connected=False
        if not connected:
            print('Connection pending; no test messages sent',flush=True)
            raise SystemExit(2)
    time.sleep(60)
    final=state()
    print('Final state after stability interval:',final,flush=True)
finally:
    for p in paths: p.unlink(missing_ok=True)
    ssh('rm -f /tmp/qr.json /tmp/vigilateh-qr.png')
    print('Own temporary QR files removed',flush=True)
