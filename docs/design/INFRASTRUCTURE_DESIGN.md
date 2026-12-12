# Thiết Kế Hạ Tầng AWS (AWS Infrastructure Design)

**Mã tài liệu:** `FAM-DES-AWS-001`  
**Dự án:** Fire Alert Mobile System (`FAM`)  
**Giai đoạn:** Phase 1 – Detailed Design  
**Trạng thái:** `PROPOSED` (Tuân thủ Baseline đã duyệt tại Gate 0: `TDR-001`..`TDR-009`)  
**Người thực hiện:** UADF AWS Engineer (`UADF-AWS-001`)  

> [!CAUTION]
> **Ranh giới An toàn Bắt buộc (Mandatory Safety Boundary):**  
> Hạ tầng AWS của `FAM` chỉ phục vụ **kênh thông báo bổ trợ (supplementary notification channel)**. Không có bất kỳ kết nối inbound nào từ AWS Cloud đi ngược xuống tủ báo cháy (`FACP`) hoặc mạng OT tòa nhà. Mọi giao tiếp từ `Integration Gateway` lên AWS đều là **Outbound-Only TLS 1.3 + mTLS**.

---

## 1. Kiến trúc Mạng & AWS VPC (Network & VPC Architecture)

### 1.1. Tổng quan Baseline đã khóa
- **Cloud Region:** AWS Singapore (`ap-southeast-1`) – `APPROVED_FOR_TRIAL` (`TDR-002`).
- **Kiến trúc ứng dụng:** Modular Monolith trên `Amazon ECS on Fargate`, `ALB + AWS WAF`, `Amazon RDS for PostgreSQL 16`, `Amazon SQS` (cô lập hàng đợi APNs & FCM kèm DLQ – Bulkhead per `TDR-007`), `S3 + CloudFront` (Admin Portal), `AWS Secrets Manager`, `AWS KMS`, và `Amazon CloudWatch`.
- **Hai profile IaC tách biệt:**
  - `trial`: Cấu hình gọn Single-AZ tối ưu chi phí cho phát triển và kiểm thử nội bộ.
  - `prod`: Cấu hình Multi-AZ High Availability (`ap-southeast-1a`, `ap-southeast-1b`) + `RDS Proxy` + `S3 Object Lock (WORM)` cho Pilot vận hành thực tế và thương mại.

### 1.2. Sơ đồ Kiến trúc Mạng & AWS Services (Production Multi-AZ Profile)

```mermaid
flowchart TB
    subgraph External["External Clients & Building Edge"]
        GW["Building Integration Gateway (Outbound-Only TLS 1.3 + mTLS)"]
        MOB["Mobile App (iOS / Android)"]
        ADM["Admin Operator Browser (MFA Required)"]
    end

    subgraph EdgeAWS["AWS Global & Edge Security"]
        CF["Amazon CloudFront + OAC"]
        WAF_CF["AWS WAF (Admin Portal)"]
        S3_WEB["Amazon S3 (Admin Portal SPA)"]
        WAF_ALB["AWS WAF (API & Ingestion)"]
    end

    subgraph VPC["AWS VPC - ap-southeast-1 (10.0.0.0/16 - prod)"]
        subgraph PubSub["Public Subnets (AZ-a & AZ-b)"]
            ALB["Application Load Balancer (HTTPS 443 + mTLS TrustStore)"]
            NAT["NAT Gateway (1x trial / 2x HA prod)"]
        end

        subgraph AppSub["Private App Subnets (AZ-a & AZ-b)"]
            ECS_API["ECS Fargate: fam-api-service (Ingestion, Auth, Admin/Mobile API)"]
            ECS_WRK["ECS Fargate: fam-worker-service (Outbox Relay, Push Workers, Heartbeat)"]
            VPCE["VPC Endpoints (Gateway: S3 | Interface: ECR, SQS, Secrets, Logs, KMS)"]
        end

        subgraph DBSub["Private DB Subnets (AZ-a & AZ-b - Isolated)"]
            RDSP["Amazon RDS Proxy (prod only)"]
            RDS_P["RDS PostgreSQL 16 Primary (AZ-a)"]
            RDS_S["RDS PostgreSQL 16 Standby (AZ-b - prod Multi-AZ)"]
        end
    end

    subgraph Managed["AWS Managed Services (ap-southeast-1)"]
        SQS_APNS["SQS: fam-push-apns + DLQ"]
        SQS_FCM["SQS: fam-push-fcm + DLQ"]
        SQS_FB["SQS: fam-fallback-sms + DLQ (Phase 2 hook)"]
        S3_AUDIT["S3 Audit Archive (Object Lock WORM - prod)"]
        SEC["AWS Secrets Manager + KMS CMK"]
        CW["CloudWatch Logs, Metrics, Alarms & SNS Ops"]
    end

    subgraph Providers["External Push Providers"]
        APNS["Apple APNs (HTTP/2)"]
        FCM["Google FCM (HTTP v1)"]
    end

    ADM -->|"HTTPS"| WAF_CF --> CF --> S3_WEB
    ADM -->|"API HTTPS"| WAF_ALB
    MOB -->|"API HTTPS"| WAF_ALB
    GW -->|"mTLS X.509"| WAF_ALB
    WAF_ALB --> ALB --> ECS_API

    ECS_API --> RDSP --> RDS_P
    RDS_P -.->|"Sync Replication (prod)"| RDS_S
    ECS_WRK --> RDSP

    ECS_WRK -->|"Outbox Publish"| SQS_APNS
    ECS_WRK -->|"Outbox Publish"| SQS_FCM
    ECS_WRK -.->|"Optional Fallback"| SQS_FB

    SQS_APNS --> ECS_WRK
    SQS_FCM --> ECS_WRK
    ECS_WRK -->|"Outbound via NAT"| APNS
    ECS_WRK -->|"Outbound via NAT"| FCM

    ECS_API -.-> VPCE
    ECS_WRK -.-> VPCE
    VPCE -.-> SEC
    VPCE -.-> CW
    VPCE -.-> S3_AUDIT
```

### 1.3. Quy hoạch Subnet & Route Tables (`PROPOSED`)

| Tier | CIDR (`prod`: `10.0.0.0/16`) | CIDR (`trial`: `10.10.0.0/16`) | Availability Zones | Route Table & Truy cập |
| :--- | :--- | :--- | :--- | :--- |
| **Public Subnets** | `10.0.1.0/24` (AZ-a)<br>`10.0.2.0/24` (AZ-b) | `10.10.1.0/24` (AZ-a)<br>`10.10.2.0/24` (AZ-b - ALB requirement) | 2 AZs (ALB yêu cầu tối thiểu 2 AZ) | `0.0.0.0/0 -> Internet Gateway (IGW)`. Chỉ chứa `ALB` và `NAT Gateway`. Không có compute/DB. |
| **Private App Subnets** | `10.0.11.0/24` (AZ-a)<br>`10.0.12.0/24` (AZ-b) | `10.10.11.0/24` (AZ-a) | `prod`: 2 AZs<br>`trial`: 1 AZ | `0.0.0.0/0 -> NAT Gateway` (cho kết nối outbound tới `APNs`/`FCM`); lưu lượng AWS nội bộ đi qua `VPC Endpoints`. |
| **Private DB Subnets** | `10.0.21.0/24` (AZ-a)<br>`10.0.22.0/24` (AZ-b) | `10.10.21.0/24` (AZ-a)<br>`10.10.22.0/24` (AZ-b - DB Subnet Group) | 2 AZs (RDS Subnet Group yêu cầu ≥ 2 AZ) | **Không có route ra Internet (`No NAT/IGW`)**. Chỉ chấp nhận kết nối nội bộ VPC từ App/RDS Proxy. |

### 1.4. Security Groups (Nguyên tắc Least Privilege)

| Security Group | Inbound Rules | Outbound Rules | Ghi chú bảo mật |
| :--- | :--- | :--- | :--- |
| **`sg-alb-public`** | TCP `443` từ `0.0.0.0/0` (đi qua `AWS WAF`) | TCP `8080` tới `sg-ecs-app` | Chặn hoàn toàn HTTP `80` (hoặc chỉ redirect `80 -> 443` cho Web/API, không cho phép ingestion qua HTTP). |
| **`sg-ecs-app`** | TCP `8080` từ `sg-alb-public` | TCP `5432` tới `sg-rds-proxy` (hoặc `sg-rds` ở `trial`); TCP `443` tới `sg-vpce` và `0.0.0.0/0` (APNs/FCM) | Không mở SSH/RDP; debug container chỉ qua `ECS Exec` có kiểm toán IAM (chỉ bật ở `trial`, tắt ở `prod`). |
| **`sg-rds-proxy`** (`prod`) | TCP `5432` từ `sg-ecs-app` | TCP `5432` tới `sg-rds` | Bắt buộc `TLS` (`RequireTLS = true`). |
| **`sg-rds`** | TCP `5432` từ `sg-rds-proxy` (`prod`) hoặc `sg-ecs-app` (`trial`) | Không cần outbound | `PubliclyAccessible = false`; `rds.force_ssl = 1`. |
| **`sg-vpce`** | TCP `443` từ `sg-ecs-app` | Mặc định nội bộ | Phục vụ `ECR`, `SQS`, `Secrets Manager`, `CloudWatch Logs`, `KMS`. |

### 1.5. Thiết kế ALB, AWS WAF & mTLS cho Gateway
- **Phân tách Hostname / Listener Rules trên ALB:**
  - `ingest.fam.<domain>`: Bật **ALB Mutual TLS (`mTLS`)** chế độ `verify` với `ALB Trust Store` (chứa Root/Intermediate CA nội bộ cấp cho từng `Integration Gateway` – `TDR-008`). ALB chuyển tiếp header thông tin chứng chỉ (`X-Amzn-Mtls-Clientcert-Leaf`, Subject/Serial) để Backend xác thực ánh xạ cứng `cert_fingerprint ↔ gateway_id ↔ building_id` và kiểm tra trạng thái **Instant Kill-Switch (< 5s)**.
  - `api.fam.<domain>`: HTTPS TLS 1.3 tiêu chuẩn cho Mobile App và Admin Portal.
- **AWS WAF Rules (tách biệt mức rate limit):**
  - Áp dụng `AWSManagedRulesCommonRuleSet`, `AWSManagedRulesKnownBadInputsRuleSet`, `AWSManagedRulesSQLiRuleSet`.
  - **Ngoại lệ an toàn cho đường báo cháy:** Không áp rate-limit quá gắt trên `ingest.fam.<domain>` làm chặn sự kiện `FIRE_ALARM` hợp lệ; tách riêng rate-limit rule cho endpoint `/api/v1/gateway/events` (ưu tiên cao, chỉ chặn flood bất thường sau khi đã xác thực mTLS) và `/api/v1/mobile/*` (chống DDoS/brute-force).

---

## 2. Bảng Quy Hoạch Tài Nguyên & Chi Phí (`trial` vs `prod`)

### 2.1. So sánh Sizing giữa 2 Profile IaC (`trial` vs `prod`)

| Thành phần AWS | Profile `trial` (Dev / Testing – Single-AZ) | Profile `prod` (Pilot / Commercial – Multi-AZ HA) | Ghi chú kỹ thuật |
| :--- | :--- | :--- | :--- |
| **ECS Cluster & `fam-api-service`** | `1 task` (0.5 vCPU, 1 GB RAM), Fargate On-Demand | `Min 2 – Max 6 tasks` trải đều 2 AZ (0.5–1 vCPU, 1–2 GB RAM), Auto-scaling theo CPU > 65% hoặc ALB RequestCount | Luôn chạy warm (không cold-start). |
| **ECS `fam-worker-service`** | `1 task` (0.5 vCPU, 1 GB RAM) gộp Outbox Relay + APNs/FCM Worker + Heartbeat Monitor | `Min 2 – Max 8 tasks` trải đều 2 AZ (0.5–1 vCPU, 1–2 GB RAM), Auto-scaling theo `SQS ApproximateNumberOfMessagesVisible` | Cô lập concurrency nội bộ cho APNs và FCM. |
| **RDS PostgreSQL 16** | `db.t4g.micro` hoặc `db.t4g.small`, **Single-AZ**, 20 GB `gp3`, mã hóa KMS | `db.t4g.medium` (hoặc `db.m6g.large` khi >10 tòa nhà), **Multi-AZ**, 50–100 GB `gp3` (auto-scaling storage), mã hóa KMS | Bật `Performance Insights` (7 ngày free tier) và `rds.force_ssl = 1`. |
| **Amazon RDS Proxy** | **Tắt** (giảm chi phí cố định) | **Bật** (Multi-AZ connection pooling, tăng tốc failover kết nối DB) | Giảm tải connection khi burst worker/mobile. |
| **Amazon SQS (Bulkhead)** | `fam-trial-push-apns` + DLQ<br>`fam-trial-push-fcm` + DLQ<br>(Standard Queue, KMS SSE) | `fam-prod-push-apns` + DLQ<br>`fam-prod-push-fcm` + DLQ<br>`fam-prod-fallback-sms` + DLQ (ready hook) | `VisibilityTimeout = 30s`, `maxReceiveCount = 3`, `MessageRetentionPeriod = 4 days` (DLQ: `14 days`). Push TTL `300s` kiểm tra tại Worker trước khi gọi APNs/FCM. |
| **Networking (NAT & VPC Endpoints)** | `1x NAT Gateway` (AZ-a), chỉ dùng `S3 Gateway Endpoint` (miễn phí) | `2x NAT Gateway` (AZ-a & AZ-b), bật `S3 Gateway Endpoint` + `Interface Endpoints` (SQS, Secrets, Logs, ECR, KMS) | Giảm chi phí Data Processing qua NAT và tăng bảo mật traffic nội bộ ở `prod`. |
| **Admin Portal (`S3` + `CloudFront`)** | S3 private bucket + CloudFront + OAC | S3 private bucket + CloudFront + OAC + AWS WAF | TLS 1.2/1.3 tối thiểu, CSP & HSTS headers qua CloudFront Response Headers Policy. |
| **Audit Archive (`S3`)** | S3 Versioning bật, **không** bật Object Lock (cho phép dọn dẹp môi trường test) | S3 Versioning + **`S3 Object Lock` (WORM – Governance/Compliance mode)**, Lifecycle chuyển Glacier Instant Retrieval sau 90 ngày | Đảm bảo nhật ký bất biến theo `TDR-008`. |
| **Secrets Manager & KMS** | 1 KMS CMK + Secrets cho DB, APNs p8, FCM SA, Gateway CA | 1 KMS CMK (auto-rotation 365 ngày) + Secrets tách biệt theo dịch vụ + Audit CloudTrail | Không bao giờ lưu secret trong ENV plaintext hoặc Git. |

### 2.2. Ước lượng Chi phí AWS Hàng tháng (`ESTIMATE` – USD/tháng, `ap-southeast-1`)

> [!WARNING]
> Mọi con số dưới đây là **ƯỚC LƯỢNG (`ESTIMATE`)** dựa trên giả định (`ASSUMPTION`) giá On-Demand tại `ap-southeast-1`, quy mô Pilot 1–3 tòa nhà (500–2.000 thiết bị) cho `prod` và tải thử nghiệm cho `trial`. **Bắt buộc xác minh lại bằng AWS Pricing Calculator trước khi phê duyệt ngân sách provision.**

| Nhóm dịch vụ | `trial` (`ESTIMATE` / tháng) | `prod` Pilot 1–3 tòa nhà (`ESTIMATE` / tháng) | Ghi chú |
| :--- | :---: | :---: | :--- |
| **ECS Fargate (API + Worker)** | ~$30 – $55 | ~$110 – $220 | `trial` có thể tắt tự động ban đêm (scheduled scale-to-0) để giảm thêm ~50%. |
| **RDS PostgreSQL 16 (+ RDS Proxy ở `prod`)** | ~$20 – $40 | ~$150 – $280 | `prod` gồm Multi-AZ DB + RDS Proxy (~$20–$40/vCPU). |
| **ALB + AWS WAF + NAT Gateway + VPC Endpoints** | ~$60 – $95 | ~$160 – $260 | NAT Gateway (2x ở `prod`) & Interface Endpoints là chi phí nền chính. |
| **SQS, S3, CloudFront, Secrets Manager, KMS** | ~$10 – $20 | ~$25 – $60 | Lưu lượng SQS/S3 ở quy mô Pilot rất nhỏ. |
| **CloudWatch Logs, Metrics, Dashboards & Alarms** | ~$10 – $25 | ~$40 – $90 | Tối ưu bằng log level `INFO` và giữ hot logs 90 ngày ở `prod`. |
| **Tổng ước lượng AWS / tháng (`ESTIMATE`)** | **~$130 – $235 / tháng** | **~$485 – $910 / tháng** | Chưa gồm VAT, AWS Support Plan, SIM 4G và SMS/Voice (khi bật sau). |

---

## 3. Thiết kế Giám sát & Cảnh báo (Observability & Alerting Design)

### 3.1. Logging & Metrics Architecture
- **Structured JSON Logging:** Mọi service trên ECS xuất log chuẩn JSON ra `stdout`, được `awslogs` driver đẩy về `CloudWatch Log Groups` (`/fam/{env}/api`, `/fam/{env}/worker`), bắt buộc chứa: `timestamp_utc`, `level`, `service`, `correlation_id`, `building_id`, `gateway_id`, `event_id`.
- **Log Retention:** `trial` = 14 ngày; `prod` = 90 ngày trên CloudWatch + tự động export/archive dài hạn sang `S3 Audit Archive` (WORM).
- **Custom Metrics (CloudWatch Embedded Metric Format - EMF):**
  - `FAM/Ingestion`: `IngestionLatencyMs`, `IngestionErrorCount`, `GatewayHeartbeatAgeSec` (dimension: `BuildingId`, `GatewayId`).
  - `FAM/Processing`: `EventProcessingLatencyMs`, `DedupSuppressedCount`, `OutboxLagSec`.
  - `FAM/Push`: `PushSubmitLatencyMs`, `PushProvider5xx429Rate`, `PushStaleDroppedCount` (dimension: `Provider` = `APNS` | `FCM`).
  - `FAM/Security`: `GatewayCertDaysRemaining`, `KillSwitchTriggerCount`.

### 3.2. CloudWatch Dashboards (`PROPOSED`)
1. **`FAM-Executive-Health`:** Trạng thái tổng thể toàn bộ tòa nhà, tỷ lệ Gateway `ONLINE/OFFLINE`, sự cố `ACTIVE` hiện tại, tỷ lệ lỗi API & Push.
2. **`FAM-Alert-Pipeline`:** Độ trễ `p50/p95/p99` từng chặng (Ingestion → Processing → Push Submit), độ sâu hàng đợi SQS (`apns`, `fcm`, `dlq`), tỷ lệ `ACK` của người dùng.
3. **`FAM-Infrastructure-DB`:** CPU/RAM ECS Fargate, RDS CPU/Connections/FreeStorage/ReplicationLag, NAT/ALB 5xx.

### 3.3. Bảng Ngưỡng Cảnh báo Bắt buộc (CloudWatch Alarms)

Mọi cảnh báo P1 được định tuyến qua `Amazon SNS Ops Topic` tới **On-Call Pager (PagerDuty/Opsgenie/SMS/Email/Slack/Telegram Ops)**.

| Alarm Name | Metric / Nguồn | Ngưỡng kích hoạt (Threshold) | Chu kỳ đánh giá | Mức độ | Hành động vận hành (Runbook) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **`FAM-Gateway-Offline`** | `GatewayHeartbeatAgeSec` (Heartbeat chu kỳ `30s`) | **`> 90 seconds`** | 1 period (30s) | **P1 – Critical** | Cảnh báo ngay BQL tòa nhà & Ops; kiểm tra trạng thái WAN1/WAN2 (4G) và nguồn UPS Gateway. |
| **`FAM-SQS-DLQ-NonEmpty`** | `ApproximateNumberOfMessagesVisible` trên `*-apns-dlq`, `*-fcm-dlq` | **`> 0`** | 1 period (60s) | **P1 – Critical** | Kiểm tra ngay payload lỗi/chứng chỉ APNs/FCM; không được để message cháy nằm kẹt trong DLQ. |
| **`FAM-Push-Provider-ErrorRate`** | Tỷ lệ HTTP `5xx` hoặc `429` từ APNs hoặc FCM | **`> 5%`** | 2 periods x 60s | **P1/P2 – High** | Kiểm tra trạng thái hệ thống Apple/Google; kích hoạt backoff/circuit-breaker cục bộ; sẵn sàng escalation nếu cháy đang `ACTIVE`. |
| **`FAM-Ingestion-ErrorRate`** | Tỷ lệ lỗi `5xx` hoặc lỗi parse/auth bất thường trên `ingest.fam.*` | **`> 1%`** | 2 periods x 60s | **P1 – Critical** | Kiểm tra ALB mTLS TrustStore, ECS task health, DB connection/RDS Proxy. |
| **`FAM-Cert-Expiry-Warning`** | `GatewayCertDaysRemaining` / ACM / APNs cert | **`≤ 30 days`** (P3)<br>**`≤ 14 days`** (P2)<br>**`≤ 7 days`** (P1) | Daily check (1h) | **P3 → P2 → P1** | Thực hiện quy trình gia hạn/xoay vòng chứng chỉ (rotation) trước khi hết hạn; tránh mất kết nối Gateway hàng loạt. |
| **`FAM-Pipeline-Latency-SLO`** | `IngestionLatencyMs` (`p95 > 500ms`), `EventProcessingLatencyMs` (`p95 > 300ms`), `PushSubmitLatencyMs` P1 (`p95 > 1000ms`) | Vượt ngưỡng `TDR-007` | 3 periods x 60s | **P2 – High** | Kiểm tra slow queries trên RDS Performance Insights, kiểm tra ECS scaling & SQS backlog. |
| **`FAM-DB-Compute-Health`** | RDS `CPUUtilization > 80%`, `FreeStorageSpace < 15%`, ECS `CPU/Mem > 80%` | Vượt ngưỡng liên tục 5 phút | 5 periods x 60s | **P2 – High** | Xác minh auto-scaling ECS / storage auto-scaling RDS; điều tra tải bất thường. |

---

## 4. Kế hoạch Sao lưu, PITR & Khôi phục Thảm họa (Backup & DR Plan)

### 4.1. Mục tiêu RPO / RTO theo phân tầng (`PROPOSED`)

| Phân tầng | Thành phần | `RPO` (`PROPOSED`) | `RTO` (`PROPOSED`) | Cơ chế bảo vệ & Khôi phục |
| :--- | :--- | :---: | :---: | :--- |
| **Tier 1 – Core Alert Path** | ALB, ECS Fargate, SQS, RDS Primary | **`~0`** *(Gateway store-and-forward + SQS Multi-AZ + RDS Sync Standby)* | **`< 2 phút`** *(Multi-AZ Auto-Failover nội Region)* | Tự động failover sang AZ còn lại; `RDS Proxy` giảm thời gian tái lập kết nối ứng dụng xuống ~15–30s. |
| **Tier 2 – Data & Admin Portal** | RDS PostgreSQL, Admin SPA, Config | **`< 5 phút`** *(RDS Point-in-Time Recovery - PITR)* | **`< 30 phút`** *(Restore từ snapshot hoặc dựng lại stack bằng Terraform)* | Automated daily snapshots (lưu 30 ngày ở `prod`, 7 ngày ở `trial`) + continuous WAL archiving cho PITR. |
| **Tier 3 – Audit & Compliance** | Fire Event Logs, Delivery Receipts, Audit Trail | **`~0`** *(S3 11-nines durability cross-AZ)* | **`< 4 giờ`** | `S3 Versioning` + `S3 Object Lock (WORM)` ở `prod`; tùy chọn bật `Cross-Region Replication (CRR)` sang `ap-southeast-2` (Sydney) ở Phase 2+. |

### 4.2. Quy trình Kiểm thử Khôi phục (DR Drill – `PROPOSED`)
- **Hàng quý (Quarterly):** Thực hiện khôi phục snapshot `prod` mới nhất sang một RDS instance tạm trong môi trường cô lập (sanitized) để kiểm chứng tính toàn vẹn dữ liệu, khóa KMS và đo thời gian `RTO` thực tế.
- **Trước Go-Live Pilot:** Thực hiện bài test **Forced RDS Multi-AZ Failover** và **Kill 1 ECS Task** trong khi đang mô phỏng gửi chuỗi sự kiện báo cháy để xác nhận không mất sự kiện nào.

---

## 5. Cấu trúc Infrastructure-as-Code (IaC) Đề xuất

Khuyến nghị sử dụng **Terraform (>= 1.8)** đặt tại thư mục `infra/` (chưa khởi tạo mã nguồn trong Phase 1, sẽ triển khai ở Phase 2 sau khi được duyệt thiết kế).

```text
infra/
├── bootstrap/                  # Khởi tạo S3 remote state bucket (encryption + versioning + lockfile)
├── modules/                    # Các module tái sử dụng (không hardcode giá trị môi trường)
│   ├── vpc/                    # VPC, Public/Private App/Private DB subnets, NAT, VPC Endpoints
│   ├── security/               # Security Groups, KMS CMK, WAF WebACLs, ALB mTLS TrustStore
│   ├── rds/                    # RDS PostgreSQL 16, Subnet Group, Parameter Group, optional RDS Proxy
│   ├── ecs-cluster/            # ECS Cluster, Fargate Services (api + worker), ALB, Auto-Scaling
│   ├── sqs-queues/             # Bulkhead APNs/FCM/Fallback queues + DLQs + KMS encryption
│   ├── admin-portal/           # S3 + CloudFront + OAC + Security Headers
│   ├── audit-storage/          # S3 Audit Archive (+ optional Object Lock WORM)
│   └── observability/          # CloudWatch Log Groups, Dashboards, Alarms, SNS Ops Topic
└── environments/
    ├── trial/                  # Profile chi phí thấp: Single-AZ, no RDS Proxy, no WORM
    │   ├── main.tf
    │   ├── variables.tf
    │   ├── terraform.tfvars
    │   └── backend.tf
    └── prod/                   # Profile HA: Multi-AZ, RDS Proxy, 2x NAT, S3 Object Lock WORM
        ├── main.tf
        ├── variables.tf
        ├── terraform.tfvars
        └── backend.tf
```

### Quy tắc quản trị IaC bắt buộc
- **Tách biệt State:** `trial` và `prod` sử dụng 2 state file riêng biệt (`fam/trial/terraform.tfstate` và `fam/prod/terraform.tfstate`) với cơ chế state locking.
- **Tagging chuẩn:** Mọi tài nguyên AWS bắt buộc gắn tags: `Project=FAM`, `Environment=trial|prod`, `ManagedBy=Terraform`, `Owner=UADF-AWS`, `CostCenter=FAM-Core`.
- **Kiểm tra tĩnh tự động (CI):** Chạy `terraform fmt -check`, `terraform validate`, `tflint` và `checkov`/`tfsec` trước mọi Pull Request.
