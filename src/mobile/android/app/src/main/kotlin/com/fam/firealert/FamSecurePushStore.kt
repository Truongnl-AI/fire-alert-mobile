package com.fam.firealert

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * Kho lưu trữ bảo mật cho Android Native Push Layer sử dụng AndroidX Security
 * `EncryptedSharedPreferences` (`AES256_GCM` MasterKey + `AES256_SIV` key + `AES256_GCM` value).
 *
 * Dùng chung giữa `MainActivity` (MethodChannel sync từ Flutter) và
 * `FamFirebaseMessagingService` (gửi best-effort receipt `DELIVERED_TO_DEVICE_APP`).
 * Tuyệt đối không ghi log token hay bất kỳ dữ liệu PII nào.
 */
class FamSecurePushStore(context: Context) {

    companion object {
        private const val ENCRYPTED_PREFS_FILE = "fam_native_push_secure_prefs"
        private const val KEY_API_BASE_URL = "api_base_url"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_FCM_TOKEN = "fcm_token"
    }

    private val appContext: Context = context.applicationContext

    private val encryptedPrefs: SharedPreferences by lazy {
        val masterKey = MasterKey.Builder(appContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        EncryptedSharedPreferences.create(
            appContext,
            ENCRYPTED_PREFS_FILE,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    fun saveCredentials(apiBaseUrl: String, deviceId: String, accessToken: String) {
        encryptedPrefs.edit()
            .putString(KEY_API_BASE_URL, apiBaseUrl.trim().trimEnd('/'))
            .putString(KEY_DEVICE_ID, deviceId.trim())
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .apply()
    }

    fun clearCredentials() {
        encryptedPrefs.edit()
            .remove(KEY_API_BASE_URL)
            .remove(KEY_DEVICE_ID)
            .remove(KEY_ACCESS_TOKEN)
            .apply()
    }

    fun getApiBaseUrl(): String? = encryptedPrefs.getString(KEY_API_BASE_URL, null)

    fun getDeviceId(): String? = encryptedPrefs.getString(KEY_DEVICE_ID, null)

    fun getAccessToken(): String? = encryptedPrefs.getString(KEY_ACCESS_TOKEN, null)

    fun saveFcmToken(token: String) {
        encryptedPrefs.edit()
            .putString(KEY_FCM_TOKEN, token)
            .apply()
    }

    fun getFcmToken(): String? = encryptedPrefs.getString(KEY_FCM_TOKEN, null)
}
