package com.vigilateh.bridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class EmergencyBridgeService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private val callMonitor by lazy { CallLogMonitor(this) }
    private val client = OkHttpClient.Builder()
        .pingInterval(25, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()
    private var socket: WebSocket? = null
    private var stopped = false
    private val reconnect = Runnable { connect() }
    private val heartbeat = object : Runnable {
        override fun run() {
            socket?.send(JSONObject().put("type", "heartbeat").toString())
            handler.postDelayed(this, 30000)
        }
    }

    override fun onCreate() {
        super.onCreate()
        createChannel()
        startForeground(NOTIFICATION_ID, notification())
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        stopped = false
        connect()
        return START_STICKY
    }

    private fun connect() {
        if (stopped || socket != null) return
        val prefs = getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
        val server = prefs.getString(MainActivity.KEY_SERVER, "") ?: ""
        val token = BridgeSecrets.readToken(this) ?: ""
        if (server.isBlank() || token.isBlank()) {
            stopSelf()
            return
        }
        val socketUrl = server.replaceFirst("^https://".toRegex(), "wss://") +
            "/api/emergency-calls/bridge/socket"
        val request = Request.Builder().url(socketUrl).build()
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                webSocket.send(JSONObject().put("type", "authenticate").put("token", token).toString())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                try {
                    val message = JSONObject(text)
                    when (message.optString("type")) {
                        "ready" -> {
                            handler.removeCallbacks(heartbeat)
                            handler.post(heartbeat)
                        }
                        "call" -> placeCall(message)
                    }
                } catch (_: Exception) {
                    webSocket.close(1003, "invalid_message")
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                socket = null
                handler.removeCallbacks(heartbeat)
                scheduleReconnect()
            }

            override fun onFailure(webSocket: WebSocket, error: Throwable, response: Response?) {
                socket = null
                handler.removeCallbacks(heartbeat)
                scheduleReconnect()
            }
        })
    }

    private fun placeCall(message: JSONObject) {
        val alertId = message.optString("alertId")
        val attempt = message.optInt("attempt")
        val destination = message.optString("destination")
        if (alertId.isBlank() || attempt < 1 || destination.isBlank() ||
            checkSelfPermission(android.Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            sendCallResult(alertId, attempt, false, 0, "call_start_failed")
            return
        }
        if (!callMonitor.begin(alertId, attempt, destination) { answered, duration, error ->
                sendCallResult(alertId, attempt, answered, duration, error)
            }) {
            sendCallResult(alertId, attempt, false, 0, "call_monitor_unavailable")
            return
        }
        try {
            startActivity(
                Intent(Intent.ACTION_CALL, Uri.fromParts("tel", destination, null))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        } catch (_: Exception) {
            callMonitor.cancel(alertId, attempt, "call_start_failed")
        }
    }

    private fun sendCallResult(
        alertId: String,
        attempt: Int,
        answered: Boolean,
        duration: Long,
        error: String?,
    ) {
        if (alertId.isBlank() || attempt < 1) return
        val result = JSONObject()
            .put("type", "call_result")
            .put("alertId", alertId)
            .put("attempt", attempt)
            .put("answered", answered)
            .put("durationSeconds", duration)
        if (error != null) result.put("error", error)
        socket?.send(result.toString())
    }

    private fun scheduleReconnect() {
        if (!stopped) {
            handler.removeCallbacks(reconnect)
            handler.postDelayed(reconnect, 5000)
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < 26) return
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Puente de llamadas", NotificationManager.IMPORTANCE_LOW),
        )
    }

    private fun notification(): Notification {
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle("VigilaTeh Puente activo")
            .setContentText("Conectado para recibir alertas de emergencia")
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        stopped = true
        handler.removeCallbacks(heartbeat)
        handler.removeCallbacks(reconnect)
        callMonitor.cancelAll()
        socket?.close(1000, "service_stopped")
        socket = null
        client.dispatcher.executorService.shutdown()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL_ID = "emergency_call_bridge"
        private const val NOTIFICATION_ID = 8492
    }
}
