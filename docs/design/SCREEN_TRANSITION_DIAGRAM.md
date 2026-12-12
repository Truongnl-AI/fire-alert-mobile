# SCREEN TRANSITION DIAGRAM – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-DES-FE-02` (Task `FAM-DES-FE`)  
**Giai đoạn:** Phase 1 – Detailed Design  
**Phụ trách:** UADF Frontend Engineer (`UADF-FE-001`)  
**Ngày cập nhật:** 2026-12-11  
**Trạng thái:** `PROPOSED` (Chờ phê duyệt Gate 1)  

---

## 1. Luồng Điều hướng Mobile App (Bao gồm Push Tap từ Cold-Start / Background / Locked)

### 1.1. Sơ đồ Điều hướng Tổng thể Mobile App

```mermaid
flowchart TD
    START(["App Launch / OS Entry"]) --> ENTRY_TYPE{"Entry Source?"}

    %% Normal Launch Path
    ENTRY_TYPE -->|"Normal App Icon Tap"| CHECK_DISC{"Safety Disclaimer Accepted?"}
    CHECK_DISC -->|"No"| MOB01["MOB-01: Onboarding & Safety Disclaimer"]
    MOB01 -->|"Tick Confirm + Continue"| CHECK_AUTH{"Valid Auth Session?"}
    CHECK_DISC -->|"Yes"| CHECK_AUTH

    CHECK_AUTH -->|"No / Expired"| MOB02["MOB-02: Login"]
    MOB02 -->|"Login Success + Register Device"| CHECK_READY{"First Setup or NOT_READY?"}
    CHECK_READY -->|"Yes"| MOB03["MOB-03: Alert Readiness Check & OEM Guide"]
    CHECK_READY -->|"No"| MOB04["MOB-04: Home / Building Status"]
    CHECK_AUTH -->|"Yes"| MOB04

    %% Push Tap / Deep Link Path (Cold-Start, Background, Locked)
    ENTRY_TYPE -->|"Push Notification Tap\n(Cold-Start / Background / Locked)"| PUSH_AUTH{"Valid Auth Session?"}
    PUSH_AUTH -->|"No"| MOB02_DEEP["MOB-02: Login\n(Preserve Pending alert_id)"]
    MOB02_DEEP -->|"Login Success"| MOB05["MOB-05: Emergency Fire Alert Detail"]
    PUSH_AUTH -->|"Yes"| CHECK_STALE{"Event Age > 300s\n(Stale TTL)?"}
    CHECK_STALE -->|"Yes"| MOB05_STALE["MOB-05: Emergency Alert Detail\n(Show Stale Banner + Fetch Live Status)"]
    CHECK_STALE -->|"No"| MOB05

    %% Foreground Push / WebSocket Event
    MOB04 -->|"Foreground FIRE_ALARM / TEST_DRILL\nvia Push or SSE/WS"| MOB05
    MOB06["MOB-06: Notification History"] -->|"Foreground FIRE_ALARM"| MOB05
    MOB07["MOB-07: Profile & Device Settings"] -->|"Foreground FIRE_ALARM"| MOB05

    %% Main Navigation Transitions
    MOB03 -->|"Finish / Skip to Home"| MOB04
    MOB04 -->|"Tap Readiness Banner / Button"| MOB03
    MOB04 -->|"Tap Active Alarm Card"| MOB05
    MOB04 -->|"Tap History Tab"| MOB06
    MOB04 -->|"Tap Profile Tab"| MOB07
    MOB06 -->|"Tap Event Item"| MOB05
    MOB07 -->|"Open Readiness Check"| MOB03
    MOB07 -->|"View Safety Disclaimer"| MOB01
    MOB07 -->|"Logout + Revoke Push Token"| MOB02
    MOB05 -->|"Acknowledge (ACK) / Back"| MOB04
    MOB05_STALE -->|"Back"| MOB04
```

### 1.2. Quy tắc Xử lý Trạng thái Khởi chạy từ Push Notification (`MOB-05` Deep Link)

| Trạng thái App khi người dùng chạm Push | Hành vi điều hướng (`PROPOSED`) | Xử lý dữ liệu & bảo mật |
|---|---|---|
| **Cold-Start (Terminated / Killed)** | Native Layer (Swift/Kotlin) lưu `initial_alert_payload` → Flutter khởi động router, kiểm tra token trong Keychain/Keystore → nếu hợp lệ, mở thẳng `MOB-05` với stack nền là `MOB-04` (bấm Back sẽ về `MOB-04`, không thoát app). | Gọi đồng thời `GET /api/v1/alerts/{alarm_event_id}` để lấy trạng thái mới nhất (`ACTIVE`/`CLEARED`), tránh hiển thị thông tin cũ. |
| **Background (Đang chạy nền)** | OS đưa app lên Foreground, phát sự kiện deep-link `fam://alerts/{alarm_event_id}` → điều hướng ngay (push/replace) tới `MOB-05`. | Nếu đang ở `MOB-05` của cùng `alarm_event_id` thì chỉ cập nhật state tại chỗ, không tạo màn hình trùng lặp. |
| **Locked Screen (Màn hình đang khóa)** | - **iOS:** Chạm vào notification trên Lock Screen → iOS yêu cầu FaceID/TouchID/Passcode → mở thẳng `MOB-05`.<br>- **Android:** Nếu có quyền `USE_FULL_SCREEN_INTENT` (Android 14+ đã cấp) có thể hiện Activity cảnh báo trên Lock Screen; nếu không có quyền (graceful fallback), chạm vào Heads-up Notification → mở khóa màn hình → vào thẳng `MOB-05`. | Không hiển thị dữ liệu cá nhân nhạy cảm (PII) trên Lock Screen notification; chỉ hiển thị tên tòa nhà, loại cảnh báo và thời điểm. |
| **Phiên đăng nhập hết hạn khi chạm Push** | Chuyển sang `MOB-02` (Login) nhưng giữ `pending_alert_id` trong bộ nhớ tạm → ngay sau khi đăng nhập thành công, tự động chuyển vào `MOB-05`. | Không cho phép xem chi tiết sự cố tòa nhà hay gửi ACK khi chưa xác thực danh tính. |
| **App vừa có mạng trở lại (Offline → Online)** | Tại `MOB-04` / `MOB-06`, tự động gọi `GET /api/v1/buildings/{building_id}/active-incidents`; nếu phát hiện `FIRE_ALARM` đang `ACTIVE`, hiển thị Hero Card đỏ nổi bật và cho phép vào `MOB-05` ngay. | Đảm bảo State Reconciliation khi push bị rơi trong lúc mất mạng. |

---

## 2. Luồng Điều hướng Web Admin Portal theo Phân quyền RBAC

### 2.1. Sơ đồ Điều hướng & Kiểm soát Truy cập (RBAC + Mandatory MFA)

```mermaid
flowchart TD
    WEB_START(["Browser Open Admin Portal"]) --> CHECK_JWT{"Valid JWT +\nMFA Verified?"}
    CHECK_JWT -->|"No"| ADM01["ADM-01: Login & Mandatory TOTP MFA"]
    ADM01 --> CHECK_ROLE{"Check RBAC Role"}

    CHECK_ROLE -->|"END_USER"| FORBIDDEN["403 Forbidden\n(Redirect / Notice: Use Mobile App)"]
    CHECK_ROLE -->|"SUPER_ADMIN /\nBUILDING_ADMIN /\nOPERATOR"| ADM02["ADM-02: Live Event & Gateway Health Dashboard"]
    CHECK_JWT -->|"Yes"| CHECK_ROLE

    %% Navigation from Dashboard
    ADM02 -->|"Menu: Buildings & Mapping"| ADM03["ADM-03: Building / Floor / Zone & Dry Contact Mapping"]
    ADM02 -->|"Menu: Gateways & Modes"| ADM04["ADM-04: Gateway Management, Maintenance/Drill & Kill-Switch"]
    ADM02 -->|"Menu: Users & Readiness"| ADM05["ADM-05: User & Device Readiness Management"]
    ADM02 -->|"Menu: Events & Delivery"| ADM06["ADM-06: Event History & 4-Stage Delivery Report"]
    ADM02 -->|"Menu: Audit Logs\n(SUPER_ADMIN / BUILDING_ADMIN only)"| ADM07["ADM-07: Immutable Audit Logs"]

    %% RBAC Guards for Sensitive Operations
    ADM02 -->|"Issue ALL_CLEAR"| MFA_GATE1{"Re-verify TOTP MFA\n(ADMIN / OPERATOR)"}
    MFA_GATE1 -->|"Verified"| ALL_CLEAR_OK["Execute ALL_CLEAR + Write Audit Log"]

    ADM04 -->|"Enable Maintenance Mode\n(Default 2h, Max 4h TTL)"| MFA_GATE2{"Re-verify TOTP MFA\n(SUPER_ADMIN / BUILDING_ADMIN)"}
    MFA_GATE2 -->|"Verified"| MAINT_OK["Activate Maintenance Mode + Countdown"]

    ADM04 -->|"Trigger Instant Kill-Switch\n(< 5s Revoke)"| MFA_GATE3{"Confirm gateway_id +\nRe-verify TOTP MFA\n(SUPER_ADMIN / BUILDING_ADMIN)"}
    MFA_GATE3 -->|"Verified"| KILL_OK["Revoke Gateway + Write Audit Log"]

    ADM04 -->|"Trigger TEST_DRILL"| MFA_GATE4{"Re-verify TOTP MFA"}
    MFA_GATE4 -->|"Verified"| DRILL_OK["Dispatch TEST_DRILL Event"]

    %% Logout / Session Timeout
    ADM02 -->|"Logout / Idle Timeout"| ADM01
```

### 2.2. Ma trận Chuyển màn hình & Quyền Thao tác Theo Vai trò

| Vai trò (`role`) | Màn hình đích sau Login | Phạm vi dữ liệu (ABAC) | Hạn chế điều hướng & Thao tác |
|---|---|---|---|
| `SUPER_ADMIN` | `ADM-02` (Toàn bộ tòa nhà) | Không giới hạn `building_id` | Truy cập đầy đủ `ADM-02` đến `ADM-07`; được phép CRUD tòa nhà, cấu hình toàn cục, Kill-Switch, Maintenance Mode, xem Audit Log toàn hệ thống. |
| `BUILDING_ADMIN` | `ADM-02` (Lọc sẵn theo `building_id` được gán) | Chỉ các tòa nhà trong `user_building_assignments` | Truy cập `ADM-02` đến `ADM-07` trong phạm vi tòa nhà được gán; **không thấy** tòa nhà khác hoặc Audit Log hệ thống ngoài phạm vi. |
| `OPERATOR` | `ADM-02` (Chế độ trực ban phòng PCCC) | Chỉ các tòa nhà trong `user_building_assignments` | - `ADM-02` & `ADM-06`: Xem live event, bấm `OPERATOR ACK`, xem 4-stage delivery report.<br>- `ADM-03` & `ADM-05`: Chỉ xem (`Read-Only`), ẩn nút tạo/sửa/xóa.<br>- `ADM-04`: Xem trạng thái Gateway; **ẩn** nút Kill-Switch và Maintenance Mode.<br>- `ADM-07`: **Ẩn menu & chặn route (HTTP 403)**. |
| `END_USER` | **Chặn truy cập (403)** | Không áp dụng trên Web Admin | Hiển thị thông báo tài khoản cư dân chỉ sử dụng trên Mobile App (`FAM`). |
