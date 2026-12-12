# SYSTEM ARCHITECTURE DESIGN – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-DES-002`  
**Giai đoạn:** Phase 1 – Detailed Design (AWS Singapore `ap-southeast-1` – Trial/MVP & Lộ trình Production)  
**Ngày tạo:** 2026-12-11  
**Trạng thái:** `PROPOSED` (Chờ phê duyệt Gate 1)

---

## 1. Tổng quan Kiến trúc Hệ thống

Hệ thống tuân theo kiến trúc **Modular Monolith + Managed Event Queue trên AWS (`ap-southeast-1`) kết hợp Independent Read-Only Edge Gateway** (`TDR-001`, `TDR-002`, `TDR-003`).

```mermaid
flowchart LR
    subgraph Building["Tòa nhà (OT / Phòng trực PCCC)"]
        FACP["Tủ FACP kiểm định"] -->|"Dry Contact 1 chiều\n(Cách ly quang)"| GW["Edge Gateway / Simulator\n(UPS + Dual-WAN 4G)"]
    end

    subgraph AWS["AWS Cloud (ap-southeast-1)"]
        ALB["ALB + WAF\n(TLS 1.3 / mTLS)"]
        API["Core Backend Service\n(ECS Fargate - Modular Monolith)"]
        DB[("RDS PostgreSQL 16\n(Event + Outbox + Master)")]
        OUTBOX["Outbox Relay Worker"]
        SQS_IOS["SQS APNs Queue\n(+ DLQ)"]
        SQS_AND["SQS FCM Queue\n(+ DLQ)"]
        W_IOS["APNs Worker"]
        W_AND["FCM Worker"]
        W_FALLBACK["Fallback Hook Worker\n(SMS/Voice - Deferred)"]
        ADMIN_CDN["S3 + CloudFront\n(Web Admin Portal)"]
        OBS["CloudWatch / Metrics /\nAlarms / Audit Archive S3"]
    end

    subgraph External["Push Providers & Clients"]
        APNS["Apple APNs"]
        FCM["Google FCM"]
        MOB["Mobile App\n(iOS / Android)"]
        ADMIN["Admin / Operator\nBrowser"]
    end

    GW -->|"Outbound-Only\nHTTPS mTLS"| ALB
    ALB --> API
    API --> DB
    DB --> OUTBOX
    OUTBOX --> SQS_IOS
    OUTBOX --> SQS_AND
    SQS_IOS --> W_IOS --> APNS --> MOB
    SQS_AND --> W_AND --> FCM --> MOB
    OUTBOX -.->|"Extension Hook"| W_FALLBACK
    MOB <-->|"REST + Receipt + ACK"| ALB
    ADMIN <--> ADMIN_CDN
    ADMIN <-->|"REST + MFA"| ALB
    API --> OBS
    W_IOS --> OBS
    W_AND --> OBS
```

---

## 2. Đề xuất Technology Stack cho Giai đoạn Trial/MVP (`PROPOSED` – `TDR-010`)

| Thành phần | Công nghệ đề xuất | Lý do lựa chọn cho Trial/MVP |
|---|---|---|
| **Backend & Workers** | **Node.js 20 LTS + TypeScript (NestJS hoặc Fastify Modular)** | Cùng hệ sinh thái TypeScript với Admin Portal & Gateway Simulator; hỗ trợ mạnh JSON Schema/OpenAPI, HTTP/2 (APNs), AWS SDK v3, tốc độ phát triển nhanh và dễ bảo trì. |
| **Edge Gateway Agent & Simulator** | **TypeScript / Node.js (hoặc Go cho thiết bị nhúng thực tế)** | Giai đoạn Trial dùng cùng codebase TypeScript cho Dry Contact Simulator để chạy kịch bản kiểm thử `FM-01..FM-07` nhanh; sẵn sàng biên dịch/chạy trên Linux Industrial Gateway (ARM64/x86). |
| **Mobile App** | **Flutter + Native Push Layer (Swift `NotificationServiceExtension` + Kotlin `FirebaseMessagingService`)** | Một codebase UI cho iOS/Android tiết kiệm công sức MVP nhưng vẫn đảm bảo 100% độ ổn định xử lý thông báo nền/terminated bằng mã Native Swift/Kotlin. |
| **Web Admin Portal** | **React 18 + TypeScript (Vite) + Tailwind/Ant Design** | Triển khai tĩnh trên S3 + CloudFront (chi phí cực thấp), quản lý trực quan Building, Gateway Heartbeat, Event Monitor & 4-stage Delivery Report. |
| **Database** | **PostgreSQL 16 (AWS RDS)** | ACID mạnh, Transactional Outbox native, `ON CONFLICT` idempotency, Range Partitioning theo tháng, nâng cấp Multi-AZ + RDS Proxy dễ dàng khi lên Production. |
| **Message Queue** | **Amazon SQS (Standard + DLQ, tách riêng APNs & FCM)** | Managed service, chi phí cực thấp ở Trial, tạo Bulkhead cô lập lỗi giữa Apple và Google. |
| **Auth (Admin & Mobile)** | **JWT + Refresh Token (hoặc AWS Cognito) + TOTP MFA bắt buộc cho Admin/Operator** | Đáp ứng `SEC` chuẩn RBAC + ABAC, không phụ thuộc cấu hình phức tạp ở Trial. |

---

## 3. Nguyên tắc Kiến trúc Cốt lõi

1. **Tách biệt Luồng Khẩn cấp (Hot Path) và Luồng Quản trị (Control Plane):** Ingestion & Notification Workers chạy độc lập về tài nguyên (hoặc auto-scale riêng) với Admin Portal Reporting để truy vấn báo cáo không làm chậm cảnh báo cháy.
2. **Bulkhead (Cô lập lỗi) giữa APNs và FCM:** Hai SQS Queue và Worker riêng biệt (`sqs-apns`, `sqs-fcm`) đảm bảo sự cố rate-limit hoặc 5xx từ FCM không làm trễ thông báo tới thiết bị iOS và ngược lại.
3. **Transactional Outbox Pattern:** Backend chỉ trả `202 Accepted` cho Gateway sau khi ghi thành công `raw_integration_events` + `normalized_alarm_events` + `outbox_events` trong cùng 1 transaction PostgreSQL, loại bỏ hoàn toàn rủi ro mất sự kiện dual-write.
4. **Sẵn sàng Mở rộng Floor/Zone (Phase 2) & SMS/Voice (Post-Trial):** Schema DB, Event Payload và Notification Orchestrator đều hỗ trợ `floor_id`/`zone_id` (nullable ở MVP Dry Contact) và `NotificationChannelAdapter` interface cho SMS/Voice.
5. **Tối ưu chi phí Trial vs Production Multi-AZ:** Kiến trúc Terraform/CDK hỗ trợ biến môi trường `env=trial` (Single-AZ tối giản chi phí) và `env=prod` (Multi-AZ + RDS Proxy + S3 Object Lock WORM + Read Replica) trên cùng 1 thiết kế.
