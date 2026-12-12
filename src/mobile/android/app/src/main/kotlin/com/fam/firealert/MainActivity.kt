package com.fam.firealert

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * Android MainActivity cung cấp cầu nối Flutter <-> Native (`com.fam.firealert/push`).
 *
 * Trách nhiệm bảo mật & vận hành (`FAM-DEV-005C`):
 * 1. Đồng bộ `apiBaseUrl`, `deviceId`, `accessToken` vào `FamSecurePushStore`
 *    (`EncryptedSharedPreferences`) khi đăng nhập và xóa sạch khi đăng xuất.
 * 2. Trả về trạng thái thực tế của OS: `canUseFullScreenIntent()` (Android 14+),
 *    `isIgnoringBatteryOptimizations()`, và trạng thái kênh `fire_emergency_alerts`.
 * 3. Chuyển tiếp payload mở màn hình khẩn cấp `MOB-05` từ Notification tap (Terminated/Background).
 */
class MainActivity : FlutterActivity() {

    companion object {
        private const val METHOD_CHANNEL_NAME = "com.fam.firealert/push"
        private const val EVENT_CHANNEL_NAME = "com.fam.firealert/push_events"
    }

    private val secureStore: FamSecurePushStore by lazy {
        FamSecurePushStore(applicationContext)
    }

    private var eventSink: EventChannel.EventSink? = null
    private var initialAlertPayload: Map<String, Any>? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        initialAlertPayload = extractAlertPayload(intent)

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, EVENT_CHANNEL_NAME)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    eventSink = events
                }

                override fun onCancel(arguments: Any?) {
                    eventSink = null
                }
            })

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, METHOD_CHANNEL_NAME)
            .setMethodCallHandler { call, result ->
                handleMethodCall(call, result)
            }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val payload = extractAlertPayload(intent)
        if (payload != null) {
            eventSink?.success(payload)
        }
    }

    private fun handleMethodCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "syncNativeCredentials" -> {
                val apiBaseUrl = call.argument<String>("api_base_url")
                    ?: call.argument<String>("apiBaseUrl")
                val deviceId = call.argument<String>("device_id")
                    ?: call.argument<String>("deviceId")
                val accessToken = call.argument<String>("access_token")
                    ?: call.argument<String>("accessToken")

                if (apiBaseUrl.isNullOrBlank() || deviceId.isNullOrBlank() || accessToken.isNullOrBlank()) {
                    result.error("INVALID_ARGS", "Missing required credentials fields.", null)
                    return
                }
                try {
                    secureStore.saveCredentials(apiBaseUrl, deviceId, accessToken)
                    result.success(null)
                } catch (e: Exception) {
                    result.error("SECURE_STORE_ERROR", "Unable to persist encrypted credentials.", null)
                }
            }

            "clearNativeCredentials" -> {
                try {
                    secureStore.clearCredentials()
                    result.success(null)
                } catch (_: Exception) {
                    result.error("SECURE_STORE_ERROR", "Unable to clear encrypted credentials.", null)
                }
            }

            "getPushToken" -> {
                val token = try {
                    secureStore.getFcmToken()
                } catch (_: Exception) {
                    null
                }
                result.success(token)
            }

            "getInitialAlertPayload" -> {
                val payload = initialAlertPayload
                initialAlertPayload = null
                result.success(payload)
            }

            "canUseFullScreenIntent" -> {
                result.success(checkCanUseFullScreenIntent())
            }

            "inspectReadiness" -> {
                result.success(inspectAndroidReadiness())
            }

            "openNativeSettings" -> {
                val target = call.argument<String>("target") ?: "notifications"
                val channelId = call.argument<String>("channel_id")
                    ?: FamFirebaseMessagingService.CHANNEL_EMERGENCY
                openSettingsScreen(target, channelId)
                result.success(null)
            }

            else -> result.notImplemented()
        }
    }

    private fun checkCanUseFullScreenIntent(): Boolean {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            manager.canUseFullScreenIntent()
        } else {
            true
        }
    }

    private fun inspectAndroidReadiness(): Map<String, Any> {
        val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
        val batteryExempt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            powerManager.isIgnoringBatteryOptimizations(packageName)
        } else {
            true
        }

        val notifManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val soundEnabled = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = notifManager.getNotificationChannel(
                FamFirebaseMessagingService.CHANNEL_EMERGENCY
            )
            channel == null ||
                (channel.importance >= NotificationManager.IMPORTANCE_HIGH && channel.sound != null)
        } else {
            true
        }

        return mapOf(
            "time_sensitive_enabled" to false,
            "critical_alerts_enabled" to false,
            "battery_optimization_exempt" to batteryExempt,
            "sound_enabled" to soundEnabled,
            "full_screen_intent_allowed" to checkCanUseFullScreenIntent()
        )
    }

    private fun openSettingsScreen(target: String, channelId: String) {
        val intent = when (target) {
            "full_screen_intent" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
                        data = Uri.parse("package:$packageName")
                    }
                } else {
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                        putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                    }
                }
            }

            "battery" -> {
                Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            }

            else -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                        putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                        putExtra(Settings.EXTRA_CHANNEL_ID, channelId)
                    }
                } else {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.parse("package:$packageName")
                    }
                }
            }
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            startActivity(intent)
        } catch (_: Exception) {
            val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:$packageName")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(fallback)
        }
    }

    private fun extractAlertPayload(intent: Intent?): Map<String, Any>? {
        if (intent == null || !intent.getBooleanExtra("fam_open_alert", false)) {
            return null
        }
        return mapOf(
            "alarm_event_id" to (intent.getStringExtra("alarm_event_id") ?: ""),
            "delivery_id" to (intent.getStringExtra("delivery_id") ?: ""),
            "event_type" to (intent.getStringExtra("event_type") ?: "UNKNOWN_EVENT"),
            "building_id" to (intent.getStringExtra("building_id") ?: ""),
            "occurred_at" to (intent.getStringExtra("occurred_at") ?: ""),
            "summary_message" to (intent.getStringExtra("summary_message") ?: "")
        )
    }
}
