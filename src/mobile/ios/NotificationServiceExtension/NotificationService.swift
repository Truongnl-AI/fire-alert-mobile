import UserNotifications
import Foundation

/// iOS Notification Service Extension (APNs `mutable-content: 1`) cho Fire Alert Mobile (FAM).
///
/// Ràng buộc kỹ thuật bắt buộc (`docs/design/NOTIFICATION_FLOW.md`):
/// - Bộ nhớ tối đa ~24MB RAM: tuyệt đối không khởi chạy Flutter/Dart engine hay nạp thư viện nặng.
/// - Timeout gửi best-effort receipt cứng <= 3.0 giây; luôn gọi `contentHandler` dù mạng lỗi.
/// - Zero PII logging: không log tên cư dân, số căn hộ, email hoặc access_token.
/// - Kiểm tra Stale TTL (> 300s) để tránh phát còi báo cháy giả khi máy mở lại sau thời gian dài mất mạng.
final class NotificationService: UNNotificationServiceExtension {

    private static let staleTtlSeconds: TimeInterval = 300.0
    private static let receiptTimeoutSeconds: TimeInterval = 3.0

    private var contentHandler: ((UNNotificationContent) -> Void)?
    private var bestAttemptContent: UNMutableNotificationContent?
    private var receiptTask: URLSessionDataTask?
    private var didDeliver = false
    private let lock = NSLock()

    override func didReceive(
        _ request: UNNotificationRequest,
        withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
    ) {
        self.contentHandler = contentHandler
        guard let mutableContent = (request.content.mutableCopy() as? UNMutableNotificationContent) else {
            contentHandler(request.content)
            return
        }
        self.bestAttemptContent = mutableContent

        let userInfo = request.content.userInfo
        let fam = (userInfo["fam"] as? [String: Any]) ?? userInfo

        let eventType = stringValue(fam, keys: ["eventType", "event_type"]) ?? "UNKNOWN_EVENT"
        let deliveryId = stringValue(fam, keys: ["deliveryId", "delivery_id"])
        let occurredAtRaw = stringValue(fam, keys: ["occurredAt", "gateway_observed_at", "gatewayOccurredAt"])
        let buildingName = stringValue(fam, keys: ["buildingName", "building_name", "buildingId", "building_id"]) ?? "Tòa nhà"

        let isStale = checkIsStale(occurredAtIso: occurredAtRaw)

        // 1. Chuẩn hóa tiêu đề, nội dung & âm thanh theo event_type và Stale TTL (300s)
        if isStale {
            mutableContent.title = "[THÔNG BÁO CŨ > 5 PHÚT] \(buildingName)"
            mutableContent.body = "Sự kiện \(eventType) phát sinh hơn 5 phút trước. Mở ứng dụng để kiểm tra trạng thái mới nhất."
            mutableContent.sound = .default
            if #available(iOS 15.0, *) {
                mutableContent.interruptionLevel = .active
            }
        } else if eventType == "TEST_DRILL" {
            if !mutableContent.title.contains("TEST") {
                mutableContent.title = "[TEST / DIỄN TẬP] \(mutableContent.title.isEmpty ? buildingName : mutableContent.title)"
            }
            if #available(iOS 15.0, *) {
                mutableContent.interruptionLevel = .timeSensitive
            }
        } else if eventType == "FIRE_ALARM" {
            if mutableContent.title.isEmpty {
                mutableContent.title = "CẢNH BÁO CHÁY – \(buildingName)"
            }
            if #available(iOS 15.0, *) {
                // Bản Trial sử dụng `.timeSensitive` (vượt Focus/DND nếu user cho phép,
                // KHÔNG vượt nút gạt Im lặng / Mute Switch).
                mutableContent.interruptionLevel = .timeSensitive

                // -----------------------------------------------------------------
                // EXTENSION HOOK (DEFERRED_FOR_TRIAL): Apple Critical Alerts
                // Khi có phê duyệt chính thức entitlement
                // `com.apple.developer.usernotifications.critical-alerts` từ Apple
                // và người dùng đã cấp quyền `.criticalAlert`:
                //   mutableContent.interruptionLevel = .critical
                //   mutableContent.sound = UNNotificationSound.criticalSoundNamed(
                //       UNNotificationSoundName("fam_alarm_28s.caf"),
                //       withAudioVolume: 1.0
                //   )
                // -----------------------------------------------------------------
            }
        }

        // 2. Gửi best-effort DELIVERED_TO_DEVICE_APP receipt (<= 3s timeout, không chặn hiển thị)
        guard let deliveryId = deliveryId, !deliveryId.isEmpty else {
            finishDelivery(with: mutableContent)
            return
        }

        sendBestEffortReceipt(deliveryId: deliveryId) { [weak self] in
            self?.finishDelivery(with: mutableContent)
        }
    }

    override func serviceExtensionTimeWillExpire() {
        receiptTask?.cancel()
        if let content = bestAttemptContent {
            finishDelivery(with: content)
        }
    }

    private func finishDelivery(with content: UNNotificationContent) {
        lock.lock()
        defer { lock.unlock() }
        guard !didDeliver else { return }
        didDeliver = true
        contentHandler?(content)
    }

    private func sendBestEffortReceipt(deliveryId: String, completion: @escaping () -> Void) {
        guard
            let creds = FamKeychainStore.shared.loadCredentials(),
            let url = URL(string: "\(creds.apiBaseUrl)/api/v1/mobile/alerts/\(deliveryId)/receipt")
        else {
            completion()
            return
        }

        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: Self.receiptTimeoutSeconds)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(creds.accessToken)", forHTTPHeaderField: "Authorization")

        let isoNow = ISO8601DateFormatter().string(from: Date())
        let payload: [String: Any] = [
            "device_id": creds.deviceId,
            "received_at_device": isoNow
        ]
        request.httpBody = try? JSONSerialization.data(withJSONObject: payload, options: [])

        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = Self.receiptTimeoutSeconds
        config.timeoutIntervalForResource = Self.receiptTimeoutSeconds
        let session = URLSession(configuration: config)

        let task = session.dataTask(with: request) { _, _, _ in
            // Zero PII logging: không ghi log phản hồi hay token.
            completion()
            session.finishTasksAndInvalidate()
        }
        self.receiptTask = task
        task.resume()
    }

    private func checkIsStale(occurredAtIso: String?) -> Bool {
        guard let raw = occurredAtIso, !raw.isEmpty else { return false }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let parsed = formatter.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
        guard let occurredDate = parsed else { return false }
        return Date().timeIntervalSince(occurredDate) > Self.staleTtlSeconds
    }

    private func stringValue(_ dict: [AnyHashable: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = dict[key] as? String, !value.isEmpty {
                return value
            }
        }
        return nil
    }
}
