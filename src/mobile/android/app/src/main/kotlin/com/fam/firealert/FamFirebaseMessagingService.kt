package com.fam.firealert

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.time.Duration
import java.time.Instant
import java.util.concurrent.Executors

/**
 * Android Native Push Handler (FCM High-Priority data-only) cho Fire Alert Mobile (FAM).
 *
 * Nguyên tắc bắt buộc (`docs/design/NOTIFICATION_FLOW.md`):
 * 1. Luôn tạo NotificationChannel `fire_emergency_alerts` với `IMPORTANCE_HIGH` + `USAGE_ALARM`.
 * 2. Luôn hiển thị Notification NGAY LẬP TỨC trong `onMessageReceived` để không bị Google FCM
 *    deprioritize và không để mạng làm trễ cảnh báo cháy.
 * 3. Kiểm tra Stale TTL (> 300s): nếu quá hạn thì hạ cấp sang kênh thông thường, không phát còi lớn.
 * 4. Android 14+ (API 34+): kiểm tra `canUseFullScreenIntent()`; nếu `false` thì graceful fallback
 *    sang Heads-up Notification (`IMPORTANCE_HIGH` + `USAGE_ALARM`).
 * 5. Gửi best-effort `DELIVERED_TO_DEVICE_APP` receipt bất đồng bộ (timeout 3s, zero PII logging).
 */
class FamFirebaseMessagingService : FirebaseMessagingService() {

    companion object {
        const val CHANNEL_EMERGENCY = "fire_emergency_alerts"
        const val CHANNEL_DRILL = "fire_drill_alerts"
        const val CHANNEL_TECHNICAL = "operator_technical_alerts"
        const val CHANNEL_GENERAL = "general_status_updates"

        private const val STALE_TTL_SECONDS = 300L
        private const val RECEIPT_TIMEOUT_MS = 3000

        private val receiptExecutor = Executors.newSingleThreadExecutor()
    }

    private val secureStore: FamSecurePushStore by lazy {
        FamSecurePushStore(applicationContext)
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        // Lưu token mới vào EncryptedSharedPreferences để Flutter Layer đồng bộ lên `/api/v1/mobile/devices/register`.
        try {
            secureStore.saveFcmToken(token)
        } catch (_: Exception) {
            // Không log token; bỏ qua lỗi keystore tạm thời.
        }
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        val data = remoteMessage.data
        if (data.isEmpty()) return

        ensureNotificationChannels()

        val eventType = data["eventType"] ?: data["event_type"] ?: "UNKNOWN_EVENT"
        val alarmEventId = data["alarmEventId"] ?: data["alarm_event_id"] ?: ""
        val deliveryId = data["deliveryId"] ?: data["delivery_id"] ?: ""
        val buildingName = data["buildingName"]
            ?: data["building_name"]
            ?: data["buildingId"]
            ?: data["building_id"]
            ?: "Tòa nhà"
        val summaryMessage = data["summaryMessage"]
            ?: data["summary_message"]
            ?: "Kênh thông báo bổ trợ — Luôn tuân theo còi/đèn báo cháy tại tòa nhà."
        val occurredAtRaw = data["occurredAt"]
            ?: data["gateway_observed_at"]
            ?: data["gatewayOccurredAt"]
            ?: ""

        val isStale = isEventStale(occurredAtRaw)

        // 1. Hiển thị Notification TRƯỚC TIÊN (không chờ mạng)
        showNotification(
            eventType = eventType,
            alarmEventId = alarmEventId,
            deliveryId = deliveryId,
            buildingName = buildingName,
            summaryMessage = summaryMessage,
            occurredAtRaw = occurredAtRaw,
            isStale = isStale,
            rawData = data
        )

        // 2. Gửi best-effort DELIVERED_TO_DEVICE_APP receipt bất đồng bộ
        if (deliveryId.isNotEmpty()) {
            receiptExecutor.execute {
                sendBestEffortReceipt(deliveryId)
            }
        }
    }

    private fun ensureNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val alarmSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val alarmAudioAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        // Kênh khẩn cấp chính: fire_emergency_alerts
        val emergencyChannel = NotificationChannel(
            CHANNEL_EMERGENCY,
            "Cảnh báo cháy khẩn cấp (FAM)",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Kênh cảnh báo cháy bổ trợ mức ưu tiên cao nhất."
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 800, 300, 800, 300, 1000)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setSound(alarmSoundUri, alarmAudioAttributes)
            setBypassDnd(true) // Chỉ có hiệu lực nếu OS/người dùng cho phép
        }

        // Kênh diễn tập / tự kiểm tra: fire_drill_alerts
        val drillChannel = NotificationChannel(
            CHANNEL_DRILL,
            "Diễn tập & Tự kiểm tra (TEST / DRILL)",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Thông báo diễn tập và kiểm tra sẵn sàng thiết bị."
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        // Kênh kỹ thuật dành cho Operator / Building Admin
        val technicalChannel = NotificationChannel(
            CHANNEL_TECHNICAL,
            "Cảnh báo kỹ thuật vận hành (Ops)",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Cảnh báo lỗi tủ báo cháy, giám sát và sự kiện kỹ thuật."
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        // Kênh trạng thái thông thường (ALL_CLEAR / Stale > 300s)
        val generalChannel = NotificationChannel(
            CHANNEL_GENERAL,
            "Cập nhật trạng thái tòa nhà",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Thông báo giải trừ an toàn hoặc bản tin trạng thái."
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        manager.createNotificationChannels(
            listOf(emergencyChannel, drillChannel, technicalChannel, generalChannel)
        )
    }

    private fun showNotification(
        eventType: String,
        alarmEventId: String,
        deliveryId: String,
        buildingName: String,
        summaryMessage: String,
        occurredAtRaw: String,
        isStale: Boolean,
        rawData: Map<String, String>
    ) {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val channelId = when {
            isStale -> CHANNEL_GENERAL
            eventType == "FIRE_ALARM" -> CHANNEL_EMERGENCY
            eventType == "TEST_DRILL" -> CHANNEL_DRILL
            eventType == "PRE_ALARM" || eventType == "SUPERVISORY" ||
                eventType == "FAULT_TROUBLE" || eventType == "UNKNOWN_EVENT" -> CHANNEL_TECHNICAL
            else -> CHANNEL_GENERAL
        }

        val title = when {
            isStale -> "[THÔNG BÁO CŨ > 5 PHÚT] $buildingName"
            eventType == "FIRE_ALARM" -> "CẢNH BÁO CHÁY – $buildingName"
            eventType == "TEST_DRILL" -> "[TEST / DIỄN TẬP] $buildingName"
            eventType == "ALL_CLEAR" -> "AN TOÀN / GIẢI TRỪ – $buildingName"
            else -> "$eventType – $buildingName"
        }

        val body = if (isStale) {
            "Sự kiện $eventType đã phát sinh hơn 5 phút trước. Chạm để kiểm tra trạng thái mới nhất."
        } else {
            summaryMessage
        }

        // Intent mở ứng dụng và truyền payload sang Flutter -> MOB-05
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("fam_open_alert", true)
            putExtra("alarm_event_id", alarmEventId)
            putExtra("delivery_id", deliveryId)
            putExtra("event_type", eventType)
            putExtra("building_id", rawData["buildingId"] ?: rawData["building_id"] ?: "")
            putExtra("occurred_at", occurredAtRaw)
            putExtra("summary_message", summaryMessage)
        }

        val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val contentPendingIntent = launchIntent?.let {
            PendingIntent.getActivity(this, alarmEventId.hashCode(), it, pendingFlags)
        }

        val builder = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(
                if (isStale) NotificationCompat.PRIORITY_DEFAULT
                else NotificationCompat.PRIORITY_MAX
            )
            .setCategory(
                if (!isStale && eventType == "FIRE_ALARM") NotificationCompat.CATEGORY_ALARM
                else NotificationCompat.CATEGORY_STATUS
            )
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC) // Không chứa PII
            .setAutoCancel(true)

        if (contentPendingIntent != null) {
            builder.setContentIntent(contentPendingIntent)

            // Android 14+ (API 34+): Kiểm tra canUseFullScreenIntent() trước khi gắn Full-Screen Intent.
            // Nếu chưa được cấp phép -> graceful fallback về Heads-up Notification bình thường.
            if (!isStale && eventType == "FIRE_ALARM") {
                val canUseFullScreen = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    manager.canUseFullScreenIntent()
                } else {
                    true
                }
                if (canUseFullScreen) {
                    builder.setFullScreenIntent(contentPendingIntent, true)
                }
            }
        }

        val notificationId = if (alarmEventId.isNotEmpty()) alarmEventId.hashCode() else System.currentTimeMillis().toInt()
        manager.notify(notificationId, builder.build())
    }

    private fun isEventStale(occurredAtRaw: String): Boolean {
        if (occurredAtRaw.isBlank()) return false
        return try {
            val occurred = Instant.parse(occurredAtRaw)
            Duration.between(occurred, Instant.now()).seconds > STALE_TTL_SECONDS
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Gửi best-effort telemetry `DELIVERED_TO_DEVICE_APP` về Backend Sprint 1.
     * Đọc credentials từ `FamSecurePushStore` (`EncryptedSharedPreferences`).
     * Tuyệt đối không log token hoặc PII.
     */
    private fun sendBestEffortReceipt(deliveryId: String) {
        val baseUrl = try {
            secureStore.getApiBaseUrl()?.trimEnd('/')
        } catch (_: Exception) {
            null
        } ?: return
        val accessToken = try {
            secureStore.getAccessToken()
        } catch (_: Exception) {
            null
        } ?: return
        val deviceId = try {
            secureStore.getDeviceId()
        } catch (_: Exception) {
            null
        } ?: return

        var conn: HttpURLConnection? = null
        try {
            val url = URL("$baseUrl/api/v1/mobile/alerts/$deliveryId/receipt")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = RECEIPT_TIMEOUT_MS
                readTimeout = RECEIPT_TIMEOUT_MS
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Authorization", "Bearer $accessToken")
            }

            val payload = JSONObject().apply {
                put("device_id", deviceId)
                put("received_at_device", Instant.now().toString())
            }

            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(payload.toString())
                writer.flush()
            }
            // Đọc mã phản hồi để hoàn tất kết nối HTTP (không log dữ liệu nhạy cảm).
            conn.responseCode
        } catch (_: Exception) {
            // Best-effort: bỏ qua lỗi mạng tạm thời, không ảnh hưởng thông báo đã hiển thị.
        } finally {
            conn?.disconnect()
        }
    }
}
