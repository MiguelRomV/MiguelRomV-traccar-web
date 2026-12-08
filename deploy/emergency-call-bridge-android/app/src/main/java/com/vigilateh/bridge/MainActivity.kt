package com.vigilateh.bridge

import android.Manifest
import android.net.Uri
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL

class MainActivity : ComponentActivity() {
    private lateinit var serverInput: EditText
    private lateinit var codeInput: EditText
    private lateinit var statusText: TextView
    private var pendingServer = ""
    private var pendingCode = ""
    private var resumeSavedBridge = false

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { results ->
        if (results.values.all { it }) continueSetup()
        else showStatus("Concede permisos de llamada y registro de llamadas para continuar.")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(32, 40, 32, 32)
        }
        layout.addView(TextView(this).apply {
            text = "VigilaTeh Puente"
            textSize = 24f
        })
        layout.addView(TextView(this).apply {
            text = "Vincula este Android dedicado. Necesita conexión a internet y servicio celular."
            textSize = 15f
        })
        serverInput = EditText(this).apply {
            hint = "https://servidor.vigilateh.com"
            setText(prefs.getString(KEY_SERVER, "") ?: "")
            singleLine = true
        }
        layout.addView(serverInput, fieldParams())
        codeInput = EditText(this).apply {
            hint = "Código VT-XXXXXX"
            singleLine = true
            isAllCaps = true
        }
        layout.addView(codeInput, fieldParams())
        statusText = TextView(this).apply {
            text = "Para detectar si contestan, concede permisos de llamada y registro de llamadas."
            textSize = 14f
        }
        layout.addView(statusText, fieldParams())
        layout.addView(Button(this).apply {
            text = "Quitar ahorro de batería para esta app"
            setOnClickListener { requestBatteryExemption() }
        }, fieldParams())
        layout.addView(Button(this).apply {
            text = "Vincular con código"
            setOnClickListener { preparePairing() }
        }, fieldParams())
        if (!BridgeSecrets.readToken(this).isNullOrBlank()) {
            layout.addView(Button(this).apply {
                text = "Iniciar puente guardado"
                setOnClickListener { prepareStartSaved() }
            }, fieldParams())
        }
        setContentView(layout)
    }

    private fun fieldParams() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
    ).apply { topMargin = 20 }

    private fun preparePairing() {
        resumeSavedBridge = false
        val server = serverInput.text.toString().trim().trimEnd('/')
        val code = codeInput.text.toString().trim().uppercase()
        if (!validServer(server)) {
            showStatus("Usa la dirección HTTPS de la plataforma.")
            return
        }
        if (!Regex("^VT-\\d{6}$").matches(code)) {
            showStatus("El código debe tener el formato VT-123456.")
            return
        }
        pendingServer = server
        pendingCode = code
        requestBridgePermissions()
    }

    private fun prepareStartSaved() {
        resumeSavedBridge = true
        pendingServer = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_SERVER, "") ?: ""
        if (!validServer(pendingServer)) {
            showStatus("Vuelve a escribir la URL segura del servidor.")
            return
        }
        requestBridgePermissions()
    }

    private fun requestBridgePermissions() {
        val required = mutableListOf(
            Manifest.permission.CALL_PHONE,
            Manifest.permission.READ_PHONE_STATE,
            Manifest.permission.READ_CALL_LOG,
        )
        if (Build.VERSION.SDK_INT >= 33) required += Manifest.permission.POST_NOTIFICATIONS
        val missing = required.filter {
            checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) permissionLauncher.launch(missing.toTypedArray())
        else continueSetup()
    }

    private fun pairAndConnect(server: String, code: String) {
        if (server.isBlank() || code.isBlank()) {
            showStatus("Escribe la URL y el código de vinculación.")
            return
        }
        showStatus("Vinculando este celular…")
        Thread {
            try {
                val connection = URL("$server/api/emergency-calls/pair").openConnection() as HttpURLConnection
                connection.requestMethod = "POST"
                connection.connectTimeout = 10000
                connection.readTimeout = 10000
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use {
                    it.write(JSONObject().put("code", code).toString().toByteArray(Charsets.UTF_8))
                }
                val status = connection.responseCode
                val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                val payload = stream.bufferedReader().use { it.readText() }
                connection.disconnect()
                if (status !in 200..299) throw IllegalStateException("No se pudo vincular. Revisa el código y vuelve a generarlo.")
                val token = JSONObject(payload).getString("socketToken")
                getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putString(KEY_SERVER, server)
                    .apply()
                BridgeSecrets.writeToken(this, token)
                runOnUiThread {
                    codeInput.setText("")
                    showStatus("Celular vinculado. Iniciando conexión segura…")
                    startBridgeService()
                }
            } catch (error: Exception) {
                runOnUiThread { showStatus(error.message ?: "No se pudo conectar con el servidor.") }
            }
        }.start()
    }

    private fun startBridgeService() {
        val intent = Intent(this, EmergencyBridgeService::class.java)
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent) else startService(intent)
        showStatus("Puente iniciado. Déjalo conectado a corriente y red celular.")
    }

    private fun continueSetup() {
        if (resumeSavedBridge) startBridgeService()
        else if (pendingServer.isNotBlank() && pendingCode.isNotBlank())
            pairAndConnect(pendingServer, pendingCode)
        else showStatus("Permisos listos. Ingresa el código para vincular el teléfono.")
    }

    private fun requestBatteryExemption() {
        val power = getSystemService(PowerManager::class.java)
        if (power?.isIgnoringBatteryOptimizations(packageName) == true) {
            showStatus("La optimización de batería ya está desactivada para el puente.")
            return
        }
        try {
            startActivity(
                Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                    .setData(Uri.parse("package:$packageName")),
            )
        } catch (_: Exception) {
            showStatus("Desactiva el ahorro desde Ajustes de batería de Android.")
        }
    }

    private fun validServer(value: String): Boolean = try {
        val uri = URI(value)
        uri.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null
    } catch (_: Exception) {
        false
    }

    private fun showStatus(message: String) {
        if (::statusText.isInitialized) statusText.text = message
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    }

    companion object {
        const val PREFS = "vigilateh_bridge"
        const val KEY_SERVER = "server"
    }
}
