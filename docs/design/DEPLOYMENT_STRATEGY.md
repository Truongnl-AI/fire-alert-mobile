# Chiến Lược Triển Khai & CI/CD (Deployment Strategy)

**Mã tài liệu:** `FAM-DES-AWS-002`  
**Dự án:** Fire Alert Mobile System (`FAM`)  
**Giai đoạn:** Phase 1 – Detailed Design  
**Tham chiếu liên quan:** [INFRASTRUCTURE_DESIGN.md](./INFRASTRUCTURE_DESIGN.md), [TECHNICAL_DECISION_REGISTER.md](../TECHNICAL_DECISION_REGISTER.md), [SITE_SURVEY_CHECKLIST.md](../SITE_SURVEY_CHECKLIST.md)  
**Trạng thái:** `PROPOSED`  
**Người thực hiện:** UADF AWS Engineer (`UADF-AWS-001`)  

> [!CAUTION]
> **Nguyên tắc An toàn Triển khai (Safety-First Deployment Rule):**  
> Tuyệt đối **không** thực hiện triển khai ứng dụng, nâng cấp hạ tầng hoặc cập nhật Gateway OTA cho một tòa nhà khi tòa nhà đó đang có sự cố báo cháy ở trạng thái `ACTIVE`. Mọi quy trình triển khai lên môi trường `prod` bắt buộc phải có **Manual Approval Gate** và khả năng rollback nhanh không làm gián đoạn luồng nhận cảnh báo.

---

## 1. Chiến lược Môi trường (Environment Strategy)

Hệ thống `FAM` tuân thủ lộ trình thăng hạng 4 chặng tách biệt hoàn toàn về dữ liệu, chứng chỉ mTLS và khóa đẩy thông báo (`APNs`/`FCM`):

```mermaid
flowchart LR
    LOC["1. Local Dev (Docker Compose + Dry Contact Simulator)"]
    TRIAL["2. AWS Trial / Staging (ap-southeast-1 | Single-AZ Profile)"]
    SHADOW["3. AWS Prod - Shadow Mode (ap-southeast-1 | Multi-AZ | Test Group Only)"]
    PROD["4. AWS Prod - Live Production (ap-southeast-1 | Multi-AZ | Residents Onboarded)"]

    LOC -->|"PR + CI Pass"| TRIAL
    TRIAL -->|"QA Gate 2 + Site Survey (Phase 0.5) + Manual Approval"| SHADOW
    SHADOW -->|"7-14 Days Stable Shadow Soak + Go-Live Sign-off"| PROD
```

### Bảng đặc tả từng môi trường

| Thuộc tính | `local` | `trial` (Dev / Staging) | `prod` – Shadow Mode (Pilot Ẩn) | `prod` – Live Production |
| :--- | :--- | :--- | :--- | :--- |
| **Hạ tầng** | Docker Compose trên máy lập trình viên | AWS `ap-southeast-1` (IaC profile `trial`, Single-AZ) | AWS `ap-southeast-1` (IaC profile `prod`, Multi-AZ + RDS Proxy + WORM) | AWS `ap-southeast-1` (IaC profile `prod`, Multi-AZ + RDS Proxy + WORM) |
| **Nguồn sự kiện báo cháy** | **Dry Contact Simulator** (giả lập `FIRE_ALARM`, `FAULT`, `CLEAR`, nhiễu tiếp điểm, `HEARTBEAT` 30s, offline replay) | Gateway phần cứng lab/bench hoặc Simulator qua mTLS thật | Gateway thật đấu nối cách ly 1 chiều vào `FACP` tòa nhà Pilot (sau Phase 0.5) | Gateway thật tại các tòa nhà đã nghiệm thu |
| **Kênh Push (`APNs`/`FCM`)** | Mock Push Provider / Sandbox | `APNs Sandbox` + `FCM Dev Project` | `APNs Production` + `FCM Prod` (chỉ gửi tới nhóm thiết bị BQL & QA nội bộ) | `APNs Production` + `FCM Prod` (gửi đầy đủ BQL, PCCC cơ sở & cư dân) |
| **Dữ liệu & Bảo mật** | Seed data giả lập; self-signed dev certs | Dữ liệu test không chứa PII thật; Test CA riêng | Dữ liệu thật tòa nhà Pilot; Prod CA (private key trong TPM/SE); MFA bắt buộc | Dữ liệu Production; Prod CA; Audit Log WORM bất biến; MFA bắt buộc |
| **Cơ chế triển khai** | `docker compose up` | Tự động khi merge vào `main` | Manual Approval Gate | Manual Approval Gate + Change Window |

### Vai trò của Dry Contact Simulator ở môi trường `local` & `trial`
Do không thể kích hoạt cháy thật trên tủ `FACP` thường xuyên trong quá trình phát triển, bộ **Dry Contact / Gateway Simulator** (chạy như một container độc lập) sẽ mô phỏng đầy đủ:
- Chuyển trạng thái tiếp điểm `FIRE_ALARM` / `FAULT` / `SUPERVISORY` / `CLEAR`.
- **Chattering / Contact Bounce:** Nhấp nháy tiếp điểm liên tục trong 1–5 giây để kiểm thử cơ chế chống trùng lặp (`deduplication`).
- **Network Outage & Replay:** Ngắt kết nối 2–10 phút rồi kết nối lại để kiểm thử cơ chế `store-and-forward`, kiểm tra `Push TTL = 300s` (không gửi push cho sự kiện đã quá hạn `stale alert`), và kiểm tra cảnh báo `GATEWAY_OFFLINE > 90s`.

---

## 2. Thiết kế Pipeline CI/CD (CI/CD Pipeline Design)

### 2.1. Sơ đồ Pipeline đầu-cuối

```mermaid
flowchart LR
    subgraph PR["PR / Feature Branch CI"]
        LINT["Lint & Type Check"]
        SAST["SAST & Secret Scan (Gitleaks / Semgrep)"]
        UNIT["Unit & Integration Tests (Testcontainers)"]
        IAC_CHK["Terraform fmt / validate / tflint / checkov"]
    end

    subgraph BUILD["Build & Artifact Security (on merge to main)"]
        IMG["Build Immutable Docker Image (Git SHA)"]
        SCAN["Container Scan (Trivy - Fail on Critical/High)"]
        ECR["Push to Amazon ECR (Immutable Tags)"]
    end

    subgraph DEPLOY_TRIAL["CD: Trial / Staging (Auto)"]
        TF_T["Terraform Plan & Apply (trial)"]
        MIG_T["DB Migrate (One-off ECS Task)"]
        ECS_T["Deploy ECS Services + Admin S3/CF"]
        SMOKE_T["Automated Smoke & Synthetic Alarm Drill"]
    end

    subgraph GATE["Approval Gate"]
        APPROVE["Manual Approval (Tech Lead + Ops/Security)"]
    end

    subgraph DEPLOY_PROD["CD: Production (Controlled)"]
        TF_P["Terraform Plan (Review) -> Apply (prod)"]
        MIG_P["DB Migrate (Expand-Only ECS Task)"]
        ECS_P["Zero-Downtime ECS Deploy + Circuit Breaker"]
        VERIFY_P["Post-Deploy Health & Heartbeat Verification"]
    end

    PR --> BUILD --> DEPLOY_TRIAL --> GATE --> DEPLOY_PROD
```

### 2.2. Nguyên tắc bảo mật CI/CD
- **Không dùng AWS Access Key tĩnh:** CI/CD (GitHub Actions / GitLab CI) xác thực với AWS bằng **OIDC Federation** (nhận STS temporary credentials với IAM Role tách biệt: `fam-ci-trial-role` và `fam-ci-prod-role`).
- **Immutable Artifacts:** Image container chỉ build **1 lần duy nhất** trên nhánh `main`, gắn tag theo Git Commit SHA (`sha-<7chars>`) và deploy cùng chính digest (`@sha256:...`) đó từ `trial` lên `prod` (không rebuild lại khi lên `prod`).
- **Security Gates chặn merge/deploy:**
  - Phát hiện secret trong code (`Gitleaks`/`TruffleHog`) -> **BLOCK**.
  - Lỗ hổng `CRITICAL` hoặc `HIGH` có bản vá trong container image (`Trivy`) -> **BLOCK**.
  - Vi phạm bảo mật IaC (`checkov`/`tfsec`, ví dụ: mở SG `0.0.0.0/0` vào RDS, tắt mã hóa KMS) -> **BLOCK**.

---

## 3. Triển khai Không Gián Đoạn & Di Trú CSDL An Toàn (Zero-Downtime & Safe DB Migration)

### 3.1. Chiến lược Safe DB Migration (Expand-Contract Pattern)
Vì `fam-api-service` và `fam-worker-service` chạy song song nhiều phiên bản trong vài phút khi rolling update, mọi thay đổi schema PostgreSQL 16 bắt buộc tuân thủ mô hình **Expand-Contract**:
1. **Bước 1 – Expand (Tương thích ngược):** Chỉ thêm bảng mới, thêm cột `NULLABLE` (hoặc có `DEFAULT` an toàn trong PostgreSQL 16), tạo index với `CREATE INDEX CONCURRENTLY` (không khóa bảng). **Cấm** chạy `DROP COLUMN`, `RENAME COLUMN`, hoặc thay đổi kiểu dữ liệu gây `ACCESS EXCLUSIVE LOCK` kéo dài trong cùng bản phát hành với code mới.
2. **Bước 2 – Chạy Migration tách biệt:** Trước khi cập nhật ECS Service, CI/CD chạy một **ECS Fargate One-Off Task** chuyên dụng (`fam-db-migrator`) kết nối trực tiếp RDS qua TLS. Nếu migration thất bại, pipeline dừng ngay lập tức, ứng dụng cũ vẫn chạy bình thường.
3. **Bước 3 – Deploy ứng dụng mới:** Triển khai ECS Tasks mới sử dụng cột/bảng mới.
4. **Bước 4 – Contract (Ở bản phát hành sau):** Sau khi xác nhận 100% phiên bản cũ đã ngừng chạy và không cần rollback, mới dọn dẹp cột/bảng cũ ở một release riêng biệt.

### 3.2. Zero-Downtime Rollout cho ECS Fargate & Admin Portal
- **ECS Fargate Services (`fam-api-service`, `fam-worker-service`):**
  - Cấu hình `minimumHealthyPercent = 100`, `maximumPercent = 200` (tạo task mới khỏe mạnh hoàn toàn trước khi rút task cũ).
  - **Health Checks chặt chẽ:** ALB kiểm tra `/health/ready` (xác nhận kết nối DB & SQS sẵn sàng; không dùng `/health/live` tĩnh).
  - **Graceful Shutdown (`SIGTERM`):** Khi ECS gửi `SIGTERM`, `fam-api-service` ngừng nhận request mới qua ALB deregistration delay (`30s`) và hoàn tất các request ingestion đang xử lý; `fam-worker-service` ngừng poll SQS mới và hoàn tất batch push đang gửi dở trước khi thoát (`stopTimeout = 60s`).
  - **ECS Deployment Circuit Breaker + CloudWatch Alarm Rollback:** Tự động dừng và hoàn nguyên về phiên bản trước nếu task mới liên tục fail health check hoặc kích hoạt CloudWatch Alarm (`FAM-Ingestion-ErrorRate > 1%` hoặc `FAM-SQS-DLQ-NonEmpty > 0`).
- **Admin Portal (`S3` + `CloudFront`):**
  - Upload các file static có content-hash (`.js`, `.css`) trước với `Cache-Control: public, max-age=31536000, immutable`.
  - Upload `index.html` cuối cùng với `Cache-Control: no-cache, no-store, must-revalidate` và thực hiện CloudFront invalidation chỉ cho `/index.html`.

---

## 4. Quy trình Hoàn nguyên (Rollback Procedures)

| Lớp thành phần | Kịch bản lỗi | Cơ chế Rollback | Thời gian mục tiêu (`PROPOSED`) | Lưu ý an toàn bắt buộc |
| :--- | :--- | :--- | :---: | :--- |
| **Backend API & Worker (ECS)** | Lỗi logic, tăng tỷ lệ lỗi `5xx`, hoặc sụt giảm hiệu năng sau deploy | **Tự động:** ECS Circuit Breaker hoàn nguyên task definition cũ.<br>**Thủ công:** Chạy workflow `rollback-ecs` trỏ về `task_definition_revision` trước đó (dùng ECR digest bất biến). | `< 3 phút` | Không cần rebuild image; kiểm tra lại trạng thái `SQS DLQ` sau rollback để redrive nếu có message hợp lệ. |
| **Admin Portal (S3/CF)** | Lỗi giao diện hoặc lỗi gọi API | Đồng bộ lại bundle phiên bản trước từ artifact bucket / S3 version + invalidate `/index.html`. | `< 3 phút` | Xác nhận operator vẫn thao tác được `Kill-Switch` và xem `Event Monitor`. |
| **Database (RDS PostgreSQL 16)** | Lỗi liên quan đến migration | **KHÔNG chạy `down` migration phá hủy dữ liệu** (đặc biệt với `raw_integration_events`, `audit_logs`). Nhờ mô hình **Expand-Contract**, chỉ cần rollback ECS App (code cũ vẫn tương thích schema mới) rồi thực hiện **Forward-Fix**. | `< 5 phút` (App rollback) | Chỉ dùng **RDS PITR Restore** trong trường hợp hỏng dữ liệu nghiêm trọng và bắt buộc có phê duyệt của Incident Commander. |
| **Integration Gateway (Edge OTA)** | Bản cập nhật phần mềm Gateway gây lỗi kết nối hoặc crash | **Signed OTA + A/B Watchdog Rollback:** Gateway xác minh chữ ký số gói OTA trước khi cài. Nếu bản mới không gửi được `heartbeat` hợp lệ lên AWS trong vòng **90–120 giây** sau khởi động lại, watchdog phần cứng/OS tự động boot ngược về phân vùng `known-good` cũ. | `< 3 phút` (tự động tại Edge) | **Canary Rollout:** Luôn cập nhật 1 Gateway test/lab trước khi đẩy ra tòa nhà; **cấm** đẩy OTA khi tòa nhà đang có cảnh báo `ACTIVE`. |

---

## 5. Chế độ Shadow Mode & Checklist Go-Live (Liên kết Phase 0.5 & QA Gate 2)

### 5.1. Giai đoạn Shadow Mode (Pilot Ẩn – Khuyến nghị 7–14 ngày `PROPOSED`)
Sau khi hoàn tất lắp đặt vật lý đọc-only tại tòa nhà Pilot, hệ thống bắt buộc chạy **Shadow Mode** trên môi trường `prod` trước khi mời cư dân sử dụng chính thức:
- **Mục tiêu:** Kiểm chứng độ ổn định thực tế của kết nối `FACP -> Isolation Relay -> Gateway -> Dual-WAN -> AWS -> Push` mà **không gây phiền nhiễu hay báo giả cho cư dân**.
- **Cách vận hành:**
  - Gateway chạy thật 24/7 với chu kỳ `Heartbeat = 30s`.
  - Mọi cảnh báo từ tòa nhà Pilot chỉ được định tuyến tới **nhóm thiết bị thử nghiệm (BQL + Kỹ sư + QA)**, gắn nhãn rõ `[SHADOW / PILOT]`.
  - Thực hiện tối thiểu 1 lần kiểm thử rút cáp mạng LAN (kiểm tra tự động chuyển sang 4G/5G không mất heartbeat quá 90s) và 1 lần kiểm thử cắt nguồn lưới (kiểm tra UPS duy trì hoạt động).
- **Tiêu chí thoát Shadow Mode (Exit Criteria – `PROPOSED`):**
  - Gateway uptime `≥ 99.5%` trong suốt thời gian soak test (không có cảnh báo `GATEWAY_OFFLINE` bất thường không rõ nguyên nhân).
  - `0` sự cố mất dữ liệu sự kiện và `0` message tồn đọng không xử lý được trong `SQS DLQ`.
  - Độ trễ xử lý nội bộ đáp ứng mục tiêu `TDR-007` (Ingestion `p95 ≤ 500ms`, Processing `p95 ≤ 300ms`, Push Submit P1 `p95 ≤ 1s`).

### 5.2. Checklist Go-Live Bắt buộc (Liên kết Phase 0.5 & QA Gate 2)

Không được chuyển tòa nhà từ `Shadow Mode` sang `Live Production` (onboard cư dân) nếu bất kỳ mục nào dưới đây chưa đạt `PASS`:

| Hạng mục | Tiêu chí kiểm tra bắt buộc | Tham chiếu cổng kiểm soát | Trạng thái |
| :--- | :--- | :--- | :---: |
| **1. An toàn vật lý & PCCC** | Đã hoàn tất khảo sát hiện trường và có biên bản xác nhận đấu nối cách ly 1 chiều (Read-Only) có chữ ký của nhà thầu PCCC có chứng chỉ. | Phase 0.5 (`SITE_SURVEY_CHECKLIST.md`, `PCCC_CONTRACTOR_CONFIRMATION_TEMPLATE.md`) | `[ ]` |
| **2. Dự phòng Edge tại tòa nhà** | Đã test thực tế UPS/Pin dự phòng và chuyển mạch Dual-WAN (LAN ↔ 4G/5G) tại phòng trực tủ `FACP`. | Phase 0.5 + Shadow Mode | `[ ]` |
| **3. Bảo mật & Kill-Switch** | Đã xác minh mTLS per-device (khóa `cert ↔ gateway_id ↔ building_id`), MFA bắt buộc trên Admin Portal, `S3 Object Lock WORM` hoạt động, và test **Instant Kill-Switch < 5s** thành công. | QA Gate 2 / Security Sign-off (`TDR-008`) | `[ ]` |
| **4. Kiểm thử chức năng & Tải** | Đã pass E2E test (gồm chattering/dedup, stale alert `TTL = 300s`, phân biệt `REAL ALARM` vs `DRILL`), và Load Test mô phỏng burst cư dân mở app đồng thời. | QA Gate 2 | `[ ]` |
| **5. Giám sát & Cảnh báo 24/7** | Đã kiểm chứng kích hoạt thực tế tất cả CloudWatch Alarms bắt buộc (`GATEWAY_OFFLINE > 90s`, `DLQ > 0`, `APNs/FCM 5xx/429 > 5%`, `Ingestion Error > 1%`, `Cert Expiry 30/14/7d`) tới kênh On-Call. | `INFRASTRUCTURE_DESIGN.md` (Mục 3.3) | `[ ]` |
| **6. Kiểm thử HA & Rollback** | Đã thực hiện thành công bài test Forced RDS Multi-AZ Failover, Kill ECS Task, và diễn tập Rollback ứng dụng `< 3 phút`. | QA Gate 2 + `DEPLOYMENT_STRATEGY.md` | `[ ]` |
| **7. Vận hành & Phê duyệt** | Đã đào tạo BQL tòa nhà sử dụng Admin Portal (`Drill Mode`, `Event Monitor`), bàn giao Runbook ứng phó sự cố, và có chữ ký **Go-Live Sign-Off** từ Stakeholder & Technical Lead. | Go-Live Gate | `[ ]` |
