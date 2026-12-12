# Phân tích Bảo mật và An toàn Hệ thống (Security & Safety Analysis)

**Dự án:** Fire Alert Mobile System (`FAM`)  
**Mã nhiệm vụ:** `FAM-SEC-001` (Task 6.5 – Security and Safety Analysis)  
**Vai trò thực hiện:** UADF Security Engineer (`UADF-SEC-001`)  
**Giai đoạn:** Phase 0 – Project Initialization & Technical Research  
**Trạng thái tài liệu:** Draft for Technical Lead Cross-Review  

> **Cảnh báo An toàn & Miễn trừ Pháp lý (Mandatory Safety & Regulatory Disclaimer):**  
> 1. Ứng dụng di động Fire Alert Mobile System chỉ là **kênh thông báo bổ trợ (supplementary notification channel)**, tuyệt đối **không thay thế** và **không can thiệp** vào hệ thống báo cháy, phát hiện cháy, còi/đèn báo động hoặc điều khiển sơ tán đã được kiểm định (certified fire alarm systems).  
> 2. Tài liệu này là phân tích kỹ thuật về bảo mật thông tin và an toàn phần mềm/tích hợp, **không cấu thành** chứng nhận kiểm định thiết bị PCCC, văn bản thẩm duyệt PCCC hay ý kiến tư vấn pháp lý chính thức. Mọi khía cạnh tuân thủ tiêu chuẩn PCCC và pháp luật bắt buộc phải được xác minh bởi chuyên gia PCCC có chứng chỉ hành nghề và bộ phận pháp chế trước khi triển khai thực tế.

## Quy ước phân loại trạng thái thông tin

Để đảm bảo minh bạch và không suy diễn thiếu căn cứ, toàn bộ nội dung trong tài liệu này được gắn nhãn theo 4 trạng thái:

- `[CONFIRMED]`: Nguyên tắc an toàn bắt buộc hoặc ranh giới phạm vi đã được xác nhận rõ từ yêu cầu khởi tạo dự án.
- `[ASSUMED]`: Giả định kỹ thuật hoặc vận hành hợp lý dùng làm cơ sở phân tích, cần xác nhận lại trong Phase 1 (Design).
- `[PROPOSED]`: Cơ chế bảo mật, kiến trúc phòng thủ hoặc quy trình kiểm soát được đề xuất thiết kế và triển khai.
- `[UNKNOWN]`: Thông tin phụ thuộc vào model tủ trung tâm báo cháy (FACP) cụ thể, hạ tầng tòa nhà, quyết định nghiệp vụ hoặc thẩm định pháp lý chưa có dữ liệu đầu vào.

---

## 1. Nguyên tắc An toàn Bắt buộc & Ranh giới Hệ thống (Mandatory Safety Principles & Boundaries)

### 1.1. Vai trò kênh thông báo bổ trợ (Supplementary Notification Channel Only) `[CONFIRMED]`

- **Ranh giới trách nhiệm:** Hệ thống `FAM` chỉ đóng vai trò mở rộng khả năng tiếp nhận thông tin cảnh báo tới thiết bị di động của cư dân, nhân viên tòa nhà và ban quản lý. Hệ thống **không** phải là thiết bị phát hiện cháy, **không** điều khiển sơ tán, và **không** được phép sử dụng như căn cứ để cắt giảm, thay thế hoặc bỏ qua bất kỳ hạng mục nào của hệ thống báo cháy tiêu chuẩn (FACP, đầu báo khói/nhiệt, nút nhấn khẩn cấp, chuông/còi/đèn báo động, hệ thống âm thanh sơ tán PA/VA).
- **Yêu cầu minh bạch với người dùng `[PROPOSED]`:**
  - Màn hình đăng ký (onboarding), điều khoản sử dụng và màn hình cài đặt ứng dụng phải hiển thị rõ ràng khuyến cáo: *"Ứng dụng chỉ là kênh thông báo bổ trợ. Khi nghe còi báo cháy hoặc phát hiện dấu hiệu cháy tại tòa nhà, hãy lập tức tuân thủ quy trình sơ tán PCCC ngay cả khi điện thoại chưa nhận được thông báo."*
  - Không sử dụng ngôn ngữ tiếp thị hoặc giao diện gây hiểu nhầm rằng ứng dụng là "hệ thống báo cháy chính" hay "đảm bảo 100% thời gian thực".

### 1.2. Cách ly điện học & logic nghiêm ngặt (Strict Electrical & Logical Isolation) `[CONFIRMED]` / `[PROPOSED]`

Đây là nguyên tắc **Fail-Safe Independence** sống còn của toàn bộ kiến trúc:

1. **Giao tiếp một chiều / Chỉ đọc (Strictly One-Way / Read-Only) `[CONFIRMED]`:**
   - Luồng dữ liệu giữa FACP/BMS và Integration Gateway chỉ được phép đi **một chiều từ FACP/BMS → Integration Gateway → Cloud**.
   - **Cấm tuyệt đối** mọi lệnh điều khiển ngược từ Mobile App, Admin Portal, Cloud Backend hoặc Integration Gateway gửi về FACP (ví dụ: `SILENCE`, `RESET`, `ACKNOWLEDGE_PANEL`, `BYPASS_ZONE`, `DISABLE_LOOP`, `TRIGGER_RELAY`).
   - API, protocol adapter và cấu hình phân quyền trên Gateway phải loại bỏ hoàn toàn các hàm/lệnh ghi (write commands) ở cả tầng phần mềm lẫn cấu hình thiết bị đầu cuối (read-only interface / read-only BMS account).
2. **Cách ly điện học (Electrical / Galvanic Isolation) `[PROPOSED]`:**
   - Khi đấu nối vào tiếp điểm khô (dry-contact relay output) hoặc cổng truyền thông nối tiếp (RS-485/RS-232) của FACP, bắt buộc sử dụng mạch cách ly quang (opto-isolator / galvanic isolation) và bảo vệ chống xung áp/ngắn mạch đạt tiêu chuẩn công nghiệp.
   - Mục tiêu: Mọi sự cố quá áp, ngắn mạch, chập nguồn hoặc hư hỏng phần cứng trên Integration Gateway **không thể** truyền ngược vào mạch tín hiệu hay nguồn của FACP.
3. **Độc lập trước sự cố mạng và tấn công mạng (Cyber & Network Fault Independence) `[CONFIRMED]`:**
   - Mất kết nối Internet tại tòa nhà, gián đoạn Cloud Backend, lỗi cấu hình Gateway, hoặc sự cố tấn công mạng (DDoS, ransomware, chiếm quyền Cloud/Gateway) **tuyệt đối không được** làm treo, chậm, mất nguồn, khởi động lại hay ảnh hưởng đến hoạt động của FACP đã kiểm định.
   - Không chia sẻ chung nguồn điện chính của FACP cho Gateway (trừ trường hợp được thiết kế và thẩm định riêng theo quy chuẩn PCCC cho mạch phụ trợ `[UNKNOWN]`).

### 1.3. Xử lý sự kiện không xác định (Unknown Event Handling) `[CONFIRMED]`

- **Nguyên tắc cốt lõi:** Hệ thống **tuyệt đối không bao giờ tự động phân loại** một sự kiện không xác định, gói tin sai định dạng (malformed/corrupted payload), mã sự kiện chưa được ánh xạ (unmapped FACP event code), hoặc trạng thái mất tín hiệu thành cảnh báo cháy đã xác nhận (`CONFIRMED_FIRE`).
- **Phân loại trạng thái sự kiện tường minh (Explicit Event Taxonomy) `[PROPOSED]`:**

| Phân loại sự kiện | Điều kiện kích hoạt | Kênh phân phối được phép |
| :--- | :--- | :--- |
| `CONFIRMED_FIRE` | Tín hiệu Fire Alarm hợp lệ từ FACP khớp đúng bảng ánh xạ (mapping) đã kiểm chứng cho tòa nhà/zone | Push khẩn cấp tới Cư dân + Nhân viên + Ban quản lý (theo phạm vi ảnh hưởng) |
| `PRE_ALARM` / `SUPERVISORY` | Cảnh báo sớm hoặc tín hiệu giám sát van/bơm/nguồn từ FACP | Chỉ gửi tới Nhân viên kỹ thuật / Phòng trực PCCC / Ban quản lý (không gửi cư dân trừ khi quy trình tòa nhà quy định riêng `[UNKNOWN]`) |
| `FAULT` / `TROUBLE` | Lỗi đầu báo, đứt dây, lỗi nguồn FACP, lỗi kết nối Gateway ↔ FACP | Chỉ gửi tới Đội vận hành / Kỹ thuật tòa nhà |
| `TEST` / `DRILL` | Tín hiệu phát sinh trong cửa sổ kiểm thử / diễn tập đã đăng ký hợp lệ | Chỉ gửi nhóm kiểm thử hoặc gắn nhãn `[DIỄN TẬP / TEST]` rõ ràng theo cấu hình được duyệt |
| `UNKNOWN_EVENT` | Mã sự kiện lạ, dữ liệu không khớp schema ánh xạ, tín hiệu bất thường | **Cấm gửi tới cư dân.** Ghi nhận nguyên trạng (raw payload) vào Audit Log và đẩy cảnh báo kỹ thuật (`OPERATOR_REVIEW_REQUIRED`) tới phòng trực/kỹ thuật |

### 1.4. Kiểm soát báo động giả & chống trùng lặp (False Alarm & Duplicate Prevention Controls) `[PROPOSED]`

1. **Chống nhiễu vật lý & chống lặp sự kiện (Debounce & Deduplication):**
   - Với tín hiệu tiếp điểm khô (dry-contact), áp dụng cơ chế chống dội tín hiệu (hardware/software debounce) với ngưỡng rất ngắn (đề xuất `200ms–500ms`) để loại nhiễu điện thoáng qua mà không làm chậm cảnh báo cháy thật.
   - Phía Cloud sử dụng **Idempotency Key** dựa trên `(building_id, gateway_id, facp_event_id / sequence_no, zone_id, event_type)` kết hợp cửa sổ gộp sự kiện (event correlation window, ví dụ `10–30 giây`) để ngăn tình trạng nhiều đầu báo cùng tầng kích hoạt liên tiếp gây bão thông báo (notification storm) làm quá tải thiết bị hoặc khiến người dùng tắt thông báo.
   - Tuy nhiên, nếu đám cháy lan sang **khu vực/tầng mới**, hệ thống phải gửi cập nhật (update notification) có cấu trúc rõ ràng thay vì nuốt mất sự kiện mới.
2. **Quản lý chế độ Bảo trì / Diễn tập (Maintenance / Test / Drill Mode):**
   - Bật chế độ Test/Maintenance yêu cầu quyền quản trị hợp lệ + xác thực MFA + ghi rõ lý do và phạm vi (toàn tòa nhà hay từng zone).
   - **Bắt buộc có thời gian tự động hết hạn (Auto-Expiry TTL)** (đề xuất tối đa `2–4 giờ`, có thông báo nhắc trước khi hết hạn và phải gia hạn chủ động) để ngăn lỗi con người quên tắt chế độ bảo trì làm chặn nhầm cảnh báo cháy thật.
   - **Nguyên tắc bảo vệ khi đang bảo trì:** Ngay cả khi một zone đang ở chế độ Test, mọi tín hiệu cháy từ các zone khác vẫn phải được xử lý bình thường; đồng thời phòng trực PCCC vẫn nhìn thấy đầy đủ sự kiện trên Dashboard vận hành.
3. **Quy trình phát hành thông báo đính chính / An toàn (`FALSE_ALARM_NOTICE` / `ALL_CLEAR`):**
   - Chỉ nhân sự được ủy quyền (Trưởng ca PCCC / Building Manager) đã xác thực MFA mới có quyền phát hành thông báo báo động giả hoặc thông báo đã an toàn sau khi xác minh tại hiện trường.
   - Mọi thông báo `ALL_CLEAR` phải đính kèm tham chiếu đến `incident_id` gốc và ghi Audit Log không thể xóa.

---

## 2. Kiến trúc Bảo mật & Phân tích Mối đe dọa (Security Architecture & Threat Analysis)

### 2.1. Ranh giới tin cậy (Trust Boundaries) & Phân tích STRIDE `[PROPOSED]`

```text
[TB-1: Certified Fire Domain]     [TB-2: Edge/Building]        [TB-3: Untrusted WAN]       [TB-4: Cloud Core]            [TB-5: Client/External]
+---------------------------+     +---------------------+      +-------------------+       +------------------------+      +----------------------+
| FACP / BMS (Certified)    |===> | Integration Gateway | ===> | Building ISP /    | ====> | Ingestion API (mTLS)   | ===> | APNs / FCM / SMS     |
| (Isolated, Read-Only Out) | 1-w | (Hardened Edge Box) | mTLS | 4G/5G Failover    |       | Core Backend / DB / MQ |      | Mobile Apps (iOS/And)|
+---------------------------+     +---------------------+      +-------------------+       | Admin Portal API       | <==> | Admin / Operator Web |
                                                                                           +------------------------+      +----------------------+
```

| Nhóm đe dọa (STRIDE) | Kịch bản tấn công điển hình trong hệ thống FAM | Mức nghiêm trọng | Biện pháp kiểm soát cốt lõi `[PROPOSED]` |
| :--- | :--- | :--- | :--- |
| **S – Spoofing** | Kẻ tấn công giả mạo Integration Gateway gửi báo cháy giả; hoặc giả mạo thiết bị cư dân đăng ký nhận thông báo tòa nhà khác | **Critical** | mTLS X.509 per-gateway + khóa phần cứng (TPM/HSM); Device Attestation (App Attest / Play Integrity); xác minh cư dân theo tòa nhà |
| **T – Tampering** | Chỉnh sửa nội dung sự kiện trên đường truyền (đổi `FAULT` thành `CONFIRMED_FIRE`); sửa cấu hình zone mapping hoặc xóa log điều tra | **Critical** | TLS 1.3 + chữ ký số/HMAC payload + sequence number; Tamper-evident WORM audit log; kiểm soát thay đổi cấu hình bằng MFA + dual approval (tùy chọn cho hành động nhạy cảm) |
| **R – Repudiation** | Quản trị viên phủ nhận việc bật Maintenance Mode sai, gửi nhầm `ALL_CLEAR`, hoặc thay đổi danh sách nhận cảnh báo | **High** | Audit logging bất biến (append-only, hash-chained) ghi rõ user ID, role, IP, MFA session, diff trước/sau |
| **I – Information Disclosure** | Lộ PII cư dân (SĐT, căn hộ, danh sách người ở); lộ thông tin trạng thái hệ thống PCCC tòa nhà cho người ngoài | **High** | Mã hóa AES-256 + KMS; tối giản dữ liệu trên Push payload; Multi-tenant isolation (RBAC/ABAC + RLS); tuân thủ NĐ 13/2023/NĐ-CP |
| **D – Denial of Service** | Tấn công DDoS vào Cloud API hoặc spam sự kiện làm tắc nghẽn hàng đợi gửi thông báo cháy thật | **Critical** | Tách biệt Ingestion Endpoint khỏi Public API; Priority Queue cho `CONFIRMED_FIRE`; WAF + DDoS Protection; Multi-AZ; Dual-WAN tại tòa nhà |
| **E – Elevation of Privilege** | Tài khoản cư dân leo thang quyền thành Building Admin; hoặc Admin tòa nhà A truy cập/gửi cảnh báo sang tòa nhà B (IDOR/BOLA) | **Critical** | Enforce RBAC/ABAC ở server-side; tenant scoping bắt buộc trên mọi query; MFA bắt buộc cho Admin; Pentest định kỳ |

### 2.2. Xác thực Integration Gateway (Gateway Authentication & Device Identity) `[PROPOSED]`

- **mTLS với chứng chỉ định danh duy nhất (Per-Device X.509 Client Certificates):**
  - Mỗi Integration Gateway sở hữu một cặp khóa và chứng chỉ X.509 duy nhất do Private CA nội bộ cấp (không sử dụng chung static API Key hay Shared Secret giữa nhiều tòa nhà).
  - Ràng buộc cứng ánh xạ `cert_fingerprint / CN` ↔ `gateway_id` ↔ `building_id` trong hệ thống quản lý danh tính thiết bị (Device Registry). Ingestion API từ chối ngay lập tức mọi sự kiện có `building_id` không khớp chứng chỉ mTLS.
- **Lưu trữ khóa phần cứng (Hardware-Backed Keys):**
  - Đề xuất sử dụng phần cứng Gateway công nghiệp có tích hợp **TPM 2.0**, **Secure Element** (ví dụ ATECC608) hoặc HSM nhúng để sinh và lưu private key (non-exportable), ngăn chặn việc kẻ tấn công sao chép khóa khi tiếp cận vật lý thiết bị.
- **Vòng đời chứng chỉ (Provisioning, Rotation & Revocation):**
  - *Provisioning:* Cấp phát chứng chỉ theo quy trình có kiểm duyệt (bootstrap certificate giới hạn quyền chỉ để đăng ký và chờ Admin xác nhận gán vào tòa nhà).
  - *Rotation:* Tự động xoay vòng chứng chỉ định kỳ ngắn hạn (đề xuất mỗi `30–90 ngày`) qua giao thức tự động (như EST / ACME nội bộ hoặc AWS IoT Fleet Provisioning / custom mTLS renewal) với cơ chế overlap window tránh gián đoạn kết nối.
  - *Revocation:* Hỗ trợ thu hồi tức thời qua trạng thái thiết bị (`REVOKED` trong Ingestion cache/blocklist, hiệu lực < 5 giây) kết hợp CRL/OCSP để cô lập ngay Gateway bị nghi ngờ xâm nhập.

### 2.3. Xác thực Thiết bị Di động & Toàn vẹn Đăng ký (Mobile Device Authentication & Registration Integrity) `[PROPOSED]`

- **Xác thực phiên làm việc (Session & Token Security):**
  - Sử dụng OAuth 2.0 / OIDC với PKCE; Access Token (JWT) thời hạn ngắn (`5–15 phút`) và Refresh Token có cơ chế xoay vòng (Refresh Token Rotation + Reuse Detection).
  - Lưu trữ token an toàn trong **iOS Keychain** / **Android Keystore** (không lưu plaintext trong SharedPreferences/AsyncStorage).
- **Chống giả mạo thiết bị & ứng dụng (Device Integrity):**
  - Áp dụng **Apple App Attest** (iOS) và **Google Play Integrity API** (Android) tại các bước nhạy cảm (đăng nhập, đăng ký push token, xác nhận tài khoản) để hạn chế bot, thiết bị giả lập hoặc bản build bị chỉnh sửa.
- **Chống chiếm đoạt Push Token (Push Token Hijacking Prevention):**
  - Endpoint đăng ký/cập nhật APNs/FCM token chỉ chấp nhận request đã xác thực hợp lệ, ràng buộc chặt `(user_id, device_id, platform, building_id)`.
  - Nếu một push token đang gắn với `user_A` được đăng ký lại bởi `user_B` (ví dụ đổi chủ điện thoại), hệ thống phải tự động gỡ liên kết cũ và ghi log.
  - Thu hồi ngay push token khi người dùng đăng xuất, bị khóa tài khoản, đổi mật khẩu hoặc hết tư cách cư dân tại tòa nhà.
- **Xác minh quyền thuộc tòa nhà (Building Membership Verification):**
  - Người dùng mới không thể tự ý chọn bất kỳ tòa nhà nào để nhận cảnh báo mà không qua bước xác minh (ví dụ: mã mời do Ban Quản Lý cấp, đối chiếu SĐT/căn hộ trong danh sách cư dân đã duyệt, hoặc quy trình phê duyệt từ Building Admin).

### 2.4. Xác thực Người dùng/Quản trị & Phân quyền RBAC/ABAC `[PROPOSED]`

- **MFA bắt buộc cho nhóm đặc quyền:** Toàn bộ tài khoản `Platform Admin`, `Building Admin`, `Operator`, `Maintenance Engineer` bắt buộc bật **MFA** (ưu tiên WebAuthn/FIDO2 hoặc TOTP; hạn chế SMS OTP do rủi ro SIM swapping).
- **Chính sách mật khẩu & phiên Admin:** Mật khẩu mạnh theo NIST SP 800-63B, khóa tạm thời khi đăng nhập sai nhiều lần, idle session timeout ngắn (`15–30 phút`) cho Admin Portal, hỗ trợ IP Allowlist cho phòng trực trung tâm nếu cần.
- **Phân quyền RBAC + ABAC theo nguyên tắc Least Privilege:**
  - `Resident`: Xem thông báo cháy và hướng dẫn sơ tán của tòa nhà/căn hộ đã xác minh; gửi tín hiệu "Tôi an toàn / Cần hỗ trợ" (nếu có tính năng này trong phạm vi Phase 1 `[UNKNOWN]`).
  - `Building Staff / Fire Warden`: Xem trạng thái cảnh báo theo tầng/zone trong tòa nhà được gán; thực hiện `ACK` tiếp nhận sự cố.
  - `Building Admin / Operator`: Quản lý danh sách cư dân/nhân viên thuộc **duy nhất tòa nhà mình quản lý**; bật/tắt Maintenance/Test mode có TTL; phát hành thông báo đính chính (`ALL_CLEAR`) với xác thực bước 2 (step-up MFA).
  - `System / Platform Admin`: Quản lý hạ tầng, cấp/thu hồi chứng chỉ Gateway, xem health metrics và audit log; **không** mặc định có quyền chỉnh sửa danh sách cư dân hoặc phát thông báo cháy tùy tiện.
- **Cách ly Tenant/Tòa nhà (Multi-Tenant Isolation):**
  - Mọi truy vấn API và cơ sở dữ liệu bắt buộc ràng buộc `tenant_id` / `building_id` từ claims đã xác thực ở server-side (tuyệt đối không tin `building_id` gửi từ client mà không kiểm tra quyền). Đề xuất áp dụng **PostgreSQL Row-Level Security (RLS)** hoặc tầng authorization policy tập trung để triệt tiêu lỗi BOLA/IDOR.

### 2.5. Bảo mật API (API Security) `[PROPOSED]`

- **Truyền tải an toàn:** Bắt buộc **TLS 1.3** (tối thiểu TLS 1.2 với các cipher suites đạt chuẩn hiện đại, bật HSTS, vô hiệu hóa hoàn toàn HTTP thuần).
- **Tách biệt kiến trúc Endpoint & Rate Limiting an toàn:**
  - Tách riêng **Gateway Ingestion Endpoint** (mTLS, chỉ dành cho Gateway) với **Public/Mobile API** và **Admin Portal API**.
  - Áp dụng WAF (Web Application Firewall), bảo vệ DDoS (L3/L4/L7) và Rate Limiting chặt cho Mobile/Admin API.
  - **Quy tắc an toàn cho Ingestion Rate Limiting:** Tuyệt đối không đặt rate limit cứng quá thấp làm rơi (drop) sự kiện `CONFIRMED_FIRE` khi xảy ra cháy lan (burst nhiều đầu báo cùng lúc). Sử dụng cơ chế **per-gateway token bucket có burst allowance cao** kết hợp hàng đợi ưu tiên (Priority Queue: `CONFIRMED_FIRE` > `PRE_ALARM` > `FAULT` > `HEARTBEAT`).
- **Kiểm tra dữ liệu đầu vào (Strict Schema Validation):**
  - Kiểm tra chặt chẽ kiểu dữ liệu, độ dài trường, giới hạn kích thước body (payload size limit), từ chối các trường không khai báo (strict schema) bằng JSON Schema hoặc Protobuf.

### 2.6. Mã hóa Dữ liệu & Bảo vệ Dữ liệu Cá nhân (Encryption & PII Protection) `[PROPOSED]`

- **Encryption in Transit:** TLS 1.2+/1.3 end-to-end trên toàn bộ liên kết ngoại vi và nội bộ (service-to-service mTLS trong mạng Cloud).
- **Encryption at Rest:** Mã hóa toàn bộ Database, Message Queue, Object Storage, Cache nhạy cảm và bản sao lưu (Backups) bằng **AES-256** kết hợp **KMS (Key Management Service)** theo mô hình Envelope Encryption và tự động xoay vòng khóa (key rotation).
- **Bảo vệ PII & Tối giản dữ liệu (Data Minimization):**
  - Chỉ thu thập thông tin tối thiểu cần thiết để định tuyến cảnh báo (ví dụ: SĐT/Email, mã căn hộ, vai trò, push token).
  - Áp dụng mã hóa cấp trường (field-level encryption) hoặc tokenization cho dữ liệu định danh nhạy cảm; bắt buộc che (mask/redact) PII trong application logs và monitoring traces.
  - **Tối giản Push Payload:** Không đưa tên đầy đủ, số điện thoại hay thông tin cá nhân nhạy cảm vào nội dung thông báo đẩy đi qua máy chủ bên thứ ba (Apple APNs / Google FCM). Nội dung push chỉ chứa thông tin sự cố chung (tên tòa nhà, khu vực/tầng, loại cảnh báo, mã sự kiện).

### 2.7. Toàn vẹn Sự kiện & Chống Phát lại (Event Integrity & Replay Protection) `[PROPOSED]`

Để ngăn chặn tấn công phát lại (Replay Attack) — ví dụ kẻ xấu chặn bắt gói tin cháy thật cũ rồi phát lại sau đó để gây hoảng loạn — mọi gói tin sự kiện từ Integration Gateway bắt buộc bao gồm:

1. **Cấu trúc trường bắt buộc:**
   - `event_id`: Định danh duy nhất toàn cục (UUIDv7 hoặc ULID).
   - `gateway_id` & `building_id`: Đối chiếu khớp 100% với thông tin trong chứng chỉ mTLS.
   - `sequence_number`: Bộ đếm tăng đơn điệu (monotonic 64-bit integer) được lưu bền vững trên bộ nhớ không bay hơi (non-volatile storage) của Gateway.
   - `event_timestamp_utc`: Thời điểm xảy ra sự kiện tại Gateway (đồng bộ thời gian an toàn qua NTP/NTS).
   - `nonce`: Giá trị ngẫu nhiên một lần dùng cho mỗi bản tin.
   - `signature`: Chữ ký số **ECDSA (P-256)** dùng khóa phần cứng hoặc **HMAC-SHA256** phủ toàn bộ canonical payload + metadata header.
2. **Quy tắc xác thực phía Cloud Ingestion:**
   - **Bước 1 (Xác thực mật mã):** Xác minh mTLS client cert chưa bị thu hồi và `signature` hợp lệ. Nếu sai → từ chối ngay (`401/403`) và kích hoạt cảnh báo an ninh (Security Alert).
   - **Bước 2 (Chống phát lại & Trùng lặp):** Kiểm tra `event_id` và `(gateway_id, nonce)` trong kho idempotency (Redis/DB với TTL tối thiểu `24 giờ` – `7 ngày`). Nếu đã tồn tại → bỏ qua không phát lại thông báo, ghi log `DUPLICATE_OR_REPLAY_DETECTED`.
   - **Bước 3 (Kiểm tra cửa sổ thời gian an toàn):**
     - Nếu `|server_time - event_timestamp_utc| <= 60 giây` (cửa sổ chuẩn): Xử lý realtime bình thường.
     - Nếu sự kiện bị trễ từ `> 60 giây` đến `<= 10 phút` (ví dụ do rớt mạng ngắn rồi Gateway gửi lại từ bộ đệm): **Không tự động vứt bỏ sự kiện cháy thật**, nhưng gắn cờ `DELAYED_EVENT`, ghi rõ thời điểm xảy ra thực tế trên thông báo và cảnh báo kỹ thuật kiểm tra độ trễ/lệch đồng hồ (clock drift).
     - Nếu sự kiện quá cũ (`> 10 phút`, ngưỡng có thể hiệu chỉnh ở Phase 1 `[ASSUMED]`): **Không phát push báo cháy khẩn cấp tới cư dân** (tránh gây hoảng loạn vì sự cố đã qua), chỉ lưu vào Audit Log và gửi cảnh báo bất thường cho Operator xác minh.
   - **Bước 4 (Kiểm tra tính liên tục `sequence_number`):** Nếu `sequence_number <= last_seen_sequence` (trừ trường hợp sự kiện out-of-order hợp lệ trong cửa sổ rất ngắn có `event_id` mới) → từ chối/gắn cờ nghi vấn Replay. Nếu nhảy cách (`gap`) → kích hoạt cảnh báo mất gói (Missing Event Gap Alert).

### 2.8. Nhật ký Kiểm toán Chống giả mạo (Tamper-Evident Audit Logging) `[PROPOSED]`

- **Phạm vi ghi nhật ký bắt buộc:**
  - *Chuỗi sự kiện báo cháy (End-to-End Event Lineage):* Raw event nhận từ Gateway → kết quả xác thực & phân loại → quyết định điều phối (dispatch/suppress) → phản hồi từ APNs/FCM/SMS → trạng thái `DELIVERED` / `ACK` từ thiết bị.
  - *Thay đổi cấu hình & vận hành:* Thêm/sửa/xóa tòa nhà, zone mapping, tài khoản người dùng/quản trị, thay đổi phân quyền, cấp/thu hồi chứng chỉ Gateway, bật/tắt Maintenance/Test Mode, phát hành `ALL_CLEAR`.
  - *Sự kiện an ninh:* Đăng nhập thất bại, lỗi xác thực mTLS/chữ ký, phát hiện replay, vượt ngưỡng rate limit, cảnh báo tamper.
- **Cơ chế chống giả mạo (Tamper-Evident Controls):**
  - Ghi theo mô hình **Append-Only** vào kho lưu trữ bất biến (**WORM – Write-Once-Read-Many**, ví dụ AWS S3 Object Lock chế độ Compliance/Governance hoặc immutable ledger).
  - Áp dụng **Hash-Chaining** (mỗi bản ghi/batch chứa SHA-256 hash của bản ghi/batch trước đó) và ký số định kỳ để có thể kiểm chứng tính toàn vẹn khi điều tra sự cố cháy nổ.
  - **Tách biệt đặc quyền (Separation of Duties):** Tài khoản vận hành ứng dụng và System Admin thông thường không có quyền `DELETE` hoặc `UPDATE` trên kho Audit Log.
  - Thời gian lưu trữ (Retention): Đề xuất lưu trữ nóng tối thiểu `90 ngày` và lưu trữ lạnh bất biến tối thiểu `1–3 năm` (cần xác nhận theo yêu cầu pháp lý PCCC & quy định lưu trữ dữ liệu `[UNKNOWN]`).

---

## 3. Phân tích Kịch bản Lỗi & Khả năng Phục hồi (Failure Scenarios & Resilience Analysis)

| # | Kịch bản lỗi | Tác động An toàn & Bảo mật | Cơ chế Phát hiện | Biện pháp Giảm thiểu & Phục hồi `[PROPOSED]` |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Mất Internet tòa nhà / Lỗi đường truyền WAN** | FACP vẫn báo cháy tại chỗ bình thường (do cách ly). Mobile App không nhận được thông báo từ Cloud trong thời gian mất mạng. | Cloud giám sát **Heartbeat** từ Gateway (chu kỳ `30–60 giây`). Nếu mất 3 nhịp liên tiếp (`~2–3 phút`) → kích hoạt `GATEWAY_OFFLINE`. | - **Dual-WAN Failover:** Gateway trang bị đường truyền chính (LAN/Fiber) + đường truyền dự phòng độc lập (**4G/5G LTE SIM** tự động chuyển mạch trong vài giây).<br>- Cảnh báo ngay `GATEWAY_OFFLINE` cho Ban Quản Lý tòa nhà (qua App/SMS/Email).<br>- Lưu sự kiện vào **Local Persistent Buffer** trên Gateway để đồng bộ audit khi có mạng trở lại (áp dụng quy tắc thời gian tại Mục 2.7, tránh phát nhầm báo cháy cũ). |
| **2** | **Gián đoạn Cloud Backend hoặc APNs / FCM Outage** | Không thể xử lý sự kiện hoặc không đẩy được push notification tới điện thoại cư dân/nhân viên. | Synthetic monitoring chủ động tới Ingestion/Push API; theo dõi tỷ lệ lỗi HTTP 5xx/timeout từ APNs/FCM theo thời gian thực. | - Kiến trúc Cloud **Multi-AZ** (Active-Active hoặc Hot Standby), hàng đợi bền vững (durable MQ) có cơ chế retry với exponential backoff trong thời gian ngắn.<br>- **Multi-Channel Fallback:** Khi push provider lỗi, tự động chuyển dự phòng sang **SMS / Automated Voice Call** tối thiểu cho danh sách Ban Quản Lý & Đội PCCC cơ sở (và mở rộng cho cư dân nếu ngân sách/hạ tầng cho phép `[UNKNOWN]`).<br>- Duy trì kết nối **WebSocket/SSE** riêng cho màn hình trực Admin Portal. |
| **3** | **Mất nguồn, ngắt kết nối hoặc xâm nhập vật lý Gateway** | Mất khả năng thu thập tín hiệu từ FACP; hoặc kẻ xấu rút cáp, tráo thiết bị, trích xuất dữ liệu phần cứng. | Phân biệt 2 cảnh báo riêng: `GATEWAY_OFFLINE` (mất mạng/mất nguồn) và `FACP_LINK_DOWN` (Gateway còn sống nhưng mất kết nối với FACP). Tích hợp tín hiệu **Tamper Switch** (mở tủ thiết bị) nếu phần cứng hỗ trợ. | - Lắp Gateway trong tủ kỹ thuật có khóa đặt tại phòng trực PCCC có kiểm soát ra vào.<br>- Cấp nguồn qua **UPS / ắc quy dự phòng** (duy trì hoạt động tối thiểu tương đương nguồn dự phòng phòng trực `[ASSUMED]`).<br>- Mã hóa ổ đĩa (Full-Disk Encryption), khóa Private Key trong TPM/Secure Element, tắt cổng debug vật lý (UART/JTAG/USB), kích hoạt cảnh báo kỹ thuật ngay khi mất nguồn/mở tủ. |
| **4** | **Gateway bị chiếm quyền và phát báo cháy giả (Compromised Gateway)** | Gây hoảng loạn diện rộng (mass panic), rủi ro thương tích khi sơ tán hỗn loạn, làm xói mòn nghiêm trọng lòng tin người dùng vào hệ thống cảnh báo. | Cloud Anomaly Detection phát hiện mẫu bất thường (sai lệch clock/sequence, tần suất bất thường, sự kiện không nhất quán trạng thái); giám sát toàn vẹn firmware/OS. | - **Blast Radius Containment:** 1 chứng chỉ Gateway chỉ gắn cứng với 1 tòa nhà → không thể phát báo cháy sang các tòa nhà khác.<br>- **Hardening Edge OS:** Read-only root filesystem, Secure Boot, ký số firmware OTA, không mở inbound port/SSH ra Internet.<br>- **Instant Kill-Switch:** SOC/Platform Admin có thể thu hồi chứng chỉ Gateway trong `< 5 giây` và chuyển tòa nhà sang trạng thái giám sát thủ công.<br>- *Nguyên tắc cân bằng Safety vs Security:* Không tự động chặn sự kiện cháy hợp lệ về mặt mật mã chỉ vì nghi ngờ heuristic (tránh False Negative khi có cháy thật); chỉ chặn cứng khi sai chữ ký/chứng chỉ bị thu hồi. |
| **5** | **Lỗi gửi thông báo tới thiết bị đầu cuối (Notification Delivery Failure)** | Hệ thống đã gửi nhưng cư dân/nhân viên không nhận được (token hết hạn, máy hết pin, tắt quyền thông báo, chế độ Do Not Disturb). | **Delivery Telemetry End-to-End:** Theo dõi trạng thái từng thông báo (`DISPATCHED` → `PROVIDER_ACCEPTED` → `DELIVERED_TO_APP` → `USER_ACK` / `FAILED`). | - Tự động cảnh báo & leo thang (**Escalation**): Nếu nhân sự trực PCCC không `ACK` trong `60–120 giây` hoặc tỷ lệ lỗi gửi vượt ngưỡng (ví dụ `>15%`), hệ thống tự gọi điện thoại/gửi SMS cho quản lý cấp cao hơn và hiển thị cảnh báo đỏ trên Dashboard.<br>- Tự động dọn dẹp push token không hợp lệ (unregistered tokens) và hiển thị cảnh báo trong ứng dụng nếu người dùng tắt quyền thông báo/Critical Alerts. |

---

## 4. Tiêu chuẩn An toàn PCCC, Quy định Pháp lý & Lưu ý Kiểm định

> **Lưu ý quan trọng (`[ASSUMED]` / `[UNKNOWN]`):** Phần này tổng hợp các tiêu chuẩn quốc tế và quy định pháp luật tại Việt Nam có liên quan trực tiếp đến bối cảnh dự án để làm cơ sở đánh giá. Phạm vi áp dụng thực tế cho từng công trình và nghĩa vụ pháp lý cụ thể **cần được xác nhận chính thức bởi đơn vị tư vấn/thẩm duyệt PCCC và bộ phận pháp chế**. Hệ thống `FAM` **không** tự tuyên bố đạt chứng nhận PCCC.

### 4.1. Tiêu chuẩn Quốc tế tham khảo (International References)

- **NFPA 72 (*National Fire Alarm and Signaling Code*):** `[ASSUMED]`
  - Phân tách rõ hệ thống báo cháy chính (Protected Premises Fire Alarm System) với các chức năng phụ trợ (Ancillary Functions) và hệ thống thông báo đại chúng (Mass Notification Systems).
  - Nguyên tắc tham chiếu cốt lõi: Mọi kết nối phụ trợ bên ngoài không được gây lỗi hoặc làm suy giảm độ tin cậy của hệ thống báo cháy chính; đường truyền giám sát (supervision) phải phát hiện được sự cố mất kết nối.
- **EN 54 (Tiêu chuẩn Châu Âu – *Fire Detection and Fire Alarm Systems*):** `[ASSUMED]`
  - Đặc biệt liên quan đến **EN 54-2** (Control and Indicating Equipment – FACP), **EN 54-4** (Power Supply Equipment), và **EN 54-21** (Alarm Transmission and Fault Warning Routing Equipment). Nhiều dòng FACP thương mại tại Việt Nam tuân thủ EN 54 hoặc UL 864.
- **UL 864 (*Control Units and Accessories for Fire Alarm Systems*) & UL 2572 (*Mass Notification Systems*):** `[ASSUMED]`
  - Đặt ra tiêu chuẩn khắt khe về cách ly mạch điện, độ tin cậy giao diện truyền tin và kiểm định phần cứng. Do Integration Gateway của `FAM` là kênh bổ trợ (non-listed / supplementary), tuyệt đối không được quảng bá là thiết bị đạt chuẩn UL 864/UL 2572 nếu chưa trải qua quy trình kiểm định phần cứng chính thức.
- **Tiêu chuẩn An toàn Thông tin & Ứng dụng:** `[PROPOSED]`
  - **ISO/IEC 27001** (Quản lý an toàn thông tin), **OWASP ASVS** (API/Backend Security) và **OWASP MASVS** (Mobile Application Security Verification Standard).

### 4.2. Bối cảnh Quy chuẩn & Pháp luật tại Việt Nam (Vietnam Local Context)

- **QCVN 06/BXD** (*Quy chuẩn kỹ thuật quốc gia về An toàn cháy cho nhà và công trình*, ví dụ QCVN 06:2022/BXD và Sửa đổi 1:2023): `[UNKNOWN – cần xác minh theo loại công trình]`
  - Quy định các yêu cầu an toàn cháy bắt buộc cho nhà và công trình. Mọi giải pháp đấu nối bổ sung từ `FAM` vào hạ tầng tòa nhà phải đảm bảo không làm thay đổi thiết kế PCCC đã được thẩm duyệt.
- **TCVN 5738** (*Phòng cháy chữa cháy – Hệ thống báo cháy tự động – Yêu cầu kỹ thuật*, ví dụ TCVN 5738:2021) & **TCVN 3890** (*Trang bị, bố trí phương tiện PCCC cho nhà và công trình*, ví dụ TCVN 3890:2023): `[UNKNOWN – cần thẩm định PCCC]`
  - Cần xác minh với kỹ sư PCCC/nhà sản xuất FACP rằng việc đấu nối Integration Gateway vào cổng đầu ra phụ trợ (auxiliary dry contact / read-only serial / BMS interface) có ảnh hưởng đến hiệu lực kiểm định, bảo hành hãng hoặc biên bản nghiệm thu PCCC của tòa nhà hay không.
- **Quy định về Thiết bị Truyền tin Báo sự cố PCCC tại Việt Nam** (liên quan Nghị định 136/2020/NĐ-CP, Nghị định 50/2024/NĐ-CP và hướng dẫn của Cục Cảnh sát PCCC & CNCH – C07): `[UNKNOWN – cần pháp chế & chuyên gia PCCC xác nhận]`
  - Cần phân định rõ ranh giới: `FAM` là hệ thống thông báo nội bộ cho cư dân/ban quản lý tòa nhà, **không thay thế** thiết bị truyền tin báo sự cố bắt buộc kết nối về Trung tâm thông tin chỉ huy của cơ quan Cảnh sát PCCC.
- **Nghị định 13/2023/NĐ-CP về Bảo vệ Dữ liệu Cá nhân (PDPD) & Luật An ninh mạng:** `[ASSUMED – bắt buộc thẩm định pháp chế]`
  - Dữ liệu cư dân (họ tên, SĐT, email, mã căn hộ, vai trò, định danh thiết bị) là dữ liệu cá nhân được pháp luật bảo vệ.
  - Yêu cầu tuân thủ cần chuẩn bị:
    1. Thu thập sự đồng ý (Consent) rõ ràng, minh bạch về mục đích xử lý dữ liệu khi người dùng đăng ký ứng dụng.
    2. Thực hiện quyền của chủ thể dữ liệu (xem, chỉnh sửa, rút lại sự đồng ý, yêu cầu xóa dữ liệu khi rời khỏi tòa nhà) mà vẫn đảm bảo lưu trữ Audit Log sự cố đã ẩn danh hóa (anonymized) nếu cần.
    3. Lập Hồ sơ đánh giá tác động xử lý dữ liệu cá nhân (DPIA) và Hồ sơ đánh giá tác động chuyển dữ liệu cá nhân ra nước ngoài (nếu sử dụng hạ tầng Cloud đặt ngoài Việt Nam hoặc gửi dữ liệu qua APNs/FCM).
    4. Kiểm tra yêu cầu lưu trữ dữ liệu tại Việt Nam (Data Localization) tùy theo mô hình kinh doanh và phân loại dịch vụ `[UNKNOWN]`.

---

## 5. Ma trận Yêu cầu Bảo mật & An toàn (Security & Safety Requirements Matrix)

| Mã yêu cầu | Hạng mục | Mô tả yêu cầu cốt lõi | Ưu tiên | Trạng thái | Phương thức kiểm chứng (Verification) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SAF-REQ-01** | Safety Boundary | Hệ thống chỉ là kênh bổ trợ; hiển thị disclaimer bắt buộc trên App & tài liệu vận hành | **P0** | `[CONFIRMED]` | UI/UX Review, Legal/Safety Sign-off |
| **SAF-REQ-02** | Isolation | Giao tiếp FACP → Gateway 100% một chiều (read-only), có cách ly điện học; cấm lệnh điều khiển ngược | **P0** | `[CONFIRMED]` | Hardware Schematic Review, Protocol Penetration Test |
| **SAF-REQ-03** | Fail-Safe | Sự cố mất Internet, sập Cloud hoặc lỗi Gateway tuyệt đối không làm gián đoạn FACP | **P0** | `[CONFIRMED]` | Fault Injection Test (rút mạng, ngắt nguồn, ngắn mạch đầu vào Gateway trên môi trường lab) |
| **SAF-REQ-04** | Unknown Events | Không bao giờ tự động phân loại sự kiện lạ/lỗi thành `CONFIRMED_FIRE`; chuyển hàng đợi Operator | **P0** | `[CONFIRMED]` | Unit/Integration Test với fuzz/malformed/unmapped payloads |
| **SAF-REQ-05** | Test/Drill Safety | Chế độ Test/Maintenance bắt buộc có Auto-Expiry TTL, MFA và phân tách vùng ảnh hưởng | **P0** | `[PROPOSED]` | Functional & Negative Security Test |
| **SEC-REQ-01** | Gateway Auth | mTLS X.509 per-device, khóa lưu trong phần cứng (TPM/Secure Element), hỗ trợ rotate & instant revoke | **P0** | `[PROPOSED]` | Architecture Review, Cert Revocation Drill (< 5s) |
| **SEC-REQ-02** | Event Integrity | Chữ ký số/HMAC + `sequence_number` đơn điệu + timestamp window + idempotency chống Replay | **P0** | `[PROPOSED]` | Replay Attack Simulation & Automated Security Tests |
| **SEC-REQ-03** | AuthZ & Isolation | MFA bắt buộc cho Admin; RBAC/ABAC + Multi-tenant isolation ngăn truy cập chéo tòa nhà (BOLA/IDOR) | **P0** | `[PROPOSED]` | API Authorization Test & External Pentest |
| **SEC-REQ-04** | Mobile Security | OAuth2/OIDC + PKCE, Keychain/Keystore, App Attest / Play Integrity, chống push token hijacking | **P0** | `[PROPOSED]` | MASVS Assessment & Mobile Pentest |
| **SEC-REQ-05** | Encryption & PII | TLS 1.2+/1.3 in transit; AES-256 + KMS at rest; không chứa PII nhạy cảm trong Push payload | **P0** | `[PROPOSED]` | Infrastructure/Config Audit & Traffic Inspection |
| **SEC-REQ-06** | Audit Logging | Tamper-evident WORM audit log (hash-chained) cho toàn bộ chuỗi sự kiện cháy và thay đổi cấu hình | **P0** | `[PROPOSED]` | Log Integrity Verification & Separation-of-Duties Audit |
| **SEC-REQ-07** | Resilience | Dual-WAN (Fiber + 4G/5G) cho Gateway; Heartbeat giám sát offline; Multi-channel fallback (SMS/Voice) cho Operator | **P1** | `[PROPOSED]` | Chaos / Failover Drill (WAN cut, Push provider outage) |
| **SEC-REQ-08** | Delivery Telemetry | Theo dõi trạng thái gửi/nhận/ACK và leo thang tự động khi tỷ lệ lỗi gửi vượt ngưỡng | **P1** | `[PROPOSED]` | End-to-End Escalation Drill |

---

## 6. Top Rủi ro Bảo mật & An toàn Nghiêm trọng (Top Security & Safety Risks)

| Mã rủi ro | Mô tả rủi ro | Impact | Likelihood | Mức rủi ro | Biện pháp giảm thiểu chính `[PROPOSED]` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **RSK-SEC-01** | **Gateway bị chiếm quyền phát báo cháy giả** gây hoảng loạn và nguy cơ giẫm đạp khi sơ tán | Critical | Medium | **Critical** | Per-device mTLS + TPM, hardened read-only OS, cách ly blast radius 1 tòa nhà, Instant Kill-Switch + kênh đính chính MFA |
| **RSK-SAF-01** | **Lỗi ánh xạ sự kiện hoặc phân loại sai `UNKNOWN_EVENT`** tạo báo cháy giả hoặc bỏ sót cháy thật | Critical | Medium | **Critical** | Cấm auto-classify unknown thành fire; kiểm thử mapping theo từng model FACP tại hiện trường (site acceptance test) trước Go-Live |
| **RSK-SAF-02** | **Đấu nối sai kỹ thuật làm ảnh hưởng hoặc gây lỗi FACP** đã kiểm định | Critical | Low | **High** | Bắt buộc cách ly quang/điện học, chỉ đọc 1 chiều, chỉ cho phép kỹ sư PCCC có chứng chỉ thực hiện đấu nối vật lý |
| **RSK-SAF-03** | **Quên tắt Maintenance / Test Mode** khiến cảnh báo cháy thật bị chặn không gửi tới cư dân | Critical | Medium | **High** | Bắt buộc Auto-Expiry TTL ngắn (2–4h), cảnh báo nhắc liên tục, tách biệt theo zone thay vì tắt toàn tòa nhà |
| **RSK-SEC-02** | **Mất kết nối WAN tòa nhà hoặc lỗi APNs/FCM đúng lúc xảy ra cháy** khiến không gửi được thông báo | High | Medium | **High** | Dual-WAN (4G/5G failover), giám sát Heartbeat cảnh báo mất kết nối sớm, fallback SMS/Voice cho Ban Quản Lý & Đội PCCC |
| **RSK-SEC-03** | **Lỗ hổng phân quyền chéo tòa nhà (BOLA/IDOR)** cho phép Admin/User tòa nhà này xem hoặc tác động tòa nhà khác | High | Medium | **High** | Enforce tenant/building scoping ở server-side + DB RLS, kiểm thử phân quyền tự động trong CI/CD và Pentest |
| **RSK-SEC-04** | **Chiếm đoạt tài khoản Admin** để gửi thông báo giả hoặc tắt hệ thống cảnh báo | Critical | Low | **High** | Bắt buộc MFA (FIDO2/TOTP), IP Allowlist (nếu khả dụng), step-up auth cho hành động nhạy cảm, audit log bất biến |
| **RSK-CMP-01** | **Vi phạm quy định NĐ 13/2023/NĐ-CP** (xử lý/chuyển dữ liệu cư dân ra nước ngoài không đủ căn cứ pháp lý) | High | Medium | **High** | Data minimization, thu thập consent chuẩn, không đưa PII vào Push payload, tư vấn pháp chế & lập hồ sơ DPIA trước Go-Live |

---

## 7. Câu hỏi Mở cần Làm rõ với Khách hàng & Chuyên gia (Open Questions)

### Nhóm A – An toàn PCCC & Phần cứng Tòa nhà (Chuyên gia PCCC / Kỹ thuật tòa nhà)
1. `[UNKNOWN]` Các tòa nhà mục tiêu đang sử dụng những hãng/model **FACP** và **BMS** nào (ví dụ: Hochiki, Notifier, Siemens, Bosch, Horing Lih...)? Các tủ này hỗ trợ sẵn cổng đầu ra chỉ đọc nào (dry-contact relay, RS-485 read-only, Modbus/BACnet qua BMS)?
2. `[UNKNOWN]` Việc đấu nối Integration Gateway vào cổng phụ trợ của FACP có yêu cầu thẩm duyệt/thông báo bổ sung với cơ quan Cảnh sát PCCC hoặc xác nhận từ nhà cung cấp tủ báo cháy để không mất hiệu lực nghiệm thu PCCC hiện tại không?
3. `[UNKNOWN]` Phòng trực PCCC tại tòa nhà có sẵn nguồn dự phòng (UPS/máy phát) và vùng phủ sóng 4G/5G (hoặc cần ăng-ten kéo dài ra ngoài tầng hầm) để triển khai Dual-WAN cho Gateway không?

### Nhóm B – Pháp lý & Bảo vệ Dữ liệu Cá nhân (Pháp chế / Compliance)
4. `[UNKNOWN]` Hạ tầng Cloud của hệ thống có yêu cầu bắt buộc đặt máy chủ tại Việt Nam (Data Localization) theo quy định hiện hành hoặc yêu cầu của chủ đầu tư tòa nhà không?
5. `[UNKNOWN]` Ai đóng vai trò là **Bên Kiểm soát dữ liệu cá nhân** (Ban Quản Lý / Chủ đầu tư tòa nhà) và **Bên Xử lý dữ liệu cá nhân** (Đơn vị vận hành nền tảng `FAM`) theo Nghị định 13/2023/NĐ-CP?
6. `[UNKNOWN]` Thời hạn lưu trữ bắt buộc (retention period) đối với nhật ký sự kiện báo cháy và nhật ký kiểm toán (Audit Log) theo quy định nội bộ hoặc cơ quan quản lý là bao lâu (1 năm, 3 năm hay 5 năm)?

### Nhóm C – Vận hành & Nghiệp vụ (Product Owner / Ban Quản Lý Tòa nhà)
7. `[UNKNOWN]` Khi xảy ra sự kiện `PRE_ALARM` (cảnh báo sớm), hệ thống chỉ thông báo cho phòng trực PCCC/Ban Quản Lý hay có kịch bản nào gửi sớm cho cư dân không?
8. `[UNKNOWN]` Ngân sách và yêu cầu SLA cho kênh dự phòng (**SMS / Automated Voice Call**) khi APNs/FCM hoặc mạng di động gặp sự cố: áp dụng cho **chỉ đội ngũ Ban Quản Lý / PCCC cơ sở** hay cho **toàn bộ cư dân**?
9. `[UNKNOWN]` Quy trình xác minh cư dân (onboarding) sẽ tích hợp với phần mềm quản lý tòa nhà có sẵn hay Ban Quản Lý cấp mã mời/duyệt thủ công từng căn hộ?
10. `[UNKNOWN]` Quy trình xử lý sự cố an ninh (Incident Response) ai sẽ nắm quyền kích hoạt **Gateway Kill-Switch** và quy trình phối hợp liên hệ khẩn cấp với phòng trực PCCC tòa nhà trong vòng < 5 phút được tổ chức như thế nào?
