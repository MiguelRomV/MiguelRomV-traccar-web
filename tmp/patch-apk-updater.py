from pathlib import Path
root=Path(r'C:\Users\Miguel\vigilateh-android')
p=root/'app/src/main/java/com/vigilateh/app/UpdateManager.kt'
s=p.read_text()
s=s.replace('    private var destroyed = false\n', '    private var destroyed = false\n    private var completed = false\n    private var downloading = false\n')
s=s.replace('    private fun newer(version: JSONObject) = VersionPolicy.newer(version.optInt("versionCode"), version.optString("versionName"), BuildConfig.VERSION_CODE, BuildConfig.VERSION_NAME)', '''    private fun newer(version: JSONObject): Boolean {
        @Suppress("DEPRECATION")
        val installed = activity.packageManager.getPackageInfo(activity.packageName, 0)
        @Suppress("DEPRECATION")
        val code = if (Build.VERSION.SDK_INT >= 28) installed.longVersionCode else installed.versionCode.toLong()
        return VersionPolicy.newer(version.optInt("versionCode"), version.optString("versionName"), code.toInt(), installed.versionName.orEmpty())
    }
    private fun complete() {
        if (completed || destroyed) return
        completed = true
        modal?.dismiss(); modal = null; ready = null
        store.edit().remove("version_info").remove("download_id").apply()
        done()
    }
    private fun dismissModal() { modal?.dismiss(); modal = null }''')
s=s.replace('if (destroyed) return@runOnUiThread','if (destroyed || completed) return@runOnUiThread')
s=s.replace('''                    info = result
                    store.edit().putString("version_info", result.toString()).apply()
                    show()''','''                    val previous = info
                    val reuse = VersionPolicy.sameRelease(previous?.optInt("versionCode") ?: -1, previous?.optString("versionName").orEmpty(), result.optInt("versionCode"), result.optString("versionName"))
                    if (!reuse) store.edit().remove("download_id").apply()
                    info = result
                    store.edit().putString("version_info", result.toString()).apply()
                    if (reuse && store.getLong("download_id", -1) >= 0) inspectDownload() else show()''')
s=s.replace('else { store.edit().remove("version_info").remove("download_id").apply(); done() }','else complete()')
s=s.replace('if (destroyed || modal?.isShowing == true) return','if (destroyed || completed || modal?.isShowing == true) return')
s=s.replace('if (ready != null) "Instalar actualización" else "Actualizar ahora"','if (downloading) "Descargando…" else if (ready != null) "Instalar actualización" else "Actualizar ahora"')
s=s.replace('        modal = builder.show()','''        modal = builder.show()
        if (downloading) modal?.getButton(AlertDialog.BUTTON_POSITIVE)?.isEnabled = false''')
s=s.replace('''        val version = info ?: return
        if (!Constants.trusted''','''        val version = info ?: return
        if (!newer(version)) { complete(); return }
        if (store.getLong("download_id", -1) >= 0) { inspectDownload(); return }
        if (!Constants.trusted''')
s=s.replace('''            store.edit().putLong("download_id", downloads.enqueue(request)).apply()
            Toast''','''            store.edit().putLong("download_id", downloads.enqueue(request)).apply()
            downloading = true
            show()
            Toast''')
s=s.replace('''            store.edit().remove("download_id").apply()
            show("La descarga''','''            store.edit().remove("download_id").apply()
            downloading = false; dismissModal()
            show("La descarga''')
s=s.replace('''        if (status != DownloadManager.STATUS_SUCCESSFUL) return
        checkingDownload = true''','''        if (status != DownloadManager.STATUS_SUCCESSFUL) { downloading = true; show(); return }
        downloading = false
        dismissModal()
        checkingDownload = true''')
s=s.replace('''        val file = ready ?: return
        if (!activity.packageManager''','''        val file = ready ?: return
        if (info?.let { !newer(it) } == true) { complete(); return }
        if (!activity.packageManager''')
s=s.replace('''        if (destroyed) return
        if (waitingForSettings)''','''        if (destroyed || completed) return
        if (info?.let { !newer(it) } == true) { complete(); return }
        if (waitingForSettings)''')
s=s.replace('else if (installLaunched) { installLaunched = false; show("Completa la instalación para actualizar.") }','else if (installLaunched) { installLaunched = false; dismissModal(); show("La instalación no se completó. Pulsa Instalar actualización para terminar; no hace falta descargar de nuevo.") }')
p.write_text(s)
p=root/'app/src/main/java/com/vigilateh/app/util/VersionPolicy.kt';s=p.read_text().replace('object VersionPolicy {','''object VersionPolicy {
    fun sameRelease(firstCode: Int, firstName: String, secondCode: Int, secondName: String): Boolean =
        firstCode == secondCode && firstName == secondName
''');p.write_text(s)
p=root/'app/src/test/java/com/vigilateh/app/VersionPolicyTest.kt';s=p.read_text().replace('class VersionPolicyTest {','''class VersionPolicyTest {
    @Test fun installedReleaseIsNeverOfferedAgain() {
        assertFalse(VersionPolicy.newer(4, "1.0.4", 4, "1.0.4"))
        assertFalse(VersionPolicy.newer(4, "1.0.4", 5, "1.0.5"))
        assertFalse(VersionPolicy.newer(5, "1.0.5", 5, "1.0.5"))
        assertTrue(VersionPolicy.newer(5, "1.0.5", 4, "1.0.4"))
    }
    @Test fun pendingDownloadIsReusedOnlyForExactlyTheSameRelease() {
        assertTrue(VersionPolicy.sameRelease(4, "1.0.4", 4, "1.0.4"))
        assertFalse(VersionPolicy.sameRelease(4, "1.0.4", 5, "1.0.5"))
        assertFalse(VersionPolicy.sameRelease(4, "1.0.3", 4, "1.0.4"))
    }
''');p.write_text(s)
p=root/'app/build.gradle.kts';s=p.read_text().replace('versionCode = 4','versionCode = 5').replace('versionName = "1.0.4"','versionName = "1.0.5"');p.write_text(s)
