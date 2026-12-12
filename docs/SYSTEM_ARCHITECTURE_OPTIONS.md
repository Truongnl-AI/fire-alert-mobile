# Đánh Giá Phương Án Kiến Trúc Hệ Thống, Chi Phí & Vận Hành (System Architecture Options, Cost & Operational Research)

**Mã tài liệu:** `FAM-ARCH-001`  
**Dự án:** Fire Alert Mobile System (`FAM`)  
**Phạm vi:** Task 6.4 (System Architecture Options) & Task 6.6 (Cost & Operational Research)  
**Giai đoạn:** Phase 0 – Project Initialization & Technical Research  
**Trạng thái:** `PROPOSED` (Chờ Technical Lead rà soát & Stakeholder phê duyệt)  
**Người thực hiện:** UADF AWS Engineer (`UADF-AWS-001`)  

> [!CAUTION]
> **Cảnh báo an toàn bắt buộc (Mandatory Safety Boundary):**  
> Hệ thống `FAM` và ứng dụng di động chỉ là **kênh thông báo bổ trợ (supplementary notification channel)**, tuyệt đối **không thay thế** và **không can thiệp điều khiển** vào hệ thống báo cháy trung tâm (FACP – Fire Alarm Control Panel), đầu báo khói/nhiệt, còi/đèn báo động hoặc hệ thống sơ tán đã được kiểm định theo tiêu chuẩn PCCC. Mọi kết nối từ `Integration Gateway` tới `FACP` bắt buộc phải là **một chiều, chỉ đọc (read-only, electrically isolated)** và do đơn vị PCCC có chứng chỉ thi công.

---

## Quy ước phân loại thông tin (Evidence & Certainty Classification)

Theo tiêu chuẩn chất lượng UADF, mọi nhận định và con số trong tài liệu được gắn nhãn rõ ràng:

- **`VERIFIED` / `CONFIRMED FACT`**: Sự thật kỹ thuật đã được xác nhận trong phạm vi tài liệu dự án hoặc đặc tính nền tảng tiêu chuẩn (không bịa đặt bảng giá cố định).
- **`ESTIMATE`**: Ước lượng sơ bộ về công sức phát triển hoặc dải chi phí để phục vụ lập ngân sách Phase 0; **không phải báo giá cam kết**.
- **`ASSUMPTION`**: Giả định đầu vào dùng để xây dựng kiến trúc và ước tính chi phí; cần xác nhận lại với khách hàng/stakeholder trước Phase 1.
- **`PROPOSED`**: Đề xuất kiến trúc, mục tiêu HA/DR (`RPO`/`RTO`), hoặc lộ trình triển khai chờ phê duyệt.
- **`UNKNOWN`**: Thông tin chưa có dữ liệu xác nhận từ thực tế tòa nhà/khách hàng (ví dụ: chủng loại FACP, số lượng cư dân chính xác, quy định pháp lý địa phương).

---

## 1. Kiến trúc thành phần logic tổng thể (High-Level Logical Component Architecture)

### 1.1. Sơ đồ kiến trúc logic đầu-cuối (End-to-End Logical Flow)

```mermaid
flowchart LR
    subgraph Building["Building Site (On-Premise)"]
        FACP["Certified Fire Alarm Panel (FACP)"]
        ISO["Read-Only Isolation Interface (Dry Contact / Serial / BACnet)"]
        GW["Integration Gateway (Edge Device + UPS + Dual-WAN)"]
        LOCAL["Optional Local LAN Relay (Security Desk Dashboard)"]
        FACP -->|"One-Way Read-Only"| ISO
        ISO --> GW
        GW -.->|"Local Fallback (Option 3)"| LOCAL
    end

    subgraph Cloud["AWS Cloud Platform (ap-southeast-1 - PROPOSED)"]
        ING["Ingestion & Auth Layer (mTLS / TLS 1.3 + Device Identity)"]
        EVT["Event Processing & Deduplication (Validation, State Machine, Zone Mapping)"]
        DB["Primary Database (PostgreSQL / DynamoDB + Audit Store)"]
        CACHE["State & Dedup Cache (Redis / Valkey)"]
        ORCH["Notification Orchestrator (Priority Routing, Escalation, Retry)"]
        Q["Durable Queue & DLQ (SQS FIFO / Standard)"]
        ADM_API["Admin & Mobile Backend API (REST / WebSocket)"]
        OBS["Observability & Alerting (CloudWatch, Logs, Metrics, Heartbeat Monitor)"]

        ING --> EVT
        EVT --> CACHE
        EVT --> DB
        EVT --> Q
        Q --> ORCH
        ORCH --> DB
        ADM_API --> DB
        ING -.-> OBS
        EVT -.-> OBS
        ORCH -.-> OBS
    end

    subgraph Delivery["Notification Channels"]
        APNS["Apple APNs (Critical Alerts / Time Sensitive)"]
        FCM["Firebase FCM (High Priority Android)"]
        FALLBACK["Fallback Channels (SMS / Automated Voice / In-App WS)"]
    end

    subgraph Clients["End Users & Operators"]
        MOBILE["Mobile App (iOS / Android - Residents & Staff)"]
        ADMIN["Admin Portal (Web SPA - Building Ops & Super Admin)"]
    end

    GW -->|"TLS 1.3 / mTLS (Event + Heartbeat)"| ING
    ORCH --> APNS
    ORCH --> FCM
    ORCH -->|"Timeout / Failure / Escalation"| FALLBACK
    APNS --> MOBILE
    FCM --> MOBILE
    FALLBACK --> MOBILE
    MOBILE <-->|"Ack / Status / Device Token"| ADM_API
    ADMIN <-->|"HTTPS + OIDC/RBAC"| ADM_API
```

### 1.2. Vai trò từng thành phần logic

| Thành phần | Trách nhiệm chính | Yêu cầu phi chức năng cốt lõi |
| :--- | :--- | :--- |
| **Integration Gateway (Edge)** | Đọc tín hiệu sự kiện từ `FACP` qua giao diện cách ly một chiều; chuẩn hóa payload (`FIRE_ALARM`, `FAULT`, `SUPERVISORY`, `RESET`, `DRILL`); gửi `heartbeat` định kỳ (ví dụ mỗi 30 giây – `PROPOSED`); lưu đệm cục bộ (`store-and-forward`) khi mất mạng. | Cách ly điện hoàn toàn với `FACP`; có nguồn dự phòng UPS/pin; hỗ trợ `Dual-WAN` (Ethernet tòa nhà + 4G/5G SIM). |
| **Ingestion & Auth Layer** | Tiếp nhận sự kiện và `heartbeat` từ Gateway qua `TLS 1.3` + `mTLS` (X.509 client certificate per gateway) hoặc `HMAC` ký số; chống replay attack (`timestamp` + `nonce`), rate limiting tách biệt luồng khẩn cấp và luồng thường. | Xác thực mạnh cấp thiết bị; độ trễ tiếp nhận thấp (`< 200ms` – `PROPOSED`); không chặn sự kiện `FIRE_ALARM` bởi rate-limit của `heartbeat`. |
| **Event Processing & Deduplication** | Xác thực cấu trúc sự kiện; chống trùng lặp (`deduplication` / `idempotency key`) khi cảm biến kích hoạt liên tục nhiều zone trong vài giây; ánh xạ `FACP Zone/Loop` sang `Building -> Floor -> Zone`; quản lý trạng thái vòng đời sự cố (`ACTIVE` -> `ACKNOWLEDGED` -> `RESOLVED`). | Ngăn bão thông báo (`alert storm`); bảo toàn thứ tự sự kiện theo tòa nhà; ghi nhận nhật ký bất biến (`immutable audit log`). |
| **Notification Orchestrator** | Truy vấn danh sách người nhận mục tiêu (theo tòa nhà, tầng, vai trò: BQL, PCCC cơ sở, cư dân); phân luồng ưu tiên; gửi song song qua `APNs` / `FCM`; kích hoạt `Fallback` (SMS/Voice) cho nhóm trọng yếu hoặc khi Push không được xác nhận (`ACK`) trong ngưỡng thời gian (`PROPOSED`). | Tách biệt hoàn toàn bằng hàng đợi (`SQS`) để retry có kiểm soát và có `Dead-Letter Queue (DLQ)`; không để lỗi 1 token làm nghẽn cả batch. |
| **Delivery Channels (`APNs`/`FCM` + Fallback)** | Kênh chính là Push Notification (`APNs` Critical Alerts / Time-Sensitive trên iOS; `FCM` High Priority trên Android); kênh bổ trợ/dự phòng gồm `WebSocket` (khi app đang mở), `SMS` và `Automated Voice Call` cho BQL/đội PCCC cơ sở. | Phụ thuộc hạ tầng bên thứ ba (Apple, Google, nhà mạng viễn thông) – **không thể cam kết SLA gửi tới 100% thiết bị**. |
| **Mobile App & Admin Portal** | **Mobile App:** Nhận cảnh báo khẩn cấp, hiển thị vị trí cháy (tòa/tầng/zone), hướng dẫn sơ tán, nút xác nhận an toàn (`I'm Safe` / `ACK`), nhận thông báo diễn tập (`DRILL`).<br>**Admin Portal:** Quản trị tòa nhà, mapping zone, giám sát sức khỏe Gateway, theo dõi sự cố real-time, tra cứu audit log. | Phân biệt rõ chế độ `REAL ALARM` và `DRILL/TEST`; kiểm soát quyền truy cập `RBAC` chặt chẽ. |
| **Observability & Heartbeat Monitor** | Thu thập logs, metrics, distributed tracing; **giám sát thụ động `Gateway Heartbeat`** (nếu mất nhịp > 90–120 giây thì lập tức cảnh báo cho BQL & đội vận hành). | Cảnh báo 24/7 khi Gateway offline, hàng đợi tồn đọng (`queue depth`), tỷ lệ lỗi `APNs`/`FCM` tăng đột biến. |

---

## 2. So sánh 3 phương án kiến trúc cụ thể (Architecture Options Comparison)

Tất cả các phương án dưới đây giả định triển khai AWS tại Region gần Việt Nam nhất như `ap-southeast-1` (Singapore) (`PROPOSED` / `ASSUMPTION`, do AWS chưa có Region vật lý tại Việt Nam tính đến thời điểm lập tài liệu).

### 2.1. Option 1: Modular Monolith + Managed Queue/Push trên AWS (Cân bằng cho MVP & 1–20 tòa nhà)

- **Kiến trúc AWS đề xuất (`PROPOSED`):**
  - **Networking:** `VPC` với Public Subnets (ALB, NAT Gateway) và Private Subnets (Compute, DB, Cache).
  - **Edge Ingestion & API:** `Application Load Balancer (ALB)` (hỗ trợ `mTLS` hoặc terminates TLS tại NLB/ALB) định tuyến tới cụm `Amazon ECS on Fargate` chạy ứng dụng **Modular Monolith** (Node.js/TypeScript hoặc Go/.NET – tách module rõ ràng: `Ingestion`, `EventEngine`, `Notification`, `AdminAPI`, `Heartbeat`).
  - **Async Processing:** `Amazon SQS` (Standard/FIFO + DLQ) tách luồng nhận sự kiện khỏi luồng gọi `APNs`/`FCM`/SMS Worker (chạy trên ECS Worker Service).
  - **Data & Cache:** `Amazon RDS for PostgreSQL` (`Multi-AZ` cho Production; Single-AZ cho Dev/Staging) + `Amazon ElastiCache (Redis/Valkey)` cho deduplication, device session và WebSocket pub/sub.
  - **Frontend / Admin Portal:** `Amazon S3` + `Amazon CloudFront` + `AWS WAF`.
  - **Auth & Secrets:** `Amazon Cognito` (hoặc OIDC tương đương) + `AWS Secrets Manager` (lưu APNs p8 key, FCM service account, DB credentials).
  - **Observability:** `Amazon CloudWatch` (Logs, Metrics, Dashboards, Alarms) + `Amazon SNS` cảnh báo vận hành.

- **Ưu điểm:**
  - **Không có cold-start:** ECS Fargate chạy luôn sẵn (`warm`), độ trễ xử lý từ lúc nhận event đến lúc đẩy sang APNs/FCM ổn định và dự đoán được (`< 1–2 giây` trong nội bộ Cloud – `PROPOSED`).
  - **Đơn giản hóa phát triển & kiểm thử:** Một codebase có cấu trúc module chặt chẽ giúp đội nhỏ phát triển nhanh, dễ debug, dễ kiểm soát transaction ACID trong PostgreSQL (đặc biệt quan trọng cho mapping Zone và Audit Log).
  - **Dễ nâng cấp (Evolutionary):** Khi quy mô lớn lên, có thể tách riêng `Notification Worker` hoặc `Ingestion Service` thành microservice độc lập mà không phải viết lại từ đầu.
  - **Hỗ trợ WebSocket tốt:** Dễ duy trì kết nối real-time cho Admin Portal và Mobile App khi đang mở.

- **Nhược điểm / Trade-offs:**
  - Chi phí nền cố định hàng tháng cao hơn Serverless khi lưu lượng rất thấp (do luôn duy trì tối thiểu 2 tasks Fargate + RDS + NAT Gateway ở môi trường Production HA).
  - Cần quản lý scaling policies (CPU/Memory/SQS Queue Depth) cho ECS tasks.
  - **Chưa giải quyết trường hợp mất Internet toàn tòa nhà** nếu không kết hợp thêm thành phần Edge dự phòng (xem Option 3).

- **Phù hợp nhất cho:** Giai đoạn MVP / Pilot (1–3 tòa nhà) và mở rộng giai đoạn đầu (5–20 tòa nhà) với đội kỹ thuật tinh gọn.

---

### 2.2. Option 2: Serverless Event-Driven trên AWS (Pay-Per-Use tối đa)

- **Kiến trúc AWS đề xuất (`PROPOSED`):**
  - **Device Ingestion:** `AWS IoT Core` (MQTT over TLS 1.3 + X.509 certificate per gateway, Device Shadow quản lý trạng thái online/offline tự động).
  - **Event Routing & Compute:** `AWS IoT Rules` -> `Amazon EventBridge` / `Amazon SQS` -> `AWS Lambda` (Ingestion, Dedup, Fan-out Notification Workers).
  - **Data Store:** `Amazon DynamoDB` (lưu device tokens, event state, dedup TTL) hoặc `Amazon Aurora Serverless v2 (PostgreSQL)` cho dữ liệu quan hệ (buildings, zones, RBAC, audit).
  - **Notification:** `AWS Lambda` gọi trực tiếp `APNs`/`FCM` hoặc qua `Amazon SNS Mobile Push` + `AWS End User Messaging` (SMS/Voice).
  - **Admin/Mobile API:** `Amazon API Gateway (HTTP/WebSocket API)` + `AWS Lambda` + `Amazon Cognito`.

- **Ưu điểm:**
  - **Tối ưu chi phí ở trạng thái chờ (Idle):** Hệ thống báo cháy có đặc thù **99.9% thời gian rất ít sự kiện thực (chỉ có heartbeat)** và **bùng nổ đột ngột (spiky traffic)** khi có cháy thật hoặc diễn tập. Serverless tự động scale-to-zero hoặc scale tức thì theo tải.
  - **`AWS IoT Core` mạnh cho quản lý đội thiết bị Gateway:** Tích hợp sẵn chứng chỉ X.509, `Last Will and Testament (LWT)` của MQTT giúp phát hiện Gateway mất kết nối gần như tức thời (nhanh hơn polling).
  - **Giảm tải vận hành hạ tầng (No OS/Cluster patching):** AWS quản lý hoàn toàn runtime và HA đa vùng (Multi-AZ mặc định cho Lambda, DynamoDB, SQS, IoT Core).

- **Nhược điểm / Trade-offs:**
  - **Rủi ro Cold-Start & Độ trễ biến thiên:** Với hệ thống cảnh báo khẩn cấp, nếu Lambda bị cold-start (nhất là khi đặt trong VPC hoặc dùng runtime nặng) có thể thêm 500ms–3s độ trễ vào đúng thời điểm cháy xảy ra (cần `Provisioned Concurrency` cho luồng khẩn cấp, làm tăng chi phí cố định).
  - **Độ phức tạp phân tán cao hơn:** Khó debug luồng sự kiện phân mảnh qua nhiều Lambda/EventBridge/SQS; quản lý giới hạn concurrency và kết nối DB (cần `RDS Proxy` nếu dùng PostgreSQL).
  - **Vendor Lock-in cao với AWS:** Phụ thuộc sâu vào IoT Core, EventBridge, DynamoDB, API Gateway WebSocket.
  - **Vẫn không xử lý được mất Internet tại tòa nhà** nếu không có Edge local fallback.

- **Phù hợp nhất cho:** Hệ thống quy mô lớn (50–500+ tòa nhà) có đội ngũ thành thạo Serverless/AWS IoT Core và muốn tối ưu hóa quản lý hàng trăm thiết bị Gateway qua MQTT.

---

### 2.3. Option 3: Hybrid Edge-Local + Cloud (Chống chịu mất Internet tại tòa nhà)

- **Kiến trúc tổng thể (`PROPOSED`):**
  - **Tầng Edge tại tòa nhà (On-Premise):**
    - `Industrial Edge Gateway` chạy phần mềm cục bộ có **Local Event Engine**, **Local Store-and-Forward Buffer (SQLite/embedded queue)**, **Dual-WAN Failover** (mạng LAN tòa nhà + 4G/5G SIM đa nhà mạng tích hợp), và **UPS/Pin dự phòng** tối thiểu 4–8 giờ (`ASSUMPTION`).
    - **Local LAN Relay / On-Site Fallback:** Khi tòa nhà mất kết nối Internet hoàn toàn (cả cáp quang lẫn sóng di động bị nghẽn), Gateway vẫn đẩy cảnh báo trực tiếp qua mạng LAN nội bộ tới **Màn hình trực ban/Phòng bảo vệ (Local Security Desk Dashboard)**, loa/đèn bổ trợ nội bộ (nếu có) hoặc phát Wi-Fi/LAN alert tới thiết bị bảo vệ trong tòa nhà.
    - Tùy chọn nâng cao: Modem GSM/LTE cục bộ tại Gateway có thể gửi **SMS trực tiếp** tới 3–5 số điện thoại khẩn cấp của BQL khi không kết nối được Cloud (`PROPOSED` – cần thẩm định chi phí & độ tin cậy sóng di động tại tầng hầm).
  - **Tầng Cloud (AWS):**
    - Sử dụng nền tảng của **Option 1** (ECS Fargate + RDS + SQS) hoặc **Option 2** (IoT Core + Lambda) để quản trị tập trung đa tòa nhà, lưu trữ lịch sử, và gửi Mobile Push (`APNs`/`FCM`) tới cư dân đang ở trong hoặc ngoài tòa nhà.

- **Ưu điểm:**
  - **Độ tin cậy cao nhất trong kịch bản thực tế PCCC:** Sự cố cháy thực tế rất dễ gây đứt cáp quang, mất điện phòng máy chủ tòa nhà hoặc nghẽn mạng. Lớp Edge với Dual-WAN + UPS + Local LAN Fallback giúp duy trì cảnh báo cục bộ cho BQL/bảo vệ ngay cả khi mất Internet.
  - **Không mất dữ liệu sự kiện:** Cơ chế `store-and-forward` đảm bảo mọi sự kiện được đồng bộ đầy đủ lên Cloud kèm timestamp gốc khi kết nối phục hồi.
  - **Tách biệt rõ miền an toàn (Safety Isolation):** Gateway cục bộ đóng vai trò tường lửa vật lý/logic giữa mạng `FACP` và Internet.

- **Nhược điểm / Trade-offs:**
  - **Chi phí phần cứng & triển khai thực địa cao hơn:** Cần thiết bị công nghiệp chuẩn DIN-rail, UPS, SIM 4G/5G có gói cước duy trì hàng tháng, và công lắp đặt/bảo trì tại từng tòa nhà.
  - **Phức tạp hóa vận hành thiết bị Edge:** Cần cơ chế cập nhật phần mềm từ xa an toàn (`Signed OTA Updates`), quản lý chứng chỉ hết hạn, và quy trình thay thế phần cứng khi hỏng hóc.
  - **Không thể gửi `APNs`/`FCM` nếu mất Internet hoàn toàn:** Ngay cả với Option 3, `APNs` và `FCM` bắt buộc phải đi qua Internet; Local Fallback chỉ hỗ trợ thiết bị kết nối chung mạng LAN/Wi-Fi nội bộ (chủ yếu là BQL/bảo vệ) hoặc qua GSM SMS trực tiếp.

- **Phù hợp nhất cho:** Môi trường Production thực tế yêu cầu độ tin cậy cao cho chung cư, tòa nhà văn phòng, nhà xưởng, khách sạn có yêu cầu nghiêm ngặt về tính sẵn sàng khi mất điện/mất mạng.

---

## 3. Đánh giá sự cần thiết và phạm vi của Admin Portal

### 3.1. Admin Portal có bắt buộc không?

**Kết luận (`PROPOSED`):** **BẮT BUỘC PHẢI CÓ** ngay từ giai đoạn MVP/Pilot (dù ở mức gọn nhẹ), không thể vận hành hệ thống báo cháy đa người dùng chỉ bằng cấu hình thủ công trong database. Lý do:
1. **Mapping chính xác `FACP Zone -> Tòa nhà / Tầng / Khu vực`:** Nếu cấu hình sai 1 zone trong DB thủ công, cư dân tầng 15 có thể nhận nhầm cảnh báo cháy tầng 3 (rủi ro an toàn nghiêm trọng). Admin Portal cung cấp giao diện kiểm tra và xác nhận mapping.
2. **Giám sát sức khỏe Gateway (Heartbeat Monitoring):** BQL cần biết ngay khi Gateway mất điện, mất mạng hoặc lỗi đọc `FACP` trước khi cháy xảy ra.
3. **Chế độ Diễn tập / Kiểm thử (`Drill / Test Mode`):** Cần công cụ có kiểm soát phân quyền để BQL bật/tắt chế độ diễn tập PCCC, tránh gây hoảng loạn vì nhầm lẫn với cháy thật.
4. **Truy vết & Trách nhiệm pháp lý (`Audit Logs`):** Mọi sự kiện báo cháy, thời điểm gửi push, ai đã xác nhận, ai thay đổi cấu hình zone đều phải xem được và xuất báo cáo khi cơ quan PCCC hoặc BQL yêu cầu.

### 3.2. Phân tách phạm vi Admin Portal theo giai đoạn (`PROPOSED`)

| Nhóm chức năng | MVP / Pilot (Phase 1) | Production / Multi-Building (Phase 2+) |
| :--- | :--- | :--- |
| **Quản lý Tòa nhà / Tầng / Zone** | CRUD cơ bản cho 1–3 tòa nhà; ánh xạ `FACP Zone ID` -> Tên khu vực hiển thị. | Hỗ trợ Multi-tenant (nhiều công ty quản lý tòa nhà), import/export sơ đồ zone, upload sơ đồ thoát hiểm theo tầng. |
| **Quản lý Người dùng & Thiết bị** | Quản lý tài khoản BQL/cư dân (RBAC cơ bản: `SuperAdmin`, `BuildingAdmin`, `SecurityStaff`, `Resident`), xem danh sách thiết bị đã đăng ký push token. | Tự đăng ký kèm duyệt cư dân (QR/mã căn hộ), quản lý nhóm ưu tiên (đội PCCC cơ sở), vô hiệu hóa thiết bị từ xa. |
| **Giám sát Gateway Health** | Hiển thị trạng thái `ONLINE / OFFLINE`, thời điểm `last_heartbeat`, mức pin/nguồn (nếu phần cứng hỗ trợ). | Biểu đồ uptime, trạng thái `WAN1 (LAN) vs WAN2 (4G)`, quản lý phiên bản firmware/OTA, cảnh báo chủ động qua Email/SMS/Telegram/PagerDuty. |
| **Real-time Event Monitor** | Màn hình theo dõi sự cố đang diễn ra (`ACTIVE`), lịch sử sự cố, tỷ lệ thiết bị đã nhận/xác nhận (`ACK`). | Tích hợp quy trình xử lý sự cố (SOP checklist cho bảo vệ), gửi thông báo cập nhật tình hình ("Đang kiểm tra" / "Báo giả" / "Đã an toàn"), kích hoạt SMS/Voice escalation thủ công. |
| **Chế độ Diễn tập (`Drill Mode`)** | Bật/tắt chế độ test cho từng tòa nhà hoặc nhóm thiết bị thử nghiệm (có banner cảnh báo rõ ràng). | Lập lịch diễn tập định kỳ, báo cáo đánh giá thời gian phản hồi sau diễn tập. |
| **Audit Logs & Reporting** | Nhật ký bất biến các sự kiện báo cháy và thay đổi cấu hình cốt lõi (xem & lọc cơ bản). | Xuất báo cáo PDF/CSV theo tháng/quý, lưu trữ dài hạn tuân thủ (`S3 Object Lock`), tích hợp SIEM. |

**Kiến trúc triển khai Admin Portal (`PROPOSED`):** Web SPA (React/Next.js) host trên `Amazon S3` + `Amazon CloudFront`, bảo vệ bởi `AWS WAF`, xác thực qua `Amazon Cognito` bắt buộc **MFA** cho tất cả tài khoản `Admin` và `SecurityStaff`.

---

## 4. Đánh giá Tính sẵn sàng cao (HA), Khả năng mở rộng (Scalability) & Khôi phục thảm họa (DR)

### 4.1. Kiến trúc High Availability (HA)

- **Cloud Compute & Networking (Multi-AZ):** Triển khai tối thiểu 2 `Availability Zones (AZ)` trong cùng Region (`ap-southeast-1a`, `ap-southeast-1b`). `ALB` phân tải tự động; `ECS Fargate` duy trì ít nhất 2 tasks trên 2 AZ khác nhau.
- **Database HA:** `Amazon RDS PostgreSQL Multi-AZ` (synchronous replication sang Standby AZ; tự động failover trong khoảng 60–120 giây – `VERIFIED` là đặc tính tiêu chuẩn của RDS Multi-AZ, thời gian thực tế phụ thuộc tải).
- **Queue & Cache HA:** `Amazon SQS` mặc định có độ bền cao trên nhiều AZ (`VERIFIED`). `ElastiCache` bật `Multi-AZ with Automatic Failover` cho môi trường Production.
- **Edge HA (Tại tòa nhà):** Bắt buộc kết hợp **UPS/Pin dự phòng** + **Dual-WAN (Ethernet + 4G/5G SIM)** để loại bỏ Single Point of Failure (SPOF) tại đường truyền Internet của tòa nhà.

### 4.2. Khả năng mở rộng (Scalability)

- **Đặc thù tải của `FAM`:** Tải nền rất nhỏ (chủ yếu `heartbeat` mỗi 30 giây/tòa nhà), nhưng **tải đỉnh (burst)** xảy ra đột ngột khi một khu đô thị lớn (ví dụ 2.000–10.000 cư dân) đồng thời nhận cảnh báo cháy và mở app xem thông tin + bấm `ACK`.
- **Chiến lược Scale (`PROPOSED`):**
  - **Tách luồng ghi sự kiện và luồng fan-out thông báo:** Sự kiện cháy được đẩy ngay vào `SQS` để tránh nghẽn luồng tiếp nhận.
  - **Batching & Concurrency cho Push:** Worker chia danh sách device token theo batch (ví dụ 500 tokens/batch cho FCM, HTTP/2 multiplexing cho APNs) và scale ngang theo metric `ApproximateNumberOfMessagesVisible` của `SQS`.
  - **Bảo vệ Database khi cư dân đồng loạt mở App:** Cache thông tin sự cố đang hoạt động (`Active Incident Payload` và sơ đồ thoát hiểm) trên `ElastiCache/Redis` và `CloudFront` để tránh "thundering herd" đánh sập `RDS`.

### 4.3. Sao lưu, Khôi phục & Mục tiêu DR (`RPO` / `RTO` – `PROPOSED`)

> [!IMPORTANT]
> Các chỉ số `RPO` và `RTO` dưới đây là **mục tiêu đề xuất (`PROPOSED`)** để thiết kế hạ tầng, **không phải cam kết SLA đầu-cuối (End-to-End Delivery SLA)**. Do đường truyền Internet, `APNs`, `FCM` và mạng viễn thông nằm ngoài tầm kiểm soát của hệ thống, không được phép cam kết "100% cư dân nhận được thông báo trong X giây".

| Cấp độ dịch vụ | Thành phần | Mục tiêu `RPO` (`PROPOSED`) | Mục tiêu `RTO` (`PROPOSED`) | Cơ chế Failover & Backup |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 1 – Critical Alert Path** | Ingestion, Event Processing, Notification Orchestrator, Queue | `~0` (sự kiện được buffer tại Gateway + SQS Multi-AZ) | `< 2 phút` (Multi-AZ auto-failover nội Region) | Multi-AZ active-active cho Stateless Compute & SQS; RDS Multi-AZ auto-failover; Edge Gateway tự retry & gửi local fallback khi Cloud gián đoạn. |
| **Tier 2 – Operational & Admin** | Admin Portal, Reporting, User Management | `< 5 phút` (RDS Point-in-Time Recovery - PITR) | `< 30 phút` (Single-Region failure: Pilot Light / Backup-Restore) | Automated RDS daily snapshots (lưu 30 ngày) + transaction logs liên tục (`PITR`); IaC (Terraform/CDK) sẵn sàng dựng lại stack ở Region dự phòng nếu Region chính gặp sự cố kéo dài. |
| **Tier 3 – Audit & Compliance Logs** | Fire Event Logs, Delivery Receipts, Config Audit | `~0` (S3 cross-AZ durability) | `< 4 giờ` | Lưu bản sao bất biến trên `Amazon S3` (bật Versioning + `S3 Object Lock` chế độ Governance/Compliance tùy yêu cầu pháp lý) + tùy chọn Cross-Region Replication (`CRR`). |

---

## 5. Nghiên cứu Chi phí & Vận hành (Task 6.6 – Cost & Operational Research)

> [!WARNING]
> **Nguyên tắc minh bạch chi phí (No Fabrication Policy):**  
> Tất cả các con số USD/VND dưới đây đều là **ƯỚC LƯỢNG (`ESTIMATE`)** dựa trên **GIẢ ĐỊNH (`ASSUMPTION`)** để lập kế hoạch Phase 0. Giá AWS thực tế thay đổi theo Region (`ap-southeast-1`), cấu hình instance, lưu lượng data transfer, tỷ giá và chính sách giá tại thời điểm triển khai. **Bắt buộc xác minh lại bằng AWS Pricing Calculator và báo giá nhà cung cấp thực tế trước khi phê duyệt ngân sách.**

### 5.1. Phân tách rõ: Sự thật đã xác nhận vs Ước lượng vs Giả định

| Phân loại | Nội dung cụ thể |
| :--- | :--- |
| **`VERIFIED` / `CONFIRMED FACT`** | • Apple `APNs` và Google `FCM` không thu phí trực tiếp trên từng push notification gửi đi (chỉ có phí duy trì tài khoản developer hàng năm/một lần theo chính sách của Apple/Google).<br>• Hệ thống sử dụng `SMS` và `Voice Call` làm kênh fallback luôn phát sinh chi phí biến đổi theo từng tin nhắn/phút gọi.<br>• Kết nối với `FACP` đã kiểm định đòi hỏi phần cứng cách ly và thi công bởi đơn vị PCCC đủ năng lực pháp lý.<br>• Môi trường HA (`Multi-AZ`) trên AWS tốn chi phí cao hơn đáng kể so với môi trường đơn lẻ (`Single-AZ`). |
| **`ASSUMPTION`** | • Region AWS mặc định: `ap-southeast-1` (Singapore).<br>• Quy mô **MVP / Pilot**: 1–3 tòa nhà, ~500–2.000 người dùng đăng ký, 1 Gateway/tòa nhà.<br>• Quy mô **Production Trung bình**: 10–20 tòa nhà, ~10.000–30.000 người dùng, 1–2 Gateway/tòa nhà.<br>• Quy mô **Enterprise**: 50–100 tòa nhà, ~100.000+ người dùng.<br>• SMS/Voice fallback chỉ gửi cho nhóm BQL & PCCC cơ sở (5–15 người/tòa nhà), **không** gửi SMS đại trà cho toàn bộ cư dân (trừ khi khách hàng chấp nhận chi phí bùng nổ và giới hạn throughput của nhà mạng).<br>• Tỷ lệ diễn tập/kiểm thử: 1–2 lần/quý/tòa nhà. |
| **`UNKNOWN`** | • Chủng loại `FACP` thực tế tại tòa nhà Pilot (khô/relay, RS-485, Modbus, BACnet, hay giao thức độc quyền cần mua license từ hãng).<br>• Chi phí thẩm duyệt/nghiệm thu PCCC bổ sung (nếu có) tại địa phương.<br>• Yêu cầu lưu trữ log bắt buộc (1 năm, 5 năm hay 10 năm) và yêu cầu lưu trữ dữ liệu trong lãnh thổ Việt Nam (data residency). |

### 5.2. Ước lượng độ phức tạp phát triển theo từng mảng (Development Complexity – `ESTIMATE`)

*Giả định (`ASSUMPTION`): Đội phát triển có kinh nghiệm triển khai hệ thống web/mobile/cloud tiêu chuẩn; phạm vi MVP theo Option 1 + Edge Gateway cơ bản.*

| Workstream | Mức độ phức tạp | Ước lượng nỗ lực MVP (`ESTIMATE`) | Yếu tố rủi ro làm tăng công sức |
| :--- | :---: | :---: | :--- |
| **1. Integration Gateway (Edge Software + Hardware PoC)** | **Cao** | 4–6 tuần (1–2 kỹ sư) | Khác biệt giao thức giữa các hãng `FACP`; xử lý nhiễu tín hiệu, mất điện, Dual-WAN failover, OTA update. |
| **2. Backend & Event Processing Pipeline** | **Trung bình – Cao** | 5–8 tuần (1–2 kỹ sư) | Logic deduplication, state machine, xử lý hàng đợi retry/DLQ, heartbeat monitoring, audit log bất biến. |
| **3. Mobile App (iOS & Android)** | **Cao** | 6–10 tuần (1–2 kỹ sư) | Xin quyền `iOS Critical Alerts Entitlement` từ Apple (phụ thuộc thời gian duyệt của Apple); xử lý vượt chế độ Do Not Disturb / tối ưu pin OEM Android (Xiaomi, Oppo, Samsung). |
| **4. Admin Portal (Web)** | **Trung bình** | 4–6 tuần (1 kỹ sư) | Giao diện mapping zone trực quan, real-time event monitor, phân quyền RBAC + MFA, báo cáo audit. |
| **5. AWS Infrastructure (IaC), CI/CD & Observability** | **Trung bình** | 3–4 tuần (1 kỹ sư) | Thiết lập Multi-AZ, mTLS/PKI cho Gateway, WAF, CloudWatch alarms, backup/restore testing. |
| **6. QA, Security Testing & Field Pilot** | **Cao** | 3–5 tuần (song song + cuối kỳ) | Diễn tập thực tế tại tòa nhà, test kịch bản rút dây mạng/rút điện, kiểm thử tải (load test) khi nổ báo cháy. |

### 5.3. Ước lượng chi phí hạ tầng Cloud AWS (`ESTIMATE` – USD/tháng)

*Lưu ý: Dải chi phí dưới đây là **ước lượng sơ bộ (`ESTIMATE`)** theo mặt bằng giá On-Demand tại `ap-southeast-1`, chưa bao gồm VAT, AWS Support Plan và có thể giảm ~20–35% nếu cam kết Savings Plans/Reserved Instances ở giai đoạn ổn định.*

| Thành phần Cloud | MVP / Pilot (1–3 tòa nhà, 1 env Prod + 1 Dev) | Production Scale (10–20 tòa nhà, Full Multi-AZ HA) | Enterprise Scale (50–100 tòa nhà, High Burst) |
| :--- | :---: | :---: | :---: |
| **Compute (ECS Fargate / hoặc Lambda + IoT Core)** | ~$60 – $150 | ~$200 – $450 | ~$600 – $1,500 |
| **Database (RDS PostgreSQL + Backups)** | ~$50 – $120 *(Single-AZ Pilot hoặc Multi-AZ nhỏ)* | ~$250 – $500 *(Multi-AZ Production)* | ~$700 – $1,800 *(Multi-AZ + Read Replica)* |
| **Cache (ElastiCache Redis/Valkey)** | ~$25 – $60 *(Optional ở Pilot rất nhỏ)* | ~$100 – $200 *(Multi-AZ)* | ~$250 – $600 |
| **Networking (ALB, NAT Gateway, Data Transfer, WAF)** | ~$70 – $140 *(NAT Gateway là chi phí nền đáng kể)* | ~$150 – $300 | ~$350 – $900 |
| **Queue, Storage, Auth, Secrets (SQS, S3, CloudFront, Cognito)** | ~$15 – $40 | ~$50 – $120 | ~$150 – $400 |
| **Observability (CloudWatch Logs/Metrics/Alarms)** | ~$20 – $60 | ~$80 – $200 | ~$250 – $700 |
| **Tổng ước lượng Cloud AWS / tháng (`ESTIMATE`)** | **~$240 – $570 / tháng** | **~$830 – $1,770 / tháng** | **~$2,300 – $5,900 / tháng** |

> [!TIP]
> **Ghi chú tối ưu chi phí AWS:** Nếu sử dụng **Option 2 (Serverless)** cho giai đoạn Pilot rất nhỏ, chi phí Compute có thể giảm xuống còn ~$20–$60/tháng, nhưng chi phí `RDS`/`Aurora`, `NAT Gateway` (nếu dùng VPC), `WAF` và `CloudWatch` vẫn chiếm tỷ trọng nền cố định. Ngược lại, dùng `VPC Endpoints` thay cho lưu lượng qua `NAT Gateway` và chọn `Fargate Spot` cho tác vụ không khẩn cấp (reporting) giúp giảm đáng kể chi phí dài hạn.

### 5.4. Chi phí dịch vụ thông báo đẩy & Kênh dự phòng (`ESTIMATE`)

| Kênh thông báo | Cấu trúc chi phí | Mức ước lượng (`ESTIMATE`) | Ghi chú & Rủi ro chi phí |
| :--- | :--- | :--- | :--- |
| **Apple APNs & Google FCM (Direct)** | Miễn phí trên mỗi message (`VERIFIED`); chỉ có phí tài khoản Apple Developer (~$99/năm) & Google Play ($25 một lần). | **~$0 / tháng** (phí truyền tải) | Đề xuất Backend gọi trực tiếp `APNs`/`FCM` (thay vì qua bên trung gian tính phí theo MAU) để tối ưu chi phí khi lượng cư dân lớn. |
| **Amazon SNS Mobile Push** | Tính phí theo triệu request (có free tier nhỏ ban đầu). | **~$1 – $20 / tháng** (ở quy mô < 100 tòa nhà) | Rẻ, nhưng cần cân nhắc kiểm soát chi tiết payload `APNs Critical Alerts` và quản lý token hết hạn so với gọi trực tiếp. |
| **SMS Fallback (VN Brandname / AWS End User Messaging / Twilio)** | Tính phí theo từng SMS gửi đi (SMS quốc tế đắt hơn SMS Brandname nội địa Việt Nam). | **~$20 – $150 / tháng** *(nếu chỉ gửi BQL/PCCC)*<br>**Có thể tăng vọt hàng nghìn USD** nếu gửi đại trà cho toàn bộ cư dân khi báo giả! | **Cost Spike Risk lớn nhất.** Cần thiết lập hạn mức (rate cap / budget alarm) và chỉ kích hoạt SMS cho vai trò trọng yếu (`BuildingAdmin`, `SecurityStaff`, `FireTeam`). |
| **Automated Voice Call Fallback** | Tính phí theo phút gọi + phí thuê đầu số SIP/Voice. | **~$30 – $200 / tháng** (tùy số lần báo động & số lượng BQL) | Chỉ dùng cho escalation cấp cao (khi BQL không `ACK` sau 30–60 giây). |

### 5.5. Chi phí Phần cứng Gateway & Thi công tại tòa nhà (`ESTIMATE` – Một lần & Định kỳ)

| Hạng mục | Loại chi phí | Ước lượng mỗi tòa nhà (`ESTIMATE`) | Ghi chú & Giả định (`ASSUMPTION`) |
| :--- | :--- | :---: | :--- |
| **Industrial Edge Gateway** (DIN-rail, hỗ trợ Digital Input/Dry Contact hoặc RS-485/Modbus, vỏ kim loại, watchdog) | CapEx (1 lần) | **$250 – $800 / tòa nhà** | Phụ thuộc chuẩn công nghiệp (ví dụ công nghiệp nhẹ vs chuẩn chịu nhiệt/chống nhiễu cao) và số lượng cổng I/O. |
| **Modem 4G/5G tích hợp + Ăng-ten kéo dài** (nếu phòng tủ PCCC ở tầng hầm sóng yếu) | CapEx (1 lần) | **$80 – $250 / tòa nhà** | Bắt buộc khảo sát sóng di động tại phòng trực PCCC trước khi mua. |
| **Bộ lưu điện UPS / Pin dự phòng riêng cho Gateway** | CapEx (1 lần) | **$60 – $200 / tòa nhà** | Đảm bảo hoạt động tối thiểu 4–8 giờ khi cắt điện toàn tòa nhà. |
| **Module cách ly quang/relay trung gian & Thi công đấu nối bởi nhà thầu PCCC có chứng chỉ** | CapEx (1 lần) | **$300 – $1,500+ / tòa nhà** | **Biến động lớn nhất (`UNKNOWN`)** tùy hãng `FACP` (hãng phổ thông có sẵn dry contact vs hãng đòi hỏi card giao tiếp/license chính hãng). |
| **Gói cước SIM 4G/5G dự phòng (Dual-WAN)** | OpEx (hàng tháng) | **$5 – $15 / tòa nhà / tháng** | Lưu lượng dữ liệu rất nhỏ (heartbeat + event), nhưng cần gói M2M/IoT ổn định không bị khóa SIM. |

### 5.6. Chi phí Vận hành, Giám sát 24/7 & Các yếu tố đẩy chi phí khi mở rộng (Scaling Cost Drivers)

1. **Vận hành & Bảo trì định kỳ (Ongoing Maintenance):**
   - **Giám sát 24/7 & Trực On-Call:** Hệ thống cảnh báo khẩn cấp không thể để lỗi kéo dài qua cuối tuần. Cần trực on-call xử lý cảnh báo `Gateway Offline`, `APNs/FCM Error Spike`, hoặc sự cố Cloud (`ESTIMATE`: chi phí nhân sự vận hành thường lớn hơn chi phí hạ tầng AWS ở giai đoạn < 20 tòa nhà).
   - **Cập nhật OS Mobile & Chứng chỉ:** Apple/Google thay đổi chính sách thông báo/năng lượng hàng năm; chứng chỉ `mTLS` của Gateway và `APNs` key cần cơ chế xoay vòng (`rotation`) có kế hoạch để tránh "chết hàng loạt" do hết hạn.
   - **Bảo trì thực địa & Diễn tập:** Kiểm tra pin UPS định kỳ 6–12 tháng/lần; hỗ trợ kỹ thuật khi tòa nhà bảo trì hoặc nâng cấp tủ `FACP`.
2. **Các yếu tố chính làm tăng chi phí khi mở rộng (Scaling Cost Drivers):**
   - **Số lượng tòa nhà (Linear driver):** Tăng tuyến tính chi phí phần cứng Gateway, SIM 4G/5G, công khảo sát/đấu nối và chi phí hỗ trợ hiện trường.
   - **Tần suất báo cháy giả / diễn tập (Burst driver):** Nếu tòa nhà có tỷ lệ báo giả cao mà bật SMS/Voice fallback không kiểm soát, chi phí viễn thông sẽ tăng đột biến.
   - **Chính sách lưu trữ Audit Log & Tuân thủ:** Lưu trữ log chi tiết dài hạn (5–10 năm) và yêu cầu Multi-Region DR sẽ làm tăng chi phí lưu trữ và nhân bản dữ liệu.

---

## 6. Ma trận so sánh tổng hợp & Kiến trúc đề xuất theo giai đoạn (`PROPOSED`)

### 6.1. Ma trận so sánh 3 phương án kiến trúc

| Tiêu chí đánh giá | Option 1: Modular Monolith (ECS + RDS + SQS) | Option 2: Serverless Event-Driven (IoT Core + Lambda) | Option 3: Hybrid Edge-Local + Cloud |
| :--- | :---: | :---: | :---: |
| **Độ trễ đường khẩn cấp (Cloud Latency)** | **Tốt & ổn định** (không cold-start) | **Trung bình – Tốt** (rủi ro cold-start nếu không dùng Provisioned Concurrency) | **Tốt nhất cho on-site** (LAN local < 500ms); Cloud tương đương Option 1/2 |
| **Chống chịu mất Internet tòa nhà** | Kém (chỉ dựa vào mạng tòa nhà) | Kém (chỉ dựa vào mạng tòa nhà) | **Rất tốt** (Dual-WAN + Store-and-Forward + Local LAN Fallback) |
| **Độ phức tạp phát triển (MVP)** | **Thấp – Trung bình** (nhanh ra Pilot) | Trung bình – Cao (phân tán, khó debug) | Cao hơn Option 1 (thêm phần mềm Edge + OTA) |
| **Độ phức tạp vận hành dài hạn** | Trung bình | Thấp về hạ tầng Cloud, cao về observability phân tán | Cao hơn về quản lý đội thiết bị Edge thực địa |
| **Chi phí hạ tầng Cloud (MVP)** | Trung bình (`~$240–$570/tháng` – `ESTIMATE`) | Thấp hơn khi idle (`~$150–$400/tháng` – `ESTIMATE`) | Cloud như Option 1/2 + CapEx/OpEx phần cứng Edge |
| **Khả năng mở rộng (50–100+ tòa nhà)** | Tốt (tách Worker & Read Replica) | **Rất tốt** (tự động scale theo sự kiện) | **Rất tốt** (kết hợp năng lực Cloud + phân tải Edge) |
| **Mức độ phù hợp an toàn PCCC** | Trung bình (thiếu lớp dự phòng tại chỗ) | Trung bình (thiếu lớp dự phòng tại chỗ) | **Cao nhất** (có cách ly vật lý + dự phòng mất mạng) |

### 6.2. Kiến trúc khuyến nghị theo lộ trình 3 giai đoạn (`PROPOSED`)

Thay vì chọn cực đoan một phương án duy nhất ngay từ ngày đầu, khuyến nghị áp dụng **Kiến trúc Tiến hóa kết hợp (Phased Hybrid Architecture – `PROPOSED`)**:

1. **Giai đoạn 1 – MVP / Pilot (1–3 tòa nhà):**
   - **Cloud:** Áp dụng **Option 1** (`ALB` + `ECS Fargate` Modular Monolith + `RDS PostgreSQL` + `SQS` + `S3/CloudFront` cho Admin Portal). Đảm bảo tốc độ phát triển nhanh, độ trễ ổn định không cold-start, dễ kiểm soát chất lượng và audit.
   - **Edge (Tối giản của Option 3):** Dùng `Industrial Edge Gateway` có **cách ly một chiều**, **UPS**, **local store-and-forward** và **Dual-WAN (Ethernet + 4G/5G SIM)** ngay từ Pilot để tránh thất bại thực địa khi mạng tòa nhà chập chờn. Chưa cần xây Local LAN Dashboard phức tạp ở Pilot nếu chưa có yêu cầu.
   - **Thông báo:** Gọi trực tiếp `APNs` / `FCM` + `SMS Fallback` giới hạn cho 3–5 người thuộc BQL.

2. **Giai đoạn 2 – Production Commercial (5–20 tòa nhà):**
   - **Cloud:** Nâng cấp đầy đủ **Multi-AZ HA** cho `ECS Fargate`, `RDS PostgreSQL Multi-AZ`, `ElastiCache Multi-AZ`, bổ sung `AWS WAF`, `S3 Object Lock` cho Audit Logs, và quy trình `Heartbeat Monitoring` 24/7.
   - **Edge (Đầy đủ Option 3):** Bổ sung **Local LAN Fallback** cho phòng trực bảo vệ/BQL, cơ chế **Signed OTA Update**, và chuẩn hóa quy trình cấp phát chứng chỉ `mTLS` tự động.
   - **Thông báo:** Bổ sung `Voice Call Escalation` cho nhóm PCCC cơ sở nếu không có `ACK` trong ngưỡng thời gian quy định.

3. **Giai đoạn 3 – Enterprise Scale (50–100+ tòa nhà):**
   - Tách riêng `Notification Fan-out Workers` và cân nhắc đưa **`AWS IoT Core`** (từ Option 2) làm lớp quản lý kết nối MQTT/Device Shadow cho hàng trăm Gateway để giảm tải quản lý kết nối trên ALB/ECS.
   - Bổ sung `RDS Read Replicas` cho Admin Portal/Reporting và xem xét **Multi-Region DR (Pilot Light / Warm Standby)** nếu hợp đồng SLA khách hàng doanh nghiệp yêu cầu.

---

## 7. Rủi ro trọng yếu & Câu hỏi mở (Key Risks & Open Questions)

### 7.1. Rủi ro trọng yếu về Kiến trúc, Chi phí & Vận hành

| Mã rủi ro | Mô tả rủi ro | Mức độ | Biện pháp giảm thiểu đề xuất (`PROPOSED`) |
| :--- | :--- | :---: | :--- |
| **ARCH-R01** | **Mất đồng thời điện lưới và Internet tòa nhà khi xảy ra cháy** khiến Gateway không gửi được sự kiện lên Cloud. | **Rất cao** | Bắt buộc trang bị UPS riêng + Dual-WAN (LAN + 4G/5G SIM) + Local LAN Fallback tại phòng bảo vệ; nhắc rõ cảnh báo ứng dụng chỉ là kênh bổ trợ. |
| **ARCH-R02** | **Bão thông báo (`Alert Storm`) hoặc báo cháy giả liên tục** gây nghẽn hàng đợi và làm bùng nổ chi phí SMS/Voice. | **Cao** | Thiết kế `Deduplication` theo cửa sổ thời gian tại Gateway & Backend; áp dụng hạn mức (rate cap) & budget alarm cho SMS/Voice; chỉ gửi SMS/Voice cho vai trò BQL/PCCC. |
| **ARCH-R03** | **Gateway chết âm thầm (`Silent Failure`)** không ai biết cho đến khi có cháy thật. | **Rất cao** | Cơ chế `Heartbeat` định kỳ 30 giây + tự động cảnh báo vận hành/BQL sau 90–120 giây mất nhịp; kiểm tra định kỳ qua chế độ `Drill/Test`. |
| **ARCH-R04** | **Chi phí và độ phức tạp tích hợp `FACP` biến động mạnh** do mỗi tòa nhà dùng hãng tủ báo cháy khác nhau (Notifier, Hochiki, Siemens, Simplex, Horing...). | **Cao** | Chuẩn hóa giao tiếp mức tối thiểu qua **Dry Contact / Relay cách ly** cho trạng thái tổng (Fire/Fault) ở MVP trước khi hỗ trợ giao thức chi tiết theo từng Zone (RS-485/BACnet/Modbus). |
| **ARCH-R05** | **Quá tải Database ("Thundering Herd")** khi hàng nghìn cư dân mở app cùng lúc lúc cháy xảy ra. | **Trung bình – Cao** | Phục vụ dữ liệu sự cố đang hoạt động và sơ đồ thoát hiểm qua `Redis/ElastiCache` + `CloudFront CDN`, giảm tải tối đa cho `RDS`. |
| **ARCH-R06** | **Yêu cầu pháp lý về lưu trữ dữ liệu tại Việt Nam (Data Residency)** có thể cản trở việc dùng Region AWS Singapore (`ap-southeast-1`). | **Trung bình** | Xác minh sớm với bộ phận pháp chế; kiến trúc Option 1 (Container + PostgreSQL) giữ tính di động cao, có thể chuyển sang hạ tầng Cloud đặt tại Việt Nam nếu bắt buộc. |

### 7.2. Câu hỏi mở cần xác nhận trước Phase 1 (Open Questions)

1. **Chủng loại `FACP` tại tòa nhà Pilot (`UNKNOWN`):** Tòa nhà mục tiêu đang dùng tủ báo cháy hãng nào, đã có sẵn cổng `Dry Contact` / `RS-485` / `BACnet` hay cần mua thêm card giao tiếp từ hãng? Yêu cầu thông báo ở mức **toàn tòa nhà** hay **chi tiết từng tầng/zone**?
2. **Phạm vi kênh Fallback (`ASSUMPTION` cần chốt):** Khách hàng có chấp nhận chi phí `SMS`/`Voice` fallback không, và chỉ giới hạn cho đội BQL/PCCC cơ sở hay mở rộng cho nhóm cư dân đặc biệt (người lớn tuổi, người khiếm thính)?
3. **Yêu cầu Data Residency & Compliance (`UNKNOWN`):** Dữ liệu cư dân và nhật ký báo cháy có bắt buộc lưu trữ trên máy chủ đặt trong lãnh thổ Việt Nam (theo Luật An ninh mạng / Nghị định 53/2022/NĐ-CP) hay được phép lưu trên AWS `ap-southeast-1` (Singapore)?
4. **Ngân sách dự kiến cho Pilot & Mô hình thương mại (`UNKNOWN`):** Ngân sách CapEx phần cứng cho mỗi tòa nhà và mức phí duy trì hàng tháng (OpEx) mà BQL/chủ đầu tư sẵn sàng chi trả là bao nhiêu để chọn mức cấu hình HA phù hợp?
5. **Yêu cầu Local Fallback tại phòng bảo vệ (`UNKNOWN`):** Tòa nhà có yêu cầu màn hình cảnh báo cục bộ chạy trên mạng LAN khi mất Internet ngay trong Phase 1 hay có thể dời sang Phase 2?
6. **Quyền `iOS Critical Alerts` (`ASSUMPTION`):** Chủ sở hữu tài khoản Apple Developer là pháp nhân nào để tiến hành nộp hồ sơ xin cấp quyền `Critical Alerts Entitlement` (cần phối hợp kiểm tra với kết quả nghiên cứu Mobile `MOBILE_NOTIFICATION_FEASIBILITY.md`)?
