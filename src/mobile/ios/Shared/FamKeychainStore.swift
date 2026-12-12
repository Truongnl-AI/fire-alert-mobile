import Foundation
import Security

/// Kho lưu trữ bảo mật dùng chung giữa `Runner` (AppDelegate) và
/// `NotificationServiceExtension` trên iOS (`FAM-DEV-005C`).
///
/// Thiết kế bảo mật:
/// - `accessToken` (bí mật) lưu trong iOS Keychain (`kSecClassGenericPassword`)
///   với `kSecAttrAccessGroup` chia sẻ qua App Group `group.com.fam.firealert`
///   và `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` để NSE có thể đọc
///   khi iPhone đang khóa màn hình sau lần mở khóa đầu tiên.
/// - `apiBaseUrl` và `deviceId` (không nhạy cảm) lưu trong App Group `UserDefaults`.
/// - Tuyệt đối không ghi log token hoặc PII.
final class FamKeychainStore {

    static let shared = FamKeychainStore()

    static let appGroupSuiteName = "group.com.fam.firealert"
    static let keychainService = "com.fam.firealert.native"

    private static let keyApiBaseUrl = "api_base_url"
    private static let keyDeviceId = "device_id"
    private static let keyApnsToken = "apns_token"
    private static let keychainAccountAccessToken = "access_token"

    struct Credentials {
        let apiBaseUrl: String
        let deviceId: String
        let accessToken: String
    }

    private let accessGroup: String?

    /// Khởi tạo store. `keychainAccessGroup` có thể truyền `$(AppIdentifierPrefix)group.com.fam.firealert`
    /// hoặc đọc từ Info.plist key `FamKeychainAccessGroup`; mặc định `group.com.fam.firealert`.
    init(keychainAccessGroup: String? = nil) {
        if let explicit = keychainAccessGroup, !explicit.isEmpty {
            self.accessGroup = explicit
        } else if let fromPlist = Bundle.main.object(forInfoDictionaryKey: "FamKeychainAccessGroup") as? String,
                  !fromPlist.isEmpty {
            self.accessGroup = fromPlist
        } else {
            self.accessGroup = Self.appGroupSuiteName
        }
    }

    @discardableResult
    func saveCredentials(apiBaseUrl: String, deviceId: String, accessToken: String) -> Bool {
        let trimmedBase = apiBaseUrl.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let trimmedDevice = deviceId.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines)

        if let defaults = UserDefaults(suiteName: Self.appGroupSuiteName) {
            defaults.set(trimmedBase, forKey: Self.keyApiBaseUrl)
            defaults.set(trimmedDevice, forKey: Self.keyDeviceId)
        }

        return writeKeychainSecret(accessToken, account: Self.keychainAccountAccessToken)
    }

    func loadCredentials() -> Credentials? {
        guard let defaults = UserDefaults(suiteName: Self.appGroupSuiteName),
              let baseUrl = defaults.string(forKey: Self.keyApiBaseUrl),
              let deviceId = defaults.string(forKey: Self.keyDeviceId),
              let token = readKeychainSecret(account: Self.keychainAccountAccessToken),
              !baseUrl.isEmpty, !deviceId.isEmpty, !token.isEmpty
        else {
            return nil
        }

        return Credentials(
            apiBaseUrl: baseUrl,
            deviceId: deviceId,
            accessToken: token
        )
    }

    func clearCredentials() {
        if let defaults = UserDefaults(suiteName: Self.appGroupSuiteName) {
            defaults.removeObject(forKey: Self.keyApiBaseUrl)
            defaults.removeObject(forKey: Self.keyDeviceId)
        }
        deleteKeychainSecret(account: Self.keychainAccountAccessToken)
    }

    func saveApnsToken(_ tokenHex: String) {
        guard !tokenHex.isEmpty, let defaults = UserDefaults(suiteName: Self.appGroupSuiteName) else {
            return
        }
        defaults.set(tokenHex, forKey: Self.keyApnsToken)
    }

    func loadApnsToken() -> String? {
        UserDefaults(suiteName: Self.appGroupSuiteName)?.string(forKey: Self.keyApnsToken)
    }

    // MARK: - Private Keychain Helpers (Zero PII Logging)

    private func baseKeychainQuery(account: String) -> [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.keychainService,
            kSecAttrAccount as String: account
        ]
        if let group = accessGroup, !group.isEmpty {
            query[kSecAttrAccessGroup as String] = group
        }
        return query
    }

    private func writeKeychainSecret(_ secret: String, account: String) -> Bool {
        guard let data = secret.data(using: .utf8) else { return false }

        // Xóa bản ghi cũ nếu đã tồn tại để đảm bảo cập nhật sạch.
        deleteKeychainSecret(account: account)

        var addQuery = baseKeychainQuery(account: account)
        addQuery[kSecValueData as String] = data
        addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly

        let status = SecItemAdd(addQuery as CFDictionary, nil)
        return status == errSecSuccess
    }

    private func readKeychainSecret(account: String) -> String? {
        var query = baseKeychainQuery(account: account)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    private func deleteKeychainSecret(account: String) {
        let query = baseKeychainQuery(account: account)
        SecItemDelete(query as CFDictionary)
    }
}
