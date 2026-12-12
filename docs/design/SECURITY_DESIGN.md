# Thiết kế Chi tiết Bảo mật & An toàn Hệ thống (Security Design)

**Dự án:** Fire Alert Mobile System (`FAM`)  
**Mã nhiệm vụ:** `FAM-DES-SEC` (Phase 1 Detailed Design – Security Design)  
**Vai trò thực hiện:** UADF Security Engineer (`UADF-SEC-001`)  
**Phạm vi:** AWS Singapore (`ap-southeast-1`) Trial/MVP + Lộ trình nâng cấp Production (Production Hardening Path); Tích hợp Building-level Dry Contact (Read-Only) + Dry Contact Simulator.  
**Trạng thái tài liệu:** Phase 1 Detailed Design Specification (Ready for Technical Lead Cross-Review)

> **Ranh giới An toàn Bắt buộc (`[CONFIRMED]`):**  
> 1. Ứng dụng di động `FAM` chỉ là **kênh thông báo bổ trợ (supplementary notification channel)**, tuyệt đối không thay thế FACP hoặc hệ thống báo cháy/sơ tán đã kiểm định.  
> 2. Dữ liệu từ FACP sang Integration Gateway là **một chiều / chỉ đọc (Read-Only)** qua tiếp điểm khô cách ly quang/điện học; cấm tuyệt đối mọi lệnh điều khiển ngược về FACP.  
> 3. Tuyệt đối **không tự động phân loại** `UNKNOWN_EVENT` thành `FIRE_ALARM`.  
> 4. Sự cố mạng, lỗi Cloud hoặc tấn công mạng vào `FAM` không được ảnh hưởng đến hoạt động của FACP (**Fail-Safe Independence**).

---

## Baseline Thiết kế Chuẩn (Canonical Baseline Alignment) `[CONFIRMED]`

| Hạng mục | Giá trị chuẩn bắt buộc |
| :--- | :--- |
| **Cloud Region (Trial/MVP)** | AWS Singapore (`ap-southeast-1`) |
| **Integration Scope (MVP)** | Building-level Dry Contact (Optically Isolated, Read-Only) + Dry Contact Simulator |
| **Canonical `event_type` Enum (9 giá trị)** | `FIRE_ALARM`, `PRE_ALARM`, `SUPERVISORY`, `FAULT_TROUBLE`, `TEST_DRILL`, `RESET_SILENCE`, `ALL_CLEAR`, `SYSTEM_HEARTBEAT`, `UNKNOWN_EVENT` |
| **Canonical RBAC Roles (4 vai trò)** | `SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`, `END_USER` |
| **Heartbeat Interval** | `30s` |
| **`GATEWAY_OFFLINE` Threshold** | `90s` (3 chu kỳ heartbeat liên tiếp không phản hồi) |
| **Stale Replay Window** | `300s` (5 phút) |
| **Maintenance Mode TTL** | Mặc định `2h`, tối đa `4h` (bắt buộc xác thực MFA) |
| **Gateway Kill-Switch SLA** | `< 5s` (hiệu lực thu hồi trên toàn bộ Ingestion workers) |

---

## 1. Kiến trúc Bảo mật & Ranh giới Tin cậy (Security Architecture & Trust Boundaries)

### 1.1. Sơ đồ Kiến trúc Bảo mật & Trust Boundaries `[PROPOSED]`

```mermaid
flowchart LR
    subgraph TB1["TB-1: OT / Certified Fire Domain"]
        FACP["Certified FACP<br/>(Auxiliary Dry Contact)"]
        SIM["Dry Contact Simulator<br/>(Trial/Dev Only - Isolated CA)"]
    end

    subgraph TB2["TB-2: Edge / Building Network (Isolated VLAN)"]
        OPTO["Opto-Isolator / Galvanic Relay<br/>(1-Way Read-Only)"]
        GW["Integration Gateway<br/>(Per-Device X.509, Outbound Only)"]
    end

    subgraph TB3["TB-3: Untrusted Public Internet"]
        WAN["Building ISP Fiber +<br/>4G/5G LTE Failover"]
    end

    subgraph TB4["TB-4: AWS Cloud VPC (ap-southeast-1)"]
        WAF["AWS WAF + Shield<br/>(Public API & Admin Portal)"]
        ING["mTLS Ingestion Endpoint<br/>(Dedicated Gateway Domain)"]
        CORE["Core Backend API &<br/>Event Classification Engine"]
        QUEUE["Priority Queue (SQS)<br/>(FIRE_ALARM Priority)"]
        DB[("PostgreSQL (RDS)<br/>AES-256 KMS + RLS + Append-Only Audit")]
        REDIS[("Redis Cache<br/>Revocation / Nonce / Heartbeat")]
        SEC["AWS KMS &<br/>Secrets Manager"]
        WORM[("S3 Audit Archive<br/>Object Lock WORM (Prod)")]
    end

    subgraph TB5["TB-5: External Push & Fallback Providers"]
        PUSH["APNs / FCM<br/>(Zero Sensitive PII Payload)"]
        SMS["SMS / Voice Fallback<br/>(Operator Escalation)"]
    end

    subgraph TB6["TB-6: Client Devices"]
        MOB["Mobile App (iOS/Android)<br/>(JWT + Keychain/Keystore)"]
        ADM["Admin / Operator Web Portal<br/>(Mandatory TOTP MFA)"]
    end

    FACP -->|"1-Way Electrical Signal"| OPTO
    OPTO -->|"Read-Only DI"| GW
    SIM -.->|"Non-Prod mTLS Only"| ING
    GW -->|"Outbound mTLS 1.3 + Signed Payload"| WAN
    WAN -->|"Inbound Closed on GW"| ING
    ING --> REDIS
    ING --> QUEUE
    QUEUE --> CORE
    CORE --> DB
    CORE --> REDIS
    CORE --> SEC
    DB -.->|"Hash-Chained Export"| WORM
    CORE -->|"TLS 1.3"| PUSH
    CORE -->|"TLS 1.3"| SMS
    PUSH --> MOB
    MOB <-->|"TLS 1.3 + JWT"| WAF
    ADM <-->|"TLS 1.3 + Session/JWT + MFA"| WAF
    WAF --> CORE
```

### 1.2. Ma trận Kiểm soát qua Ranh giới Tin cậy (Trust Boundary Control Matrix) `[PROPOSED]`

| Ranh giới | Luồng dữ liệu | Giao thức & Xác thực | Kiểm soát cốt lõi | Nguyên tắc Fail-Safe |
| :--- | :--- | :--- | :--- | :--- |
| **TB-1 → TB-2** | FACP → Gateway | Dry Contact (NO/NC) qua Opto-Isolator | Cách ly điện học hoàn toàn; 100% chỉ đọc; nguồn Gateway độc lập | Lỗi Gateway không gây Fault/Trouble cho FACP |
| **TB-2 → TB-4** | Gateway → Ingestion | Outbound-only **mTLS 1.3** + ECDSA/HMAC payload signature | Đóng 100% Inbound trên Gateway; xác minh `cert ↔ gateway_id ↔ building_id`; anti-replay | Mất WAN chuyển 4G/5G; sau `90s` báo `GATEWAY_OFFLINE` |
| **TB-6 → TB-4** | Mobile/Web → API | **TLS 1.3** + JWT (`RS256`) + MFA (Admin/Operator) | AWS WAF, Rate Limiting, RBAC/ABAC + Tenant Isolation (`building_id`) | Không thể tác động xuống Gateway/FACP |
| **TB-4 → TB-5** | Core → APNs/FCM/SMS | **TLS 1.3** + Provider Auth Keys (từ Secrets Manager) | Zero sensitive PII trong Push payload; Delivery Telemetry | Lỗi Push kích hoạt fallback SMS/Voice cho Operator |

### 1.3. Phân tách Lộ trình Trial/MVP và Production Hardening `[PROPOSED]`

| Hạng mục | AWS `ap-southeast-1` Trial / MVP | Production Hardening Path |
| :--- | :--- | :--- |
| **Gateway PKI** | Self-managed Root CA (offline) + Issuing CA (private key trong AWS KMS / Secrets Manager) | **AWS Private CA (ACM PCA)** tích hợp tự động rotate chứng chỉ |
| **Gateway Key Storage** | Encrypted filesystem trên Edge Gateway + hạn chế quyền OS | Hardware-backed **TPM 2.0 / ATECC608 Secure Element** + Secure Boot + Read-Only RootFS |
| **Audit Immutability** | PostgreSQL Append-Only table (`INSERT/SELECT` only) + Hash-Chaining (`SHA-256`) | Bổ sung xuất định kỳ sang **AWS S3 Object Lock (Compliance Mode – WORM)** |
| **Mobile Integrity** | JWT + Refresh Token Rotation + Keychain/Keystore + Device Binding | Bổ sung **Apple App Attest** & **Google Play Integrity API** bắt buộc |
| **DDoS / WAF** | AWS WAF Managed Rules + AWS Shield Standard | AWS WAF Custom Rules + Bot Control + AWS Shield Advanced (nếu quy mô lớn) |

---

## 2. Thiết kế PKI & mTLS cho Integration Gateway (Gateway PKI & mTLS Design)

### 2.1. Kiến trúc PKI & Hồ sơ Chứng chỉ X.509 `[PROPOSED]`

- **Phân cấp CA:**
  - `FAM-Root-CA` (Offline, thời hạn 10 năm): Chỉ dùng để ký Intermediate CA.
  - `FAM-Gateway-Issuing-CA` (Online trong KMS/ACM PCA, thời hạn 3 năm): Cấp chứng chỉ X.509 riêng biệt cho từng Gateway thật.
  - `FAM-Simulator-CA` (Tách biệt hoàn toàn): Chỉ cấp chứng chỉ cho **Dry Contact Simulator** ở môi trường Trial/Dev; tuyệt đối không thêm vào Truststore của Production Ingestion.
- **Hồ sơ Chứng chỉ Per-Gateway (X.509 v3):**
  - **Thuật toán khóa:** `ECDSA P-256` (`prime256v1`) để tối ưu tài nguyên thiết bị biên và bảo mật cao.
  - **Subject DN:** `CN=gw-{gateway_id}.fam.internal, OU=bldg-{building_id}, O=FAM-Platform`
  - **Subject Alternative Name (SAN URI):** `urn:fam:gateway:{gateway_id}:building:{building_id}`
  - **Extended Key Usage:** `clientAuth` (chỉ cho phép xác thực client).
  - **Thời hạn hiệu lực:** `90 ngày` (khuyến nghị `30–90 ngày` ở Production).

### 2.2. Ràng buộc Định danh 3 Lớp (`cert ↔ gateway_id ↔ building_id`) `[PROPOSED]`

Tại tầng Ingestion Endpoint (API Gateway Custom Domain với mTLS hoặc NLB/ALB pass-through đến Ingestion Service):
1. Xác thực chuỗi chứng chỉ client (chain verification) với Truststore hợp lệ.
2. Trích xuất `cert_sha256_fingerprint` và `SAN URI` từ TLS handshake context.
3. Đối chiếu với bản ghi thiết bị trong Redis/PostgreSQL (`gateways` table):
   - `cert_sha256_fingerprint` phải khớp chứng chỉ đang `ACTIVE` của `gateway_id`.
   - `gateway_id` phải thuộc đúng `building_id` khai báo trong payload sự kiện.
   - `gateway.status` phải khác `REVOKED` / `SUSPENDED`.
4. Nếu bất kỳ điều kiện nào không khớp → từ chối ngay `403 Forbidden`, ngắt kết nối và ghi sự kiện an ninh `SECURITY_IDENTITY_MISMATCH`.

### 2.3. Vòng đời Chứng chỉ: Provisioning, Rotation & Instant Kill-Switch (`< 5s`) `[PROPOSED]`

- **Controlled Provisioning:** Thiết bị mới sử dụng token/bootstrap cert dùng 1 lần (TTL `24h`), gửi CSR lên hệ thống; `SUPER_ADMIN` phê duyệt gán `gateway_id` vào `building_id` trước khi kích hoạt trạng thái `ACTIVE`.
- **Automated Rotation:** Khi chứng chỉ còn `< 20 ngày` hiệu lực, Gateway tự động sinh cặp khóa mới và gửi CSR qua kênh mTLS hiện hữu đến `/v1/gateway/cert/renew`. Hệ thống hỗ trợ **overlap window 7 ngày** (cả cert cũ và cert mới cùng hợp lệ trong thời gian chuyển đổi) rồi tự động thu hồi cert cũ.
- **Instant Kill-Switch (`< 5s`):** Cho phép `SUPER_ADMIN` hoặc `BUILDING_ADMIN` (trong phạm vi tòa nhà mình, yêu cầu Step-Up MFA) vô hiệu hóa tức thời một Gateway bị nghi ngờ xâm nhập hoặc phát báo động giả.

```mermaid
sequenceDiagram
    participant Admin as Admin Portal (MFA)
    participant Core as Core Backend API
    participant DB as PostgreSQL
    participant Redis as Redis Cache & Pub/Sub
    participant Ing as Ingestion Workers (mTLS)
    participant GW as Compromised Gateway

    Admin->>Core: POST /v1/admin/gateways/{id}/kill-switch (Step-Up MFA)
    Core->>DB: UPDATE gateways SET status='REVOKED', revoked_at=NOW()
    Core->>DB: INSERT audit_logs (GATEWAY_KILL_SWITCH_TRIGGERED)
    Core->>Redis: SET revoked:gw:{id} & revoked:cert:{fp} (TTL > cert_exp)
    Core->>Redis: PUBLISH sec:gateway_revoked {gateway_id, cert_fp}
    Redis-->>Ing: Push invalidation (< 500ms)
    Ing->>Ing: Evict local cache & close active keep-alive socket
    GW->>Ing: POST /v1/ingest/events (mTLS event)
    Ing-->>GW: 403 Forbidden (GATEWAY_REVOKED) [< 5s total SLA]
    Core-->>Admin: 200 OK (Kill-Switch Active)
```

---

## 3. Đặc tả Toàn vẹn Sự kiện & Chống Phát lại (Event Integrity & Anti-Replay Specification)

### 3.1. Chuỗi Ký Chuẩn (Canonical Signing String) `[PROPOSED]`

Ngoài lớp mã hóa đường truyền mTLS 1.3, mọi bản tin sự kiện từ Gateway đều được ký ở tầng ứng dụng để đảm bảo toàn vẹn đầu-cuối (end-to-end integrity) và phục vụ kiểm chứng audit về sau:

- **Thuật toán:** `ECDSA-SHA256` (dùng khóa riêng trên Gateway – ưu tiên Production) hoặc `HMAC-SHA256` (dùng per-gateway signing secret 256-bit lưu trong AWS Secrets Manager – hỗ trợ MVP & Simulator).
- **Cấu trúc Canonical Signing String** (các trường nối bằng ký tự xuống dòng `\n`, mã hóa UTF-8, không khoảng trắng thừa):
  ```text
  v1
  {gateway_id}
  {building_id}
  {event_id}
  {event_type}
  {sequence_no}
  {event_timestamp_utc}
  {nonce}
  {sha256_hex(canonical_json_payload)}
  ```
- **HTTP Headers bắt buộc:**
  - `X-FAM-Signature-Alg`: `ECDSA-SHA256` hoặc `HMAC-SHA256`
  - `X-FAM-Signature`: Chữ ký mã hóa Base64URL
  - `X-FAM-Key-Id`: Mã định danh khóa ký (`cert_fp` hoặc `hmac_key_version`)
  - `X-FAM-Idempotency-Key`: `{gateway_id}:{event_id}`

### 3.2. Quy trình Kiểm tra Chống Phát lại (Anti-Replay Validation Pipeline) `[PROPOSED]`

| Bước | Thành phần kiểm tra | Quy tắc xử lý | Hành động khi vi phạm |
| :---: | :--- | :--- | :--- |
| **1** | **mTLS & Kill-Switch** | Cert hợp lệ, không nằm trong `revoked:gw:*`, khớp `gateway_id` & `building_id` | Từ chối `403 Forbidden`, ghi `SECURITY_AUTH_FAILED` |
| **2** | **Payload Signature** | Xác minh chữ ký `X-FAM-Signature` trên Canonical Signing String | Từ chối `401 Unauthorized`, ghi `INVALID_SIGNATURE` + cảnh báo SOC |
| **3** | **Nonce & Idempotency** | Kiểm tra `SETNX idem:{gateway_id}:{event_id}` và `nonce:{gateway_id}:{nonce}` (Redis TTL `24h`) + DB unique constraint | Nếu trùng `event_id`: trả `200 OK` (idempotent, **không** phát lại push). Nếu trùng `nonce` với `event_id` khác: từ chối `409` + ghi `REPLAY_SUSPECTED` |
| **4** | **Timestamp Window (`300s`)** | Tính `delta = server_utc - event_timestamp_utc`:<br>• `-60s <= delta <= 60s`: Realtime hợp lệ.<br>• `60s < delta <= 300s`: Gắn cờ `DELAYED_EVENT` (vẫn xử lý `FIRE_ALARM`, kèm hiển thị thời điểm gốc & cảnh báo độ trễ).<br>• `delta > 300s` (Stale Replay) hoặc `delta < -60s` (Future clock): Quá ngưỡng an toàn. | Với sự kiện `> 300s` hoặc lệch tương lai `> 60s`: **Không** phát push khẩn cấp tới `END_USER`; lưu Audit Log với trạng thái `REJECTED_STALE_REPLAY` và tạo cảnh báo kỹ thuật cho `OPERATOR` |
| **5** | **Monotonic `sequence_no`** | `sequence_no` là số nguyên 64-bit tăng đơn điệu lưu trên bộ nhớ bền vững của Gateway. So sánh với `last_sequence_no`:<br>• `seq == last + 1`: Bình thường.<br>• `seq > last + 1`: Chấp nhận sự kiện, ghi cảnh báo `SEQUENCE_GAP_DETECTED`.<br>• `seq <= last`: Nghi vấn phát lại. | Nếu `seq <= last` và không phải bản tin retry trùng `event_id`: từ chối `409 Conflict` + ghi `REPLAY_SEQUENCE_VIOLATION` |

### 3.3. Quy tắc An toàn & Bảo mật theo 9 `event_type` Chuẩn `[CONFIRMED]` / `[PROPOSED]`

| `event_type` | Nguồn phát sinh hợp lệ | Quy tắc kiểm soát bảo mật & an toàn |
| :--- | :--- | :--- |
| `FIRE_ALARM` | Gateway (tín hiệu Dry Contact Fire) | Hàng đợi ưu tiên cao nhất; phát tới toàn bộ `END_USER`, `OPERATOR`, `BUILDING_ADMIN` của `building_id` (trừ khi tòa nhà đang trong `Maintenance Mode` hợp lệ có TTL) |
| `PRE_ALARM` | Gateway | Chỉ gửi tới `OPERATOR` và `BUILDING_ADMIN` (không phát đại trà `END_USER` ở MVP) |
| `SUPERVISORY` | Gateway | Cảnh báo giám sát kỹ thuật/tủ (ví dụ Tamper Switch, van/bơm nếu mở rộng) → chỉ gửi `OPERATOR` / `BUILDING_ADMIN` |
| `FAULT_TROUBLE` | Gateway / Cloud Monitor | Lỗi mạch phụ trợ, lỗi kết nối FACP hoặc `GATEWAY_OFFLINE` (`> 90s`) → chỉ gửi `OPERATOR` / `BUILDING_ADMIN` |
| `TEST_DRILL` | Gateway (trong Maintenance/Test Mode) hoặc Simulator | Bắt buộc gắn nhãn `[TEST/DIỄN TẬP]`; chỉ gửi nhóm tài khoản kiểm thử đăng ký trước |
| `RESET_SILENCE` | Gateway (chỉ đọc trạng thái từ FACP) | **Lưu ý:** Chỉ ghi nhận trạng thái FACP đã được reset/silence tại tủ; hệ thống `FAM` **không** tự phát `ALL_CLEAR` tới cư dân nếu chưa có xác nhận của quản lý |
| `ALL_CLEAR` | **Chỉ từ Admin Portal** (`BUILDING_ADMIN`/`OPERATOR` có Step-Up MFA) | Không chấp nhận từ Gateway; bắt buộc gắn `parent_incident_id` và ghi Audit Log |
| `SYSTEM_HEARTBEAT` | Gateway (chu kỳ `30s`) | Cập nhật `last_seen_at` trên Redis; mất 3 nhịp (`> 90s`) kích hoạt `GATEWAY_OFFLINE` |
| `UNKNOWN_EVENT` | Gateway / Classification Engine | **Cấm tuyệt đối nâng cấp thành `FIRE_ALARM`.** Lưu nguyên trạng raw payload vào Audit Log và đẩy hàng đợi kiểm tra kỹ thuật (`OPERATOR`) |

### 3.4. Cách ly Khóa & Dữ liệu của Dry Contact Simulator `[PROPOSED]`

- **Tách biệt CA & Key:** Simulator chỉ được cấp chứng chỉ từ `FAM-Simulator-CA` và signing key chỉ hợp lệ trong môi trường `dev/trial`. Production Ingestion Truststore **không chứa** `FAM-Simulator-CA`.
- **Cờ nhận diện cứng:** Mọi sự kiện từ Simulator bắt buộc có `source_mode = "SIMULATOR"`. Ingestion Production sẽ từ chối ngay bất kỳ bản tin nào mang cờ `SIMULATOR` hoặc đến từ chứng chỉ `OU=simulator`.
- **Phạm vi gửi tin:** Trong môi trường Trial, Simulator chỉ được phép trỏ tới `building_id` đánh dấu `is_sandbox = true` để loại trừ hoàn toàn rủi ro bắn nhầm sang tòa nhà thật.

---

## 4. Thiết kế Định danh, Xác thực & Phân quyền (Identity, Authentication & Authorization)

### 4.1. Xác thực Mobile App (`END_USER` & `OPERATOR` di động) `[PROPOSED]`

- **Giao thức:** OAuth 2.0 / OIDC với **PKCE** (triển khai trên Amazon Cognito hoặc Auth Service chuẩn `RS256` JWKS).
- **Vòng đời Token:**
  - `access_token` (JWT `RS256`): TTL ngắn **`15 phút`**, chứa claims `sub`, `role`, `authorized_building_ids`, `device_id`, `jti`.
  - `refresh_token` (Opaque token lưu hash trong DB): TTL `14 ngày` (tối đa `30 ngày`), bắt buộc bật **Refresh Token Rotation + Reuse Detection** (nếu refresh token cũ bị dùng lại → thu hồi toàn bộ phiên của thiết bị và cảnh báo người dùng).
- **Lưu trữ an toàn trên thiết bị:**
  - **iOS:** Lưu trong **iOS Keychain** với cờ `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` (không đồng bộ iCloud Backup).
  - **Android:** Lưu qua **Android Keystore** (EncryptedSharedPreferences / Hardware-backed MasterKey).
- **Device Binding & Chống chiếm đoạt Push Token:**
  - Push token (APNs/FCM) chỉ được đăng ký qua API đã xác thực và ràng buộc cứng `(user_id, device_id, platform, building_id)`.
  - Khi đăng ký cùng một `push_token` từ tài khoản mới → hệ thống tự động hủy liên kết với tài khoản cũ.
  - Khi `END_USER` đăng xuất, bị khóa tài khoản hoặc bị xóa khỏi danh sách cư dân tòa nhà → thu hồi ngay `push_token` và vô hiệu hóa phiên.
  - **Production Hardening:** Bật xác thực toàn vẹn thiết bị bằng **Apple App Attest** (iOS) và **Google Play Integrity API** (Android) tại bước đăng nhập và đăng ký push token.

### 4.2. Xác thực Admin & Operator Web Portal (`SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`) `[PROPOSED]`

- **Bắt buộc TOTP MFA:** Toàn bộ tài khoản `SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR` bắt buộc kích hoạt **TOTP MFA** (RFC 6238) ngay lần đăng nhập đầu tiên. Mọi Admin API kiểm tra nghiêm ngặt claim `mfa_verified === true`.
- **Step-Up MFA (Xác thực lại OTP trong vòng 5 phút gần nhất)** bắt buộc cho 04 thao tác rủi ro cao:
  1. Bật/tắt **Maintenance Mode** (TTL mặc định `2h`, tối đa `4h`, bắt buộc nhập lý do).
  2. Phát hành thông báo `ALL_CLEAR` / đính chính báo động giả.
  3. Kích hoạt **Gateway Kill-Switch** (`< 5s`).
  4. Cấp phát/thu hồi chứng chỉ Gateway hoặc thay đổi phân quyền `SUPER_ADMIN` / `BUILDING_ADMIN`.
- **Kiểm soát phiên & Chống Brute-Force:**
  - Mật khẩu tối thiểu 12 ký tự (theo NIST SP 800-63B), băm bằng **Argon2id** (hoặc bcrypt cost >= 12).
  - Khóa tạm thời 15 phút sau 5 lần nhập sai mật khẩu hoặc mã OTP; idle session timeout `15–30 phút`; cookie phiên gắn `HttpOnly; Secure; SameSite=Strict`.

### 4.3. Ma trận Phân quyền RBAC + ABAC & Cách ly Tenant (`building_id`) `[CONFIRMED]` / `[PROPOSED]`

| Tài nguyên / Hành động | `SUPER_ADMIN` | `BUILDING_ADMIN` | `OPERATOR` | `END_USER` | Ràng buộc ABAC / Tenant Isolation |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Quản lý danh mục Tòa nhà (Create/Delete) | **Full** | Deny | Deny | Deny | Toàn hệ thống (ghi Audit Log) |
| Cấu hình Tòa nhà & Danh sách cư dân | Read/Write | **Scoped Write** | Read Only | Self Profile | `resource.building_id == user.building_id` |
| Cấp phát / Rotate chứng chỉ Gateway | **Full (MFA)** | Read Status | Read Status | Deny | `SUPER_ADMIN` quản lý PKI |
| Kích hoạt Gateway Kill-Switch (`< 5s`) | **Full (Step-Up MFA)** | **Scoped (Step-Up MFA)** | Deny *(Request)* | Deny | `BUILDING_ADMIN` chỉ cô lập Gateway thuộc tòa nhà mình |
| Bật / Tắt Maintenance Mode (`2h`, max `4h`) | **Full (Step-Up MFA)** | **Scoped (Step-Up MFA)** | **Scoped (Step-Up MFA)** *(nếu được ủy quyền)* | Deny | Bắt buộc MFA + Auto-Expiry TTL ≤ `4h` |
| Xem sự kiện cháy, `PRE_ALARM`, `FAULT`, `UNKNOWN` | **All** | **Scoped** | **Scoped** | Chỉ `FIRE_ALARM`, `ALL_CLEAR`, `TEST_DRILL` | `END_USER` không xem được `UNKNOWN_EVENT` và lỗi kỹ thuật nội bộ |
| Xác nhận tiếp nhận sự cố (`ACK`) | Scoped | **Scoped** | **Scoped** | Optional (Safe status) | Gắn `user_id` + timestamp |
| Phát hành `ALL_CLEAR` / Đính chính | **Full (Step-Up MFA)** | **Scoped (Step-Up MFA)** | **Scoped (Step-Up MFA)** | Deny | Bắt buộc tham chiếu `incident_id` thuộc đúng `building_id` |
| Xem Audit Log | **All (Read-Only)** | **Scoped (Read-Only)** | Deny | Deny | **Không vai trò nào có quyền `UPDATE/DELETE` Audit Log** |

- **Thực thi Cách ly Tenant (Anti-BOLA/IDOR):**
  - Tầng API middleware luôn trích xuất `authorized_building_ids` từ JWT đã xác thực ở server-side (tuyệt đối không tin `building_id` truyền tự do từ client nếu không thuộc phạm vi quyền).
  - Tầng Database áp dụng **PostgreSQL Row-Level Security (RLS)** theo biến phiên `app.current_building_id` và `app.current_role` để tạo lớp phòng thủ chiều sâu (Defense in Depth).

---

## 5. Thiết kế Bảo vệ Dữ liệu & Quyền Riêng tư (Data Protection & Privacy Design)

### 5.1. Mã hóa & Quản lý Bí mật trên AWS (`ap-southeast-1`) `[PROPOSED]`

| Lớp bảo vệ | Giải pháp kỹ thuật | Ghi chú triển khai |
| :--- | :--- | :--- |
| **Encryption in Transit** | **TLS 1.3** (fallback tối thiểu TLS 1.2 với ECDHE + AES-256-GCM / ChaCha20-Poly1305) | Bật HSTS (`max-age=31536000; includeSubDomains`); mã hóa cả giao tiếp nội bộ VPC |
| **Encryption at Rest** | **AWS KMS (Customer Managed Keys – CMK)** + **AES-256** | Áp dụng cho RDS PostgreSQL, ElastiCache Redis, SQS, S3, EBS và toàn bộ automated snapshots; bật Automatic Key Rotation hàng năm |
| **Secrets Management** | **AWS Secrets Manager** (kết hợp IAM Role Least Privilege) | Lưu APNs `.p8` key, FCM service account JSON, RDS credentials, SMS/Voice API keys, Trial CA keys. Cấm lưu secret trong mã nguồn, Git hoặc plaintext env |

### 5.2. Tối giản PII & Chính sách Zero Sensitive PII trong Push Payload `[PROPOSED]`

- **Nguyên tắc Data Minimization:** Chỉ thu thập trường tối thiểu cho định tuyến cảnh báo (`full_name` tối giản hoặc biệt danh, `phone_number`/`email` để xác thực, `building_id`, `unit_code` tùy chọn, `role`, `push_token`).
- **Chính sách Push Payload (APNs / FCM):** Vì thông báo đẩy đi qua hạ tầng bên thứ ba (Apple/Google) và hiển thị trên màn hình khóa (lock screen), payload **tuyệt đối không chứa PII nhạy cảm** (không có họ tên cư dân, SĐT, email, số căn hộ chi tiết).
  - *Trường được phép trong Push Payload:* `incident_id`, `building_id`, `building_name`, `event_type`, `event_timestamp_utc`, `severity`, `title` (ví dụ: `"CẢNH BÁO CHÁY - Tòa nhà A"`), `body` (hướng dẫn sơ tán chung).
- **Che giấu PII trong Log (Log Redaction):** Middleware ghi log tự động che (mask) SĐT (`090***1234`), email (`a***@domain.com`), JWT và push token trước khi đẩy lên CloudWatch Logs.

### 5.3. Checklist Tuân thủ Nghị định 13/2023/NĐ-CP (PDPD) `[ASSUMED – cần pháp chế xác nhận]`

| # | Yêu cầu theo Nghị định 13/2023/NĐ-CP | Thiết kế kỹ thuật đáp ứng | Trạng thái |
| :---: | :--- | :--- | :---: |
| 1 | **Sự đồng ý rõ ràng (Explicit Consent)** | Màn hình onboarding ghi nhận `consent_version`, `consented_at`, mục đích xử lý dữ liệu; không chọn sẵn ô đồng ý | `[PROPOSED]` |
| 2 | **Quyền rút đồng ý & xóa dữ liệu** | API/quy trình cho phép `END_USER` hủy đăng ký; xóa PII trong `users` và hủy `push_token` ngay lập tức, đồng thời giữ bản ghi `audit_logs` sự cố cháy dưới dạng ẩn danh (`user_hash`) | `[PROPOSED]` |
| 3 | **Hồ sơ Đánh giá tác động (DPIA) & Chuyển dữ liệu ra nước ngoài** | Do AWS Trial/MVP đặt tại **Singapore (`ap-southeast-1`)** và dùng APNs/FCM, cần phối hợp Pháp chế lập hồ sơ DPIA & hồ sơ đánh giá chuyển dữ liệu xuyên biên giới trước khi mở rộng người dùng thật (hoặc đánh giá phương án hạ tầng trong nước cho Production) | `[UNKNOWN – cần pháp chế]` |
| 4 | **Phân định vai trò Bên Kiểm soát / Bên Xử lý dữ liệu** | Xác định rõ trong hợp đồng giữa Ban Quản Lý Tòa Nhà và đơn vị vận hành nền tảng `FAM` | `[UNKNOWN – cần pháp chế]` |

---

## 6. Nhật ký Kiểm toán Chống giả mạo & Giám sát An ninh (Tamper-Evident Audit Logging & Security Monitoring)

### 6.1. Phạm vi Hành động Bắt buộc Ghi Audit Log `[PROPOSED]`

Mọi bản ghi Audit Log bắt buộc chứa: `audit_id` (ULID), `timestamp_utc`, `actor_type` (`GATEWAY`/`USER`/`SYSTEM`), `actor_id`, `actor_role`, `building_id`, `action`, `resource_type`, `resource_id`, `result` (`SUCCESS`/`DENIED`/`FAILED`), `correlation_id`, `source_ip`, `metadata_diff` (trước/sau đã loại PII nhạy cảm), `prev_hash`, `record_hash`.

- **Nhóm sự kiện báo cháy:** Mọi bản tin nhận từ Gateway (kèm SHA-256 raw payload), kết quả kiểm tra mTLS/chữ ký/anti-replay, phân loại `event_type`, quyết định gửi/chặn (bao gồm lý do Maintenance Mode), phản hồi từ APNs/FCM/SMS và `ACK`.
- **Nhóm thay đổi cấu hình & quản trị:** Thêm/sửa/xóa tòa nhà, tài khoản, phân quyền; bật/tắt Maintenance Mode (kèm TTL & lý do); phát hành `ALL_CLEAR`; cấp phát/rotate/thu hồi chứng chỉ Gateway; kích hoạt Kill-Switch.
- **Nhóm sự kiện an ninh:** Đăng nhập thất bại, lỗi MFA, `SECURITY_IDENTITY_MISMATCH`, `INVALID_SIGNATURE`, `REPLAY_SUSPECTED`, `REJECTED_STALE_REPLAY`, `GATEWAY_OFFLINE (> 90s)`, `TAMPER_ALERT`.

### 6.2. Thiết kế Lưu trữ Chống giả mạo (Tamper-Evident Architecture) `[PROPOSED]`

1. **Tầng Database (Trial/MVP & Production):**
   - Bảng `audit_logs` áp dụng cơ chế **Append-Only**: tài khoản DB của ứng dụng chỉ được cấp quyền `INSERT` và `SELECT`; **thu hồi 100% quyền `UPDATE`, `DELETE`, `TRUNCATE`** (kể cả bằng DB trigger chặn sửa/xóa).
   - **Hash-Chaining:** Mỗi bản ghi tính `record_hash = SHA256(prev_hash || audit_id || timestamp_utc || action || payload_hash)` theo từng chuỗi `building_id` (hoặc global partition), cho phép kiểm toán viên phát hiện tức thì nếu có bản ghi bị xóa hoặc chỉnh sửa trực tiếp ở tầng lưu trữ.
2. **Tầng Lưu trữ Bất biến (Production Hardening):**
   - Xuất định kỳ batch log (mỗi 5–15 phút) kèm file chữ ký kiểm chứng lên **AWS S3 Bucket bật Object Lock chế độ Compliance (WORM)** với thời gian lưu trữ tối thiểu `1–3 năm` (chốt chính thức theo yêu cầu pháp lý `[UNKNOWN]`).
   - Tách biệt quyền AWS IAM (Separation of Duties): tài khoản vận hành ứng dụng không có quyền xóa bucket hoặc thay đổi chính sách retention của S3 WORM.

### 6.3. Quy tắc AWS WAF, Rate Limiting & Giám sát An ninh `[PROPOSED]`

| Endpoint / Nhóm | Giới hạn Rate Limit đề xuất | Quy tắc WAF & Bảo vệ bổ sung |
| :--- | :--- | :--- |
| **Auth / Login / MFA API** | `10 req / phút / IP` + lockout theo tài khoản | AWS Managed Core Rule Set, chặn credential stuffing, cảnh báo CloudWatch khi tăng đột biến `401/403` |
| **Mobile & Admin API** | `60–120 req / phút / user_id` | AWS WAF SQLi / XSS / Known Bad Inputs; giới hạn kích thước JSON body (`<= 64 KB`) |
| **Gateway Ingestion API (Dedicated)** | **Token bucket per-gateway có burst cao** (ví dụ `60 req/phút`, burst `30 req`) | Tách domain riêng khỏi Public API; yêu cầu mTLS tại edge; **Priority Queue ưu tiên tuyệt đối `FIRE_ALARM`** (không bao giờ drop `FIRE_ALARM` vì bão `HEARTBEAT` hoặc `FAULT_TROUBLE`) |

- **Giám sát CloudWatch / Security Alarms (Realtime):**
  - Cảnh báo ngay (`P1`) khi: `GATEWAY_OFFLINE > 90s`, phát hiện `INVALID_SIGNATURE` / `REPLAY_SUSPECTED` >= 3 lần trong 5 phút, kích hoạt `GATEWAY_KILL_SWITCH`, tỷ lệ lỗi APNs/FCM `> 15%` trong một sự cố `FIRE_ALARM`, hoặc phát hiện bất thường truy vấn chéo `building_id` (`403` spike).

### 6.4. Kịch bản Ứng phó Sự cố An ninh (Security Incident Response Playbook) `[PROPOSED]`

| Mã kịch bản | Sự cố | Thời gian phản ứng mục tiêu | Quy trình xử lý chuẩn |
| :--- | :--- | :---: | :--- |
| **IR-01** | **Gateway bị xâm nhập / phát báo cháy giả** | **`< 5 giây`** (cô lập logic) / `< 2 phút` (vật lý) | 1. Kích hoạt **Gateway Kill-Switch** (Step-Up MFA) thu hồi chứng chỉ.<br>2. Gọi điện phòng trực PCCC tòa nhà xác minh hiện trường.<br>3. Nếu xác nhận báo động giả, phát `ALL_CLEAR` / đính chính (MFA).<br>4. Yêu cầu kỹ thuật tòa nhà ngắt CB nguồn riêng & tháo cầu đấu Gateway.<br>5. Trích xuất Audit Log bất biến phục vụ điều tra nguyên nhân. |
| **IR-02** | **Chiếm đoạt tài khoản `SUPER_ADMIN` / `BUILDING_ADMIN`** | `< 5 phút` | 1. Khóa tài khoản và thu hồi toàn bộ JWT/Refresh Token/Session.<br>2. Rà soát Audit Log kiểm tra có bật Maintenance Mode trái phép, phát `ALL_CLEAR` giả hay thay đổi phân quyền không.<br>3. Khôi phục cấu hình an toàn, buộc reset mật khẩu & đăng ký lại TOTP MFA. |
| **IR-03** | **Tấn công Replay / DDoS vào Ingestion hoặc API** | Tự động (`< 1 giây` chặn) / `< 15 phút` điều tra | 1. Xác nhận Anti-Replay (nonce/sequence/`300s` window) và WAF đang chặn request độc hại.<br>2. Kiểm tra độ trễ hàng đợi ưu tiên `FIRE_ALARM` đảm bảo không bị nghẽn.<br>3. Chặn IP nguồn tấn công và kiểm tra sức khỏe các Gateway hợp lệ. |
| **IR-04** | **Mất kết nối diện rộng (`GATEWAY_OFFLINE > 90s`) hoặc APNs/FCM Outage** | `< 2 phút` | 1. Hệ thống tự động đẩy cảnh báo đỏ lên Dashboard và kích hoạt **fallback SMS/Voice** cho `OPERATOR` & `BUILDING_ADMIN`.<br>2. Xác minh trạng thái đường truyền Fiber/4G tại tòa nhà hoặc AWS/Apple/Google status.<br>3. Theo dõi khôi phục và đối soát các sự kiện nằm trong cửa sổ `300s` (tránh phát nhầm cảnh báo quá hạn). |
