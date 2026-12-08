package com.vigilateh.bridge

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.database.Cursor
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.CallLog
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager

internal class CallLogMonitor(context: Context) {
    private val appContext = context.applicationContext
    private val handler = Handler(Looper.getMainLooper())
    private var pending: PendingCall? = null

    @Synchronized
    fun begin(
        alertId: String,
        attempt: Int,
        destination: String,
        onResult: (Boolean, Long, String?) -> Unit,
    ): Boolean {
        if (pending != null || !hasRequiredPermissions()) return false
        val telephony = appContext.getSystemService(TelephonyManager::class.java) ?: return false
        val call = PendingCall(
            alertId = alertId,
            attempt = attempt,
            destination = digits(destination),
            startedAt = System.currentTimeMillis(),
            onResult = onResult,
        )
        pending = call
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val callback = object : TelephonyCallback(), TelephonyCallback.CallStateListener {
                    override fun onCallStateChanged(state: Int) = handleCallState(call, state)
                }
                call.telephonyCallback = callback
                telephony.registerTelephonyCallback(appContext.mainExecutor, callback)
            } else {
                @Suppress("DEPRECATION")
                val listener = object : PhoneStateListener() {
                    @Deprecated("Deprecated by Android")
                    override fun onCallStateChanged(state: Int, phoneNumber: String?) {
                        handleCallState(call, state)
                    }
                }
                call.phoneStateListener = listener
                @Suppress("DEPRECATION")
                telephony.listen(listener, PhoneStateListener.LISTEN_CALL_STATE)
            }
            call.startTimeout = Runnable {
                synchronized(this) {
                    if (pending === call && !call.sawOffHook) finish(call, false, 0, "call_monitor_unavailable")
                }
            }
            handler.postDelayed(call.startTimeout!!, CALL_START_TIMEOUT_MS)
        } catch (_: Exception) {
            unregister(telephony, call)
            pending = null
            return false
        }
        return true
    }

    @Synchronized
    fun cancel(alertId: String, attempt: Int, error: String? = null) {
        val call = pending ?: return
        if (call.alertId != alertId || call.attempt != attempt) return
        finish(call, false, 0, error)
    }

    @Synchronized
    fun cancelAll() {
        pending?.let { finish(it, false, 0, "call_monitor_unavailable") }
    }

    private fun handleCallState(call: PendingCall, state: Int) {
        synchronized(this) {
            if (pending !== call) return
            when (state) {
                TelephonyManager.CALL_STATE_OFFHOOK -> {
                    call.sawOffHook = true
                    call.startTimeout?.let(handler::removeCallbacks)
                }
                TelephonyManager.CALL_STATE_IDLE -> {
                    if (call.sawOffHook && !call.readingCallLog) {
                        call.readingCallLog = true
                        call.startTimeout?.let(handler::removeCallbacks)
                        scheduleCallLogRead(call, 0)
                    }
                }
            }
        }
    }

    private fun scheduleCallLogRead(call: PendingCall, retry: Int) {
        call.callLogRetry?.let(handler::removeCallbacks)
        call.callLogRetry = Runnable {
            val result = readCallLog(call)
            synchronized(this) {
                if (pending !== call) return@Runnable
                if (result != null) finish(call, result.first, result.second, null)
                else if (retry < MAX_CALL_LOG_RETRIES)
                    scheduleCallLogRead(call, retry + 1)
                else finish(call, false, 0, "call_monitor_unavailable")
            }
        }
        handler.postDelayed(call.callLogRetry!!, CALL_LOG_RETRY_DELAY_MS)
    }

    private fun readCallLog(call: PendingCall): Pair<Boolean, Long>? {
        if (appContext.checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED)
            return null
        val projection = arrayOf(
            CallLog.Calls.NUMBER,
            CallLog.Calls.TYPE,
            CallLog.Calls.DATE,
            CallLog.Calls.DURATION,
        )
        val selection = "${CallLog.Calls.TYPE}=? AND ${CallLog.Calls.DATE}>=?"
        val selectionArgs = arrayOf(
            CallLog.Calls.OUTGOING_TYPE.toString(),
            (call.startedAt - CALL_LOG_CLOCK_SKEW_MS).toString(),
        )
        var cursor: Cursor? = null
        return try {
            val resultCursor = appContext.contentResolver.query(
                CallLog.Calls.CONTENT_URI,
                projection,
                selection,
                selectionArgs,
                "${CallLog.Calls.DATE} DESC",
            ) ?: return null
            cursor = resultCursor
            val numberIndex = resultCursor.getColumnIndex(CallLog.Calls.NUMBER)
            val typeIndex = resultCursor.getColumnIndex(CallLog.Calls.TYPE)
            val dateIndex = resultCursor.getColumnIndex(CallLog.Calls.DATE)
            val durationIndex = resultCursor.getColumnIndex(CallLog.Calls.DURATION)
            if (listOf(numberIndex, typeIndex, dateIndex, durationIndex).any { it < 0 }) return null
            while (resultCursor.moveToNext()) {
                if (resultCursor.getInt(typeIndex) != CallLog.Calls.OUTGOING_TYPE) continue
                val date = resultCursor.getLong(dateIndex)
                if (date > System.currentTimeMillis() + CALL_LOG_CLOCK_SKEW_MS) continue
                val number = digits(resultCursor.getString(numberIndex).orEmpty())
                if (!samePhone(number, call.destination)) continue
                val duration = resultCursor.getLong(durationIndex).coerceAtLeast(0)
                return (duration >= ANSWERED_MIN_SECONDS) to duration
            }
            null
        } catch (_: SecurityException) {
            null
        } catch (_: Exception) {
            null
        } finally {
            cursor?.close()
        }
    }

    @Synchronized
    private fun finish(call: PendingCall, answered: Boolean, duration: Long, error: String?) {
        if (pending !== call) return
        pending = null
        call.startTimeout?.let(handler::removeCallbacks)
        call.callLogRetry?.let(handler::removeCallbacks)
        val telephony = appContext.getSystemService(TelephonyManager::class.java)
        if (telephony != null) unregister(telephony, call)
        call.onResult(answered, duration, error)
    }

    @Suppress("DEPRECATION")
    private fun unregister(telephony: TelephonyManager, call: PendingCall) {
        call.telephonyCallback?.let { callback ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                runCatching { telephony.unregisterTelephonyCallback(callback) }
            }
        }
        call.phoneStateListener?.let {
            runCatching { telephony.listen(it, PhoneStateListener.LISTEN_NONE) }
        }
    }

    private fun hasRequiredPermissions(): Boolean =
        appContext.checkSelfPermission(Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED &&
            appContext.checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED

    private fun samePhone(left: String, right: String): Boolean =
        left == right || (left.length >= 10 && right.length >= 10 && left.takeLast(10) == right.takeLast(10))

    private fun digits(value: String): String = value.filter(Char::isDigit)

    private data class PendingCall(
        val alertId: String,
        val attempt: Int,
        val destination: String,
        val startedAt: Long,
        val onResult: (Boolean, Long, String?) -> Unit,
        var sawOffHook: Boolean = false,
        var readingCallLog: Boolean = false,
        var telephonyCallback: TelephonyCallback? = null,
        var phoneStateListener: PhoneStateListener? = null,
        var startTimeout: Runnable? = null,
        var callLogRetry: Runnable? = null,
    )

    private companion object {
        const val ANSWERED_MIN_SECONDS = 6L
        const val CALL_LOG_CLOCK_SKEW_MS = 10_000L
        const val CALL_LOG_RETRY_DELAY_MS = 800L
        const val CALL_START_TIMEOUT_MS = 30_000L
        const val MAX_CALL_LOG_RETRIES = 5
    }
}
