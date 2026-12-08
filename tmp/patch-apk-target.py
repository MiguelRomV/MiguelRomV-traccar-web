from pathlib import Path
p=Path(r'C:\Users\Miguel\vigilateh-android\app\src\main\java\com\vigilateh\app\UpdateManager.kt')
s=p.read_text()
old='result.optInt("versionCode"), result.optString("versionName"))'
new=old+' && previous?.optString("sha256") == result.optString("sha256") && previous?.optString("apkUrl") == result.optString("apkUrl")'
assert old in s
p.write_text(s.replace(old,new,1))
