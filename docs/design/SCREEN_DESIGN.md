# SCREEN DESIGN – FIRE ALERT MOBILE SYSTEM (MOBILE APP & WEB ADMIN PORTAL)

**Mã tài liệu:** `FAM-DES-FE-01` (Task `FAM-DES-FE`)  
**Giai đoạn:** Phase 1 – Detailed Design (Phiên bản Trial/MVP)  
**Phụ trách:** UADF Frontend Engineer (`UADF-FE-001`)  
**Ngày cập nhật:** 2026-12-11  
**Trạng thái:** `PROPOSED` (Chờ phê duyệt Gate 1 trước khi bắt đầu Phase 2 Coding)  

> **Ràng buộc An toàn & Minh bạch OS (Bắt buộc trên mọi màn hình liên quan):**  
> 1. Ứng dụng di động chỉ là **kênh thông báo bổ trợ (supplementary notification channel)**, tuyệt đối **không thay thế** hệ thống báo cháy, còi/đèn và sơ tán kiểm định của tòa nhà.  
> 2. Giao diện **tuyệt đối không cam kết** 100% phát âm thanh/rung/giao nhận khi iOS (nút gạt im lặng khi chưa có Critical Alerts), Android (DND, tối ưu pin OEM) hoặc mạng di động chặn thông báo.  
> 3. Phân biệt trực quan tuyệt đối giữa `FIRE_ALARM` (báo cháy thật) và `TEST_DRILL` (diễn tập/kiểm tra) để tránh gây hoảng loạn hoặc chủ quan.

---

## 1. Kiến trúc Giao diện & Tech Stack (`PROPOSED`)

| Phân hệ | Tech Stack (`PROPOSED`) | Phạm vi Vai trò (RBAC) | Ghi chú Thiết kế |
|---|---|---|---|
| **Mobile App** | **Flutter (Dart)** cho UI + **Native Push Layer** (Swift `NotificationServiceExtension` trên iOS; Kotlin `FirebaseMessagingService` trên Android) | `END_USER`, `OPERATOR`, `BUILDING_ADMIN` (nhận cảnh báo di động) | Thiết kế Mobile-first, độ tương phản cao (WCAG AA/AAA cho màn hình khẩn cấp), hỗ trợ nút thao tác lớn (≥ 48dp) khi người dùng đang di chuyển/hoảng loạn. |
| **Web Admin Portal** | **React 18 + TypeScript (Vite)** triển khai tĩnh trên **AWS S3 + CloudFront** | `SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR` (cấm `END_USER`) | Desktop-first (1280px–1920px) tối ưu cho phòng trực PCCC & Ban quản lý; tự động cô lập dữ liệu theo `building_id` (ABAC). |

---

## 2. Danh mục & Đặc tả Màn hình Mobile App (Section A)

### 2.1. Tổng quan Danh mục Màn hình Mobile (`MOB-01` đến `MOB-07`)

| Screen ID | Tên Màn hình | Vai trò truy cập | Mục đích chính |
|---|---|---|---|
| `MOB-01` | Onboarding & Supplementary Safety Disclaimer | Tất cả (lần đầu / sau cập nhật điều khoản) | Tuyên bố vai trò kênh bổ trợ, giải thích minh bạch giới hạn OS, xin đồng ý trước khi sử dụng |
| `MOB-02` | Login | Chưa xác thực | Đăng nhập tài khoản cư dân/nhân viên/vận hành, gắn kết `device_id` |
| `MOB-03` | Alert Readiness Check, OEM Battery Guide & Self-Test | Đã đăng nhập | Kiểm tra sức khỏe nhận cảnh báo (Notification, Focus/DND, Channel, OEM Battery) + nút Self-Test Alert |
| `MOB-04` | Home / Building Status | Đã đăng nhập | Hiển thị trạng thái tòa nhà (`NORMAL` / `ACTIVE_ALARM` / `TEST_DRILL` / `MAINTENANCE`), banner cảnh báo Readiness nếu chưa sẵn sàng |
| `MOB-05` | Emergency Fire Alert Detail | Đã đăng nhập (ưu tiên mở ngay khi tap push) | Hiển thị chi tiết sự cố cháy/diễn tập, nút **Xác nhận đã biết (ACK)**, cảnh báo Stale TTL (> 300s) |
| `MOB-06` | Notification History | Đã đăng nhập | Danh sách lịch sử sự kiện của tòa nhà, tự đồng bộ (reconcile) khi mở lại app hoặc reconnect |
| `MOB-07` | Profile & Device Settings | Đã đăng nhập | Thông tin tòa nhà/căn hộ/vai trò, quản lý thiết bị đăng ký, mở lại Readiness Check, Đăng xuất |

---

### 2.2. Đặc tả Chi tiết Từng Màn hình Mobile App

#### `MOB-01` – Onboarding & Supplementary Safety Disclaimer
- **Mục tiêu:** Đảm bảo người dùng hiểu rõ giới hạn pháp lý/kỹ thuật trước khi cấp quyền thông báo.
- **Thành phần UI chính:**
  - **Slide 1 (Vai trò hệ thống):** Biểu tượng cảnh báo rõ ràng kèm thông điệp bắt buộc: *"Ứng dụng Fire Alert chỉ là kênh thông báo bổ trợ. Luôn tuân theo còi/đèn báo cháy và hướng dẫn sơ tán tại tòa nhà."*
  - **Slide 2 (Giới hạn hệ điều hành minh bạch):** Giải thích rõ:
    - Trên **iOS (Bản Trial)**: Sử dụng `time-sensitive` (vượt Focus/DND nếu được cho phép), **không vượt qua nút gạt Im lặng (Mute Switch)**. *(Ghi chú: Critical Alerts ở trạng thái `DEFERRED_FOR_TRIAL`)*.
    - Trên **Android**: Cần bật quyền Notification, tắt tối ưu pin trên các máy Xiaomi/Samsung/Oppo/Vivo để tránh bị trễ thông báo.
    - Thiết bị mất mạng/tắt nguồn sẽ không nhận được thông báo.
  - **Checkbox xác nhận bắt buộc:** `"Tôi đã hiểu ứng dụng chỉ là kênh thông báo bổ trợ và âm thanh phụ thuộc cài đặt thiết bị."`
  - **CTA:** Nút `Tiếp tục` (chỉ bật khi đã tick checkbox) → lưu `disclaimer_accepted_at` cục bộ và đồng bộ lên Backend sau khi đăng nhập.

#### `MOB-02` – Login
- **Thành phần UI chính:**
  - Logo dự án `FAM` + nhãn tòa nhà/hệ thống.
  - Input: `Email / Số điện thoại` và `Mật khẩu` (ẩn/hiện mật khẩu).
  - Nút `Đăng nhập` (hiển thị loading spinner, chống double-submit).
  - Thông báo lỗi thân thiện (sai thông tin, tài khoản bị khóa, mất kết nối mạng — không lộ chi tiết tồn tại tài khoản).
- **Hành vi sau đăng nhập thành công:**
  - Lưu `access_token` / `refresh_token` trong Secure Storage (iOS Keychain / Android Keystore).
  - Tự động đăng ký `mobile_device` (OS, phiên bản OS, `oem_manufacturer`, `push_token`, `app_version`).
  - Nếu lần đầu cài đặt hoặc chưa đạt chuẩn Readiness → điều hướng sang `MOB-03`; nếu đã đạt → vào `MOB-04`.

#### `MOB-03` – Alert Readiness Check, OEM Battery Guide & Self-Test
- **Mục tiêu:** Giảm tối đa rủi ro bỏ lỡ cảnh báo do người dùng chưa cấp quyền hoặc bị Android OEM kill tiến trình nền.
- **Thành phần UI chính:**
  1. **Tổng quan trạng thái sẵn sàng (Readiness Score Card):**
     - `READY` (Xanh lá): Đủ quyền khuyến nghị theo nền tảng.
     - `ATTENTION_REQUIRED` (Vàng): Thiếu tối ưu pin OEM / DND / Time-Sensitive.
     - `NOT_READY` (Đỏ): Bị từ chối quyền `POST_NOTIFICATIONS` / Notification bị tắt hoàn toàn.
  2. **Danh sách kiểm tra động theo OS (Checklist Items):**
     - *Chung (iOS & Android):* Quyền hiển thị Thông báo (nút `Cấp quyền` hoặc `Mở Cài đặt hệ thống`).
     - *iOS:*
       - Trạng thái `Time Sensitive Notifications` (kiểm tra & hướng dẫn bật trong Settings).
       - Cảnh báo trung thực dạng banner vàng: *"Lưu ý: Ở phiên bản Trial, khi gạt nút Im lặng trên iPhone, máy sẽ không phát âm thanh thông báo."*
       - *(Extension Hook – ẩn ở Trial)*: Mục trạng thái `Critical Alerts` (`DEFERRED_FOR_TRIAL`).
     - *Android:*
       - Trạng thái Notification Channel `fire_emergency_alerts` (`IMPORTANCE_HIGH`, không bị mute).
       - Trạng thái Battery Optimization (`isIgnoringBatteryOptimizations`) + **OEM Battery Guide** nhận diện tự động `Build.MANUFACTURER` (hiển thị hướng dẫn từng bước cụ thể cho **Xiaomi/MIUI/HyperOS** Auto-start, **Samsung OneUI** Unrestricted/Never sleeping apps, **Oppo ColorOS**, **Vivo FuntouchOS** kèm deep-link tới Settings tương ứng nếu OS hỗ trợ).
       - Trạng thái `USE_FULL_SCREEN_INTENT` (Android 14+): Kiểm tra `canUseFullScreenIntent()`; nếu chưa bật → giải thích và điều hướng sang `Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT` (graceful fallback sang Heads-up Notification nếu bị từ chối).
  3. **Nút `Gửi cảnh báo thử nghiệm (Self-Test Alert)`:**
     - Gọi API Backend gửi 1 push `TEST_DRILL` (scope cá nhân, không gửi cho cư dân khác) sau 5 giây để người dùng thử khóa màn hình và tự kiểm chứng âm thanh/rung thực tế trên thiết bị.
     - Đồng bộ JSON `readiness_telemetry` về Backend (`notification_permission`, `os_channel_enabled`, `battery_unrestricted`, `oem_manufacturer`, `checked_at`).

#### `MOB-04` – Home / Building Status
- **Thành phần UI chính:**
  - **Header:** Tên Tòa nhà được gán (ví dụ: `Tòa nhà A – Khu phức hợp X`), vai trò người dùng (`END_USER` / `OPERATOR` / `BUILDING_ADMIN`).
  - **Readiness Warning Banner (nếu chưa `READY`):** Thanh cảnh báo nổi màu đỏ/vàng gắn cố định trên cùng: *"Thiết bị chưa sẵn sàng nhận cảnh báo khẩn cấp – Kiểm tra ngay"* → chạm để mở `MOB-03`.
  - **Building Status Hero Card (Realtime qua SSE/WebSocket khi foreground + pull-to-refresh):**
    - Trạng thái `NORMAL` (Xanh lá): *"Hệ thống đang giám sát bình thường"*, hiển thị thời gian cập nhật gần nhất.
    - Trạng thái `ACTIVE_ALARM` (Đỏ nổi bật, nhấp nháy nhẹ): Hiển thị thông tin sự cố `FIRE_ALARM` đang hoạt động + nút lớn `XEM CHI TIẾT & XÁC NHẬN` → mở `MOB-05`.
    - Trạng thái `TEST_DRILL` (Cam/Vàng sọc cảnh báo): Nhãn rõ `[TEST / DIỄN TẬP]` đang diễn ra.
    - Trạng thái `MAINTENANCE` (Xám/Xanh dương): *"Hệ thống báo cháy đang bảo trì định kỳ (dự kiến kết thúc HH:mm)"*.
  - **Offline / Reconnect Banner:** Nếu mất mạng, hiển thị thanh trạng thái *"Không có kết nối mạng – Dữ liệu có thể chưa cập nhật"*; ngay khi có mạng trở lại, tự động gọi API sync trạng thái active incident.
  - **Quick Actions:** Lịch sử thông báo (`MOB-06`), Kiểm tra sẵn sàng (`MOB-03`), Cài đặt (`MOB-07`).
  - **Footer Disclaimer nhỏ gọn:** *"Kênh thông báo bổ trợ – Luôn tuân theo còi báo cháy tòa nhà."*

#### `MOB-05` – Emergency Fire Alert Detail (Màn hình trọng yếu nhất)
- **Mục tiêu:** Truyền đạt thông tin sự cố trong < 2 giây, hỗ trợ người dùng bấm xác nhận (`ACKNOWLEDGED_BY_USER`) ngay cả khi đang di chuyển.
- **Phân biệt giao diện theo `event_type`:**
  - **`FIRE_ALARM` (`ACTIVE`):** Nền đầu trang đỏ đậm (`#B91C1C`), chữ trắng tương phản cao, biểu tượng ngọn lửa, tiêu đề lớn `CẢNH BÁO CHÁY`.
  - **`TEST_DRILL`:** Nền cam/vàng sọc chéo (`#D97706`), nhãn cực rõ ở đầu và cuối màn hình: **`[TEST / DIỄN TẬP – KHÔNG PHẢI CHÁY THẬT]`**.
  - **`ALL_CLEAR` / `CLEARED`:** Nền xanh lá (`#15803D`), nhãn `ĐÃ XÁC NHẬN AN TOÀN / GIẢI TRỪ`, hiển thị thời gian giải trừ và ghi chú từ Ban quản lý.
  - **`PRE_ALARM` / `SUPERVISORY` / `FAULT_TROUBLE`** *(chỉ hiện với `OPERATOR`/`BUILDING_ADMIN`)*: Nền vàng hổ phách (`#B45309`), hiển thị rõ loại cảnh báo kỹ thuật và nguồn phát.
- **Trường thông tin bắt buộc hiển thị:**
  - Tên Tòa nhà (`building_name`), Tầng/Zone (`floor_name` / `zone_name` — hiển thị *"Toàn tòa nhà (Tín hiệu trung tâm)"* nếu null ở MVP Dry Contact).
  - Loại sự kiện (`event_type`) và Trạng thái sự cố (`ACTIVE` / `ACKNOWLEDGED` / `CLEARED`).
  - Thời điểm phát sinh gốc tại tủ (`gateway_observed_at` chuyển sang giờ địa phương `UTC+7` + thời gian tương đối, ví dụ: *"2 phút trước"*).
  - **Cảnh báo Stale Event (nếu quá 300s):** Nếu `now - gateway_observed_at > 300s` và sự cố đã kết thúc hoặc vừa mở từ push đến trễ, hiển thị banner nổi: *"Thông báo này đã quá 5 phút kể từ lúc phát sinh. Vui lòng kiểm tra trạng thái mới nhất bên dưới."* và tự động gọi API refresh trạng thái sự cố thực tế.
- **Khu vực hành động (Sticky Bottom Bar):**
  - Nút chính lớn (cao ≥ 56dp): **`TÔI ĐÃ BIẾT (XÁC NHẬN)`** → gọi API gửi `ACKNOWLEDGED_BY_USER` kèm `alarm_event_id`, `delivery_id`, `acknowledged_at`. Sau khi thành công đổi sang trạng thái `Đã xác nhận lúc HH:mm:ss` (nút tắt để tránh spam).
  - Nút phụ (khi app đang phát âm thanh foreground): **`Tắt âm thanh trên ứng dụng`** (tắt loop audio in-app mà không làm mất thông tin cảnh báo).
  - Thẻ hướng dẫn sơ tán nhanh (tĩnh, có sẵn offline trong app): *Không dùng thang máy – Di chuyển theo lối thoát hiểm gần nhất – Gọi 114 khi cần thiết.*

#### `MOB-06` – Notification History
- **Thành phần UI chính:**
  - Bộ lọc nhanh theo loại: `Tất cả`, `Báo cháy (FIRE_ALARM)`, `Diễn tập (TEST_DRILL)`, `Kỹ thuật` (chỉ hiện cho `OPERATOR`/`BUILDING_ADMIN`).
  - Danh sách sự kiện phân trang (infinite scroll) hiển thị: Badge màu theo `event_type`, Tòa nhà/Zone, Thời gian phát sinh, Trạng thái (`ACTIVE` / `CLEARED`), Trạng thái xác nhận của chính user (`Đã xác nhận` / `Chưa xác nhận`).
  - Pull-to-refresh và tự động đồng bộ khi thiết bị reconnect sau khi offline.
  - Chạm vào từng dòng → mở `MOB-05` ở chế độ xem chi tiết (nếu sự cố đã `CLEARED` thì ẩn nút báo động âm thanh).

#### `MOB-07` – Profile & Device Settings
- **Thành phần UI chính:**
  - Thông tin tài khoản: Họ tên, Vai trò (`END_USER` / `OPERATOR` / `BUILDING_ADMIN`), Tòa nhà liên kết.
  - Mục **Thiết bị hiện tại**: Tên máy, OS, trạng thái Push Token (`ACTIVE` / `NEEDS_REFRESH`), trạng thái Readiness gần nhất + liên kết nhanh tới `MOB-03`.
  - Mục **Thông tin Pháp lý & An toàn**: Xem lại Tuyên bố kênh bổ trợ (`MOB-01`), Phiên bản ứng dụng.
  - Nút **`Đăng xuất`**: Hiển thị hộp thoại xác nhận *"Khi đăng xuất, thiết bị này sẽ ngừng nhận cảnh báo cháy của tòa nhà"* → gọi API thu hồi/hủy kích hoạt `mobile_device` push token trên Backend rồi xóa local token.

---

## 3. Danh mục & Đặc tả Màn hình Web Admin Portal (Section B)

### 3.1. Ma trận Phân quyền Màn hình Admin Portal theo RBAC

| Screen ID | Tên Màn hình | `SUPER_ADMIN` | `BUILDING_ADMIN` | `OPERATOR` | `END_USER` |
|---|---|:---:|:---:|:---:|:---:|
| `ADM-01` | Login & Mandatory TOTP MFA | Có | Có | Có | **Cấm** |
| `ADM-02` | Live Event & Gateway Health Dashboard | Toàn hệ thống | Tòa nhà được gán | Tòa nhà được gán | **Cấm** |
| `ADM-03` | Building / Floor / Zone & Dry Contact Mapping | Full CRUD | CRUD trong tòa nhà được gán | Chỉ xem (Read-Only) | **Cấm** |
| `ADM-04` | Gateway Management, Drill/Maintenance & Kill-Switch | Full Control | Quản lý trong tòa nhà được gán | Xem trạng thái + Gửi `TEST_DRILL` (nếu được cấp) | **Cấm** |
| `ADM-05` | User & Device Readiness Management | Toàn hệ thống | Trong tòa nhà được gán | Chỉ xem Readiness | **Cấm** |
| `ADM-06` | Event History & 4-Stage Delivery Report | Toàn hệ thống | Trong tòa nhà được gán | Trong tòa nhà được gán | **Cấm** |
| `ADM-07` | Immutable Audit Logs | Toàn hệ thống | Chỉ log thuộc tòa nhà được gán | **Cấm** | **Cấm** |

---

### 3.2. Đặc tả Chi tiết Từng Màn hình Web Admin Portal

#### `ADM-01` – Login & Mandatory TOTP MFA
- **Bước 1:** Đăng nhập bằng Email + Mật khẩu.
- **Bước 2 (Bắt buộc cho `SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`):**
  - Nếu lần đầu: Hiển thị QR Code thiết lập ứng dụng Authenticator (TOTP RFC 6238) + mã dự phòng.
  - Các lần sau: Nhập mã OTP 6 số.
- **Bảo mật UI:** Tự động hết phiên (idle timeout) theo chính sách bảo mật; mọi hành động nhạy cảm (Maintenance Mode, `ALL_CLEAR`, Instant Kill-Switch) yêu cầu **re-verify TOTP MFA** trực tiếp trong modal xác nhận.

#### `ADM-02` – Live Event & Gateway Health Dashboard
- **Mục tiêu:** Màn hình trực ban phòng PCCC — nhìn thấy ngay sự cố đang diễn ra và tình trạng sống của Edge Gateway.
- **Thành phần UI chính:**
  1. **Active Incident Alert Strip (Top Banner):** Nếu có sự cố `FIRE_ALARM` đang `ACTIVE`, hiển thị thanh đỏ cố định kèm âm thanh cảnh báo trình duyệt (nếu user đã tương tác bật audio), nút `Xác nhận tiếp nhận (OPERATOR ACK)` và nút `Phát thông báo ALL_CLEAR (Yêu cầu MFA)`.
  2. **KPI Cards (Realtime / Auto-poll 5–10s hoặc SSE):**
     - Số sự cố đang `ACTIVE` (`FIRE_ALARM`, `FAULT_TROUBLE`, `SUPERVISORY`, `UNKNOWN_EVENT`).
     - Trạng thái Gateway: `ONLINE` (heartbeat < 90s) vs `OFFLINE` (mất heartbeat ≥ 90s — tô đỏ nổi bật).
     - Tỷ lệ thiết bị sẵn sàng (`Device Readiness %` = thiết bị `READY` / tổng thiết bị `ACTIVE`).
  3. **Live Event Stream Table:** Danh sách sự kiện mới nhất với cột: `Event ID`, `Thời gian gốc (UTC+7)`, `Tòa nhà / Zone`, `event_type` (badge màu chuẩn hóa), `Nguồn Gateway`, `Trạng thái sự cố`, `Tóm tắt Delivery (4 giai đoạn)`.
  4. **Gateway Heartbeat Widget:** Danh sách các Gateway kèm thời gian heartbeat cuối cùng (`last_heartbeat_at`), chế độ hiện tại (`NORMAL` / `MAINTENANCE` / `KILLED`).

#### `ADM-03` – Building / Floor / Zone & Dry Contact Channel Mapping
- **Thành phần UI chính:**
  - **Cây cấu trúc (Hierarchy Tree):** `Building` → `Floor` → `Zone` (CRUD cho `SUPER_ADMIN` / `BUILDING_ADMIN`).
  - **Tab Dry Contact Channel Mapping:** Bảng ánh xạ từng kênh đầu vào vật lý của Edge Gateway (ví dụ: `DI-01`, `DI-02`, `DI-03`, `DI-04`) sang `event_type` chuẩn (`FIRE_ALARM`, `FAULT_TROUBLE`, `SUPERVISORY`, `RESET_SILENCE`), `building_id`, và `floor_id`/`zone_id` (tùy chọn nullable ở MVP).
  - **Tab Cấu hình ngưỡng tòa nhà:** Cho phép xem/cấu hình `Debounce (250ms)`, `Dedup Window (30s)`, `Heartbeat Offline Threshold (90s)`, `Push TTL (300s)` trong biên độ an toàn cho phép.

#### `ADM-04` – Gateway Management, Maintenance/Drill Mode & Instant Kill-Switch
- **Thành phần UI chính:**
  1. **Danh sách Gateway:** `gateway_id`, Tên thiết bị, Tòa nhà, Trạng thái kết nối (`ONLINE` / `OFFLINE` / `REVOKED`), `last_heartbeat_at`, hạn chứng chỉ mTLS (`cert_expires_at`), phiên bản firmware/agent.
  2. **Chế độ Bảo trì (Maintenance Mode):**
     - Nút `Bật Maintenance Mode` → mở Modal yêu cầu chọn **TTL tự động tắt** (mặc định `2 giờ`, tối đa `4 giờ`, không cho phép vô thời hạn), nhập lý do bảo trì và **xác thực lại TOTP MFA**.
     - Khi đang bật: Hiển thị đồng hồ đếm ngược TTL nổi bật kèm cảnh báo: *"Sự kiện từ Gateway vẫn được ghi log (`SUPPRESSED_MAINTENANCE`) nhưng KHÔNG bắn push tới cư dân."* Có nút `Tắt ngay`.
  3. **Kích hoạt Diễn tập (`TEST_DRILL`):**
     - Nút `Phát cảnh báo Diễn tập (TEST_DRILL)` → chọn đối tượng đích (nhóm kiểm thử hoặc toàn tòa nhà), xác nhận rõ nhãn `[TEST / DIỄN TẬP]`, yêu cầu **MFA**.
  4. **Instant Kill-Switch (Khẩn cấp bảo mật):**
     - Nút đỏ riêng biệt **`KÍCH HOẠT KILL-SWITCH (VÔ HIỆU HÓA GATEWAY)`** khi nghi ngờ Gateway bị xâm nhập hoặc phát báo giả liên tục.
     - Modal xác nhận 2 lớp (nhập chính xác `gateway_id` + mã **TOTP MFA** + lý do) → thu hồi hiệu lực Gateway trên Backend trong `< 5 giây` và ghi Audit Log bắt buộc.

#### `ADM-05` – User & Device Readiness Management
- **Thành phần UI chính:**
  - **Tab Quản lý Người dùng:** Danh sách người dùng thuộc tòa nhà, lọc theo `role` (`SUPER_ADMIN`, `BUILDING_ADMIN`, `OPERATOR`, `END_USER`), gán tòa nhà (`user_building_assignments`), khóa/mở khóa tài khoản.
  - **Tab Device Readiness Monitor:** Bảng toàn bộ thiết bị di động đã đăng ký với các cột: `Người dùng`, `Vai trò`, `OS & Version`, `Hãng (OEM)`, `Push Token Status`, `Readiness Status` (`READY` / `ATTENTION_REQUIRED` / `NOT_READY`), `Lý do chưa sẵn sàng` (ví dụ: *Tắt quyền Notification*, *Chưa tắt tối ưu pin Xiaomi*), `Lần kiểm tra cuối`.
  - **Bộ lọc cảnh báo:** Lọc nhanh các thiết bị của `OPERATOR` đang `NOT_READY` để Ban quản lý nhắc nhở trực tiếp.

#### `ADM-06` – Event History & 4-Stage Delivery Report
- **Mục tiêu:** Quan sát minh bạch, trung thực toàn bộ vòng đời thông báo; tuyệt đối không gộp chung "Push Accepted" với "User Received".
- **Thành phần UI chính:**
  - **Bộ lọc:** Khoảng thời gian, Tòa nhà, `event_type`, Trạng thái sự cố, `correlation_id`.
  - **Chi tiết Sự kiện & Biểu đồ Phễu 4 Giai đoạn (4-Stage Delivery Funnel):**
    1. `SUBMITTED_BY_BACKEND` (Số thiết bị mục tiêu đã gọi gửi)
    2. `ACCEPTED_BY_PUSH_PROVIDER` (Số APNs/FCM phản hồi 200/202)
    3. `DELIVERED_TO_DEVICE_APP` (Số thiết bị gửi beacon nhận thành công — ghi chú rõ *"Best-effort telemetry"*)
    4. `ACKNOWLEDGED_BY_USER` (Số người dùng bấm xác nhận đã biết)
    - Kèm nhóm trạng thái lỗi/hết hạn tách biệt: `FAILED_RETRYABLE`, `FAILED_PERMANENT` (token chết), `EXPIRED_TTL` (> 300s).
  - **Phân tách theo Tier & Nền tảng:** Xem riêng tỷ lệ ACK của Tier 1 (`OPERATOR`/`BUILDING_ADMIN`) vs Tier 2 (`END_USER`), và tách riêng `iOS (APNs)` vs `Android (FCM)`.
  - **Bảng chi tiết từng thiết bị (`delivery_records`) & Nút Xuất CSV** (che giấu/không xuất token nhạy cảm).

#### `ADM-07` – Immutable Audit Logs
- **Phạm vi truy cập:** Chỉ `SUPER_ADMIN` (toàn hệ thống) và `BUILDING_ADMIN` (trong phạm vi tòa nhà được gán). **Chỉ đọc (Read-Only), không có nút sửa/xóa.**
- **Thành phần UI chính:**
  - Bộ lọc theo `actor_id`, `role`, `action_type` (ví dụ: `MAINTENANCE_MODE_ENABLED`, `GATEWAY_KILL_SWITCH_TRIGGERED`, `ALL_CLEAR_ISSUED`, `TEST_DRILL_TRIGGERED`, `ROLE_CHANGED`, `CHANNEL_MAPPING_UPDATED`), `target_resource`, khoảng thời gian, `correlation_id`.
  - Bảng hiển thị chi tiết JSON diff (trạng thái trước/sau), IP nguồn, kết quả xác thực MFA và timestamp UTC.
