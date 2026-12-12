import Flutter
import UIKit
import UserNotifications

/// iOS AppDelegate cung cấp cầu nối Flutter <-> Native (`com.fam.firealert/push`)
/// và đồng bộ bảo mật `accessToken` qua `FamKeychainStore` (App Group `group.com.fam.firealert`).
@main
@objc class AppDelegate: FlutterAppDelegate, FlutterStreamHandler {

    private static let methodChannelName = "com.fam.firealert/push"
    private static let eventChannelName = "com.fam.firealert/push_events"

    private var eventSink: FlutterEventSink?
    private var initialAlertPayload: [String: Any]?

    override func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        GeneratedPluginRegistrant.register(with: self)

        UNUserNotificationCenter.current().delegate = self

        if let remoteUserInfo = launchOptions?[.remoteNotification] as? [AnyHashable: Any] {
            initialAlertPayload = extractAlertPayload(from: remoteUserInfo)
        }

        if let controller = window?.rootViewController as? FlutterViewController {
            let methodChannel = FlutterMethodChannel(
                name: Self.methodChannelName,
                binaryMessenger: controller.binaryMessenger
            )
            methodChannel.setMethodCallHandler { [weak self] call, result in
                self?.handleMethodCall(call, result: result)
            }

            let eventChannel = FlutterEventChannel(
                name: Self.eventChannelName,
                binaryMessenger: controller.binaryMessenger
            )
            eventChannel.setStreamHandler(self)
        }

        application.registerForRemoteNotifications()
        return super.application(application, didFinishLaunchingWithOptions: launchOptions)
    }

    // MARK: - FlutterStreamHandler

    func onListen(withArguments arguments: Any?, eventSink events: @escaping FlutterEventSink) -> FlutterError? {
        self.eventSink = events
        return nil
    }

    func onCancel(withArguments arguments: Any?) -> FlutterError? {
        self.eventSink = nil
        return nil
    }

    // MARK: - MethodChannel Handler (`com.fam.firealert/push`)

    private func handleMethodCall(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
        switch call.method {
        case "syncNativeCredentials":
            guard let args = call.arguments as? [String: Any],
                  let apiBaseUrl = (args["api_base_url"] ?? args["apiBaseUrl"]) as? String,
                  let deviceId = (args["device_id"] ?? args["deviceId"]) as? String,
                  let accessToken = (args["access_token"] ?? args["accessToken"]) as? String,
                  !apiBaseUrl.isEmpty, !deviceId.isEmpty, !accessToken.isEmpty
            else {
                result(FlutterError(code: "INVALID_ARGS", message: "Missing required credentials fields.", details: nil))
                return
            }

            let saved = FamKeychainStore.shared.saveCredentials(
                apiBaseUrl: apiBaseUrl,
                deviceId: deviceId,
                accessToken: accessToken
            )
            if saved {
                result(nil)
            } else {
                result(FlutterError(code: "KEYCHAIN_ERROR", message: "Unable to persist token in shared Keychain.", details: nil))
            }

        case "clearNativeCredentials":
            FamKeychainStore.shared.clearCredentials()
            result(nil)

        case "getPushToken":
            result(FamKeychainStore.shared.loadApnsToken())

        case "getInitialAlertPayload":
            let payload = initialAlertPayload
            initialAlertPayload = nil
            result(payload)

        case "inspectReadiness":
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                var timeSensitive = false
                if #available(iOS 15.0, *) {
                    timeSensitive = (settings.timeSensitiveSetting == .enabled)
                }
                let criticalAllowed: Bool
                if #available(iOS 12.0, *) {
                    criticalAllowed = (settings.criticalAlertSetting == .enabled)
                } else {
                    criticalAllowed = false
                }
                let soundEnabled = (settings.soundSetting == .enabled)

                DispatchQueue.main.async {
                    result([
                        "time_sensitive_enabled": timeSensitive,
                        "critical_alerts_enabled": criticalAllowed,
                        "battery_optimization_exempt": true,
                        "sound_enabled": soundEnabled,
                        "full_screen_intent_allowed": false
                    ])
                }
            }

        case "openNativeSettings":
            if let url = URL(string: UIApplication.openSettingsURLString),
               UIApplication.shared.canOpenURL(url) {
                UIApplication.shared.open(url, options: [:], completionHandler: nil)
            }
            result(nil)

        case "requestAppleCriticalAlerts":
            // DEFERRED_FOR_TRIAL: Chỉ kích hoạt khi có entitlement chính thức từ Apple.
            result(false)

        default:
            result(FlutterMethodNotImplemented)
        }
    }

    // MARK: - APNs Token & Notification Callbacks

    override func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        let tokenHex = deviceToken.map { String(format: "%02x", $0) }.joined()
        FamKeychainStore.shared.saveApnsToken(tokenHex)
        super.application(application, didRegisterForRemoteNotificationsWithDeviceToken: deviceToken)
    }

    override func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        if let payload = extractAlertPayload(from: notification.request.content.userInfo) {
            eventSink?(payload)
        }
        if #available(iOS 14.0, *) {
            completionHandler([.banner, .sound, .list])
        } else {
            completionHandler([.alert, .sound])
        }
    }

    override func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        if let payload = extractAlertPayload(from: response.notification.request.content.userInfo) {
            if let sink = eventSink {
                sink(payload)
            } else {
                initialAlertPayload = payload
            }
        }
        completionHandler()
    }

    private func extractAlertPayload(from userInfo: [AnyHashable: Any]) -> [String: Any]? {
        let fam = (userInfo["fam"] as? [String: Any]) ?? (userInfo as? [String: Any]) ?? [:]
        guard !fam.isEmpty else { return nil }

        var payload: [String: Any] = [:]
        let keys = [
            "alarmEventId", "alarm_event_id",
            "deliveryId", "delivery_id",
            "incidentId", "incident_id",
            "eventType", "event_type",
            "buildingId", "building_id",
            "buildingName", "building_name",
            "floorId", "floor_id", "floor_name",
            "zoneId", "zone_id", "zone_name",
            "occurredAt", "gateway_observed_at", "gatewayOccurredAt",
            "summaryMessage", "summary_message"
        ]
        for key in keys {
            if let val = fam[key] {
                payload[key] = val
            }
        }
        return payload.isEmpty ? nil : payload
    }
}
