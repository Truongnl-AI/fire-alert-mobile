# PROJECT ROADMAP – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-MAP-001`  
**Phiên bản:** 0.2 (Đã qua Gate 0 ngày 2026-12-11 – Sẵn sàng Phase 0.5 / Phase 1 cho giai đoạn phát triển thử)  
**Ngày tạo:** 2026-12-11  
**Nguyên tắc điều phối:** UADF Option A (Hub-and-Spoke) – Không chuyển pha nếu chưa vượt qua cổng nghiệm thu (Quality & Approval Gate) của pha trước.

---

## Tổng quan Các Giai đoạn Dự án

```text
[Phase 0: Khởi tạo & Nghiên cứu]  (ĐÃ HOÀN TẤT & QUA GATE 0)
        │  Gate 0 → 0.5 (Đã duyệt Workspace, Dry Contact MVP, AWS ap-southeast-1)
        ▼
[Phase 0.5: Khảo sát Thực địa FACP/BMS & Chuẩn bị Phiếu Khảo sát]  (Sẵn sàng triển khai)
        │  Gate 0.5 → 1 (Chốt cấu hình FACP/Gateway, Data Residency, Critical Alerts)
        ▼
[Phase 1: Thiết kế Chi tiết (15 tài liệu theo Section 7)]
        │  Gate 1 → 2 (Phê duyệt kiến trúc, API, DB, Security, Test Strategy)
        ▼
[Phase 2: Phát triển MVP (Backend, Gateway, Mobile, Admin, Infra)]
        │  Gate 2 → 3 (Đạt 100% kịch bản lỗi FM-01..FM-07 trên thiết bị vật lý thật)
        ▼
[Phase 3: Shadow Mode / Pilot Thực địa (1–3 tòa nhà)]
        │  Gate 3 → 4 (Vận hành ổn định, diễn tập PCCC thành công, Runbook sẵn sàng)
        ▼
[Phase 4: Go-Live Production & Mở rộng (Multi-Building, LAN Fallback, Zone Detail)]
```

---

## Phase 0: Project Initialization & Technical Research
**Mục tiêu giai đoạn:** Xác minh Workspace, nạp UADF, đăng ký 7 Subagent, lập cấu trúc dự án, nghiên cứu khả thi toàn diện (nghiệp vụ, tích hợp báo cháy, mobile iOS/Android, kiến trúc/chi phí, bảo mật/an toàn, CSDL, độ tin cậy/QA) và hoàn thiện 10 tài liệu khởi tạo.

| Task ID | Mô tả Task | Agent phụ trách | Phụ thuộc | Ưu tiên | Deliverables | Acceptance Criteria | Rủi ro | Trạng thái |
|---|---|---|---|---|---|---|---|---|
| `FAM-INIT-001` | Xác minh Workspace, nạp UADF, đăng ký 7 Subagent & tạo cấu trúc thư mục dự án | Main Agent | Không | `P0` | `README.md`, cấu trúc thư mục, `PROJECT_CONTEXT.md` | 7 Subagent đăng ký đúng Option A; không sao chép UADF vào dự án; không có mã nguồn sớm | Sai khác đường dẫn Workspace (`OQ-001`) | `DONE` |
| `FAM-REQ-001` | Phân tích yêu cầu nghiệp vụ, stakeholder, roles, use cases, quy tắc nghiệp vụ & giả định | Main Agent | `FAM-INIT-001` | `P0` | `BUSINESS_REQUIREMENTS.md` | Bao phủ đủ 10 năng lực nghiệp vụ, ranh giới an toàn và tách bạch nhãn `CONFIRMED/PROPOSED/ASSUMED` | Thiếu thông tin quy mô & tòa nhà pilot | `DONE` |
| `FAM-INT-001` | Nghiên cứu lớp tích hợp báo cháy (FACP vs BMS vs Gateway, giao thức, an toàn) | `backend_engineer` | `FAM-INIT-001` | `P0` | `FIRE_ALARM_INTEGRATION_RESEARCH.md` | So sánh đủ 3 hướng; không bịa đặt giao thức; có kế hoạch Site Survey & bảo mật OT/IT | Chưa biết model FACP thực tế | `DONE` |
| `FAM-MOB-001` | Nghiên cứu khả thi thông báo di động iOS/Android, OS constraints & fallback | `frontend_engineer` | `FAM-INIT-001` | `P0` | `MOBILE_NOTIFICATION_FEASIBILITY.md` | Đủ ma trận trạng thái iOS/Android, Critical Alerts, Android 14 FSI, OEM killers; không cam kết 100% | Apple từ chối Critical Alerts; OEM chặn nền | `DONE` |
| `FAM-ARCH-001` | Đánh giá phương án kiến trúc hệ thống, AWS/Cloud, Admin Portal & ước lượng chi phí | `aws_engineer` | `FAM-INIT-001` | `P0` | `SYSTEM_ARCHITECTURE_OPTIONS.md` | So sánh ≥ 3 phương án kiến trúc; tách rõ Confirmed Price vs Estimate vs Assumption | Chưa chốt Data Residency & ngân sách | `DONE` |
| `FAM-SEC-001` | Phân tích bảo mật, ranh giới an toàn PCCC, mối đe dọa & tuân thủ pháp lý | `security_engineer` | `FAM-INIT-001` | `P0` | `SECURITY_AND_SAFETY_ANALYSIS.md` | Bao phủ mTLS, replay protection, audit WORM, failure modes và khung tiêu chuẩn PCCC/PDPD | Cần thẩm định chuyên gia PCCC/pháp chế | `DONE` |
| `FAM-DB-001` | Nghiên cứu kiến trúc CSDL, mô hình dữ liệu, idempotency, partitioning & HA/DR | `database_engineer` | `FAM-INIT-001` | `P1` | Báo cáo đầu vào tích hợp vào `TDR`, `RSK`, `OQ` | Đánh giá DB engine, Outbox, 2-tier dedup, audit bất biến, mục tiêu RPO/RTO | Chưa rõ thời hạn lưu trữ bắt buộc | `DONE` |
| `FAM-QA-001` | Đề xuất mục tiêu độ tin cậy đo lường được (Section 9), 4 trạng thái quan sát & kịch bản lỗi | `qa_engineer` | `FAM-INIT-001` | `P1` | Báo cáo đầu vào tích hợp vào `TDR`, `RSK`, `MAP` | Đủ chỉ tiêu có rationale/feasibility; tách bạch 4 trạng thái delivery; đủ 7 kịch bản `FM-01..07` | Chưa có phòng lab thiết bị thật & FACP thật | `DONE` |
| `FAM-DOC-001` | Tổng hợp `OPEN_QUESTIONS.md`, `INITIAL_RISK_REGISTER.md`, `TECHNICAL_DECISION_REGISTER.md`, `PROJECT_ROADMAP.md` | Main Agent | `FAM-INT/MOB/ARCH/SEC/DB/QA-001` | `P0` | 4 tài liệu tổng hợp trong `docs/` | Truy vết nhất quán giữa toàn bộ 10 tài liệu khởi tạo | Xung đột giả định giữa các nhóm | `DONE` |
| `FAM-REV-001` | Technical Lead review chéo toàn bộ 10 tài liệu & tổng hợp khuyến nghị tiếng Việt | `technical_lead` | `FAM-DOC-001` | `P0` | Báo cáo Cross-Review hợp nhất gửi Main Agent (`PASS WITH MINOR NOTES`) | Xác minh tính nhất quán, phát hiện xung đột, đề xuất điều chỉnh (nếu có) trước khi trình duyệt | Còn 6 nhóm thông số nhỏ cần đồng bộ ở đầu Phase 1 | `DONE` |

---

## Phase 0.5: Site Survey, Compliance & Critical Prerequisite Resolution
**Mục tiêu giai đoạn:** Giải quyết toàn bộ các câu hỏi mở `P0` (`OQ-001` đến `OQ-016`) để có dữ liệu xác thực trước khi thiết kế kỹ thuật.

| Task ID | Mô tả Task | Agent phụ trách | Phụ thuộc | Ưu tiên | Deliverables | Acceptance Criteria | Rủi ro | Trạng thái |
|---|---|---|---|---|---|---|---|---|
| `FAM-SUR-001` | Khảo sát thực địa tủ FACP/BMS tại tòa nhà Pilot cùng BQL & nhà thầu PCCC | Main Agent + `backend_engineer` + `security_engineer` | Phê duyệt Phase 0 | `P0` | Đã tạo `SITE_SURVEY_CHECKLIST.md`, `PCCC_CONTRACTOR_CONFIRMATION_TEMPLATE.md` (đã qua `FAM-REV-002`); chờ kết quả khảo sát thực địa `SITE_SURVEY_REPORT.md` | Xác định chính xác hãng/model FACP, số tiếp điểm khô/cổng đọc, UPS, sóng 4G/LTE & ký xác nhận 3 bên | Nhà thầu PCCC từ chối đấu nối hoặc báo giá card quá cao | `IN_PROGRESS` |
| `FAM-CMP-001` | Thẩm định yêu cầu pháp lý PCCC, Data Residency & Nghị định 13/2023/NĐ-CP; chuẩn bị hồ sơ Apple Critical Alerts | `security_engineer` + `frontend_engineer` | Phê duyệt Phase 0 | `P0` | `COMPLIANCE_AND_STORE_READINESS.md` | Chốt vùng lưu trữ dữ liệu, thời hạn lưu Audit Log và lộ trình nộp Apple Critical Alerts | Thay đổi vùng Cloud hoặc bị Apple từ chối | `PENDING` |

---

## Phase 1: Detailed Design (15 Tài liệu theo Section 7)
**Mục tiêu giai đoạn:** Hoàn thiện bộ thiết kế đồng bộ từ nghiệp vụ, kiến trúc, API, CSDL, UI/UX, bảo mật, hạ tầng đến chiến lược kiểm thử và triển khai.

| Task ID | Mô tả Task | Agent phụ trách | Phụ thuộc | Ưu tiên | Deliverables | Acceptance Criteria | Rủi ro | Trạng thái |
|---|---|---|---|---|---|---|---|---|
| `FAM-DES-001` | Business Requirements Specification (BRS) chính thức | Main Agent | `FAM-SUR-001`, `FAM-CMP-001` | `P0` | `docs/design/BRS.md` | Toàn bộ FR/NFR/BR được duyệt, đồng bộ Canonical Baseline | Scope creep từ stakeholder | `DONE` |
| `FAM-DES-002` | System Architecture, Basic Design, Detail Design, Event Processing & Notification Flows, Sequence Diagrams | `technical_lead` + `backend_engineer` + `frontend_engineer` | `FAM-DES-001` | `P0` | `SYSTEM_ARCHITECTURE_DESIGN.md`, `BASIC_DESIGN.md`, `DETAIL_DESIGN.md`, `EVENT_PROCESSING_FLOW.md`, `NOTIFICATION_FLOW.md`, `SEQUENCE_DIAGRAMS.md` | Bao phủ đủ Event State Machine, Outbox, Dedup, TTL, Bulkhead APNs/FCM, Gateway Heartbeat | 6 điểm Contract Freeze đã ghi nhận tại `FAM-REV-003` | `DONE` |
| `FAM-DES-003` | API Specification (Gateway ↔ Backend ↔ Mobile ↔ Admin) | `backend_engineer` | `FAM-DES-002` | `P0` | `docs/design/API_SPECIFICATION.md` | Có `X-Correlation-Id`, `Idempotency-Key`, `event_timestamp` UTC, delivery receipt API | Khóa làm OpenAPI SSOT ở Sprint 1 | `DONE` |
| `FAM-DES-004` | Database Design & ERD (Schema, Partitioning, Indexes, Retention, Migrations) | `database_engineer` | `FAM-DES-002` | `P0` | `docs/design/DATABASE_DESIGN_AND_ERD.md` | Đủ 15 bảng master/event/outbox/delivery/audit, constraint chống trùng & soft delete | Khóa làm Schema SSOT ở Sprint 1 | `DONE` |
| `FAM-DES-005` | Mobile & Admin Portal Screen Design & Screen Transition Diagrams | `frontend_engineer` | `FAM-DES-001`, `FAM-DES-003` | `P1` | `docs/design/SCREEN_DESIGN.md`, `SCREEN_TRANSITION_DIAGRAM.md` | Có màn hình Emergency Alert, Alert Readiness Check, Self-Test, Admin Gateway Monitor | UX không rõ ràng khi khẩn cấp | `DONE` |
| `FAM-DES-006` | Security Design & AWS Infrastructure Design | `security_engineer` + `aws_engineer` | `FAM-DES-002` | `P0` | `docs/design/SECURITY_DESIGN.md`, `INFRASTRUCTURE_DESIGN.md` | Chi tiết mTLS/PKI, KMS, WAF, VPC, Monitoring/Alerting, profile `trial` vs `prod` | Tối giản không dùng Redis ở `trial` | `DONE` |
| `FAM-DES-007` | Test Strategy & Deployment Strategy | `qa_engineer` + `aws_engineer` | `FAM-DES-002..006` | `P0` | `docs/design/TEST_STRATEGY.md`, `DEPLOYMENT_STRATEGY.md` | Bao phủ đủ `FM-01..FM-07`, `SIM-01..SIM-08`, thiết bị vật lý thật, CI/CD & Rollback | Thiếu thiết bị OEM thật để test | `DONE` |

---

## Phase 2: Controlled MVP Development
**Mục tiêu giai đoạn:** Triển khai mã nguồn MVP theo từng phân hệ độc lập, kèm Gateway Simulator và kiểm thử chế độ lỗi trên thiết bị thật.

| Task ID | Mô tả Task | Agent phụ trách | Phụ thuộc | Ưu tiên | Deliverables | Acceptance Criteria | Rủi ro | Trạng thái |
|---|---|---|---|---|---|---|---|---|
| `FAM-DEV-001` | Hạ tầng Local (`docker-compose.yml`, LocalStack SQS), AWS Terraform IaC (`infra/terraform/`) & CI/CD (`.github/workflows/`) | `aws_engineer` | Phê duyệt Phase 1 | `P0` | `docker-compose.yml`, `infra/local/init-sqs.sh`, `infra/terraform/` (22 files `trial`/`prod`), `.github/workflows/{ci,deploy-trial}.yml`, `src/backend/Dockerfile`, `docs/OPS_RUNBOOK.md` | Hoàn thiện 100% mã IaC/CI/CD offline (chưa `terraform apply`); chờ chạy `terraform validate` trên CI/máy có Terraform | Chưa cài Docker/Terraform local | `DONE` |
| `FAM-DEV-002` | Triển khai Database Schema, Migrations & Partitioning | `database_engineer` | `FAM-DEV-001` | `P0` | `src/backend/db/migrations/001_initial_schema.sql`, `002_partitions_and_immutability.sql`, `seeds/001_trial_seed.sql` | Static review đạt 100% Contract Freeze #2; chờ chạy runtime trên Postgres/RDS | Lỗi hiệu năng khi fan-out lớn | `DONE` |
| `FAM-DEV-003` | Triển khai Backend Core (Auth, Ingestion, Classification, Outbox, Notification Orchestrator, Monitoring APIs) | `backend_engineer` | `FAM-DEV-002` | `P0` | Mã nguồn `src/backend/` + `tests/sprint1.spec.ts` | `tsc --noEmit` = 0 lỗi; `vitest run` 9/9 PASS (`SIM-01..08`, `FM-01..06`); qua `FAM-REV-004` & `FAM-SEC-S1` | Cần bổ sung TOTP RFC 6238 & SQS thật ở Sprint 2 | `DONE` |
| `FAM-DEV-004` | Triển khai Edge Gateway Agent & FACP/Gateway Simulator | `backend_engineer` | `FAM-DEV-003` | `P0` | Mã nguồn `src/gateway/` (`debouncer.ts`, `buffer.ts`, `signer.ts`, `client.ts`, `simulator.ts`) | `tsc --noEmit` = 0 lỗi; hỗ trợ đủ 8 kịch bản `SIM-01..08` | Chỉnh nhẹ nhãn `SIM-04..06` trong CLI ở Sprint 2 | `DONE` |
| `FAM-DEV-005` | Triển khai Mobile App (iOS & Android) & Admin Portal MVP | `frontend_engineer` | `FAM-DEV-003` | `P0` | Mã nguồn `src/admin-portal/` (React 18 + Vite, `tsc` + `vite build` PASS) & `src/mobile/` (Flutter + Native Swift NSE / Kotlin FMS, qua `FAM-REV-005` static review) | Admin Portal build 0 lỗi; Mobile đủ 7 màn hình & Native Push Layer (chờ máy có Flutter SDK để chạy `flutter analyze` & máy thật `FM-05`) | Máy hiện tại chưa cài Flutter SDK | `DONE` |
| `FAM-QA-002` | Thực thi Kiểm thử Chế độ Lỗi (`FM-01..FM-07`), Load Test & Security Review | `qa_engineer` + `security_engineer` | `FAM-DEV-004`, `FAM-DEV-005` | `P0` | `sprint1.spec.ts`, `load-reliability.spec.ts` (**15/15 PASS**), `docs/GATE_2_QA_EVIDENCE_REPORT.md`, `FAM-SEC-S1`, `FAM-REV-006` (`CONDITIONAL PASS`) | Software Core đạt 15/15 tests & benchmark 1.000 thiết bị; Pilot thực địa giữ `HOLD` chờ đóng 5 mục `EXT-01..05` (RDS/Flutter/5 máy thật/Site Survey) | Cần thiết bị vật lý thật & AWS Staging cho `EXT-01..05` | `IN_PROGRESS` |

---

## Phase 3: Shadow Mode / Pilot & Production Rollout
**Mục tiêu giai đoạn:** Vận hành song song (Shadow Mode) tại tòa nhà Pilot, diễn tập thực tế và mở rộng có kiểm soát.

| Task ID | Mô tả Task | Agent phụ trách | Phụ thuộc | Ưu tiên | Deliverables | Acceptance Criteria | Rủi ro | Trạng thái |
|---|---|---|---|---|---|---|---|---|
| `FAM-PIL-001` | Lắp đặt Gateway thực tế (cách ly quang bởi nhà thầu PCCC) & chạy Shadow Mode 2–4 tuần | `aws_engineer` + `backend_engineer` + `qa_engineer` | `FAM-QA-002` | `P0` | Báo cáo vận hành Shadow Mode & kết quả Diễn tập PCCC | Không ảnh hưởng FACP gốc; 0 false alarm nghiêm trọng; tỷ lệ heartbeat ổn định; Ops Runbook đã diễn tập | Mất sóng 4G tại phòng kỹ thuật tầng hầm | `PENDING` |
| `FAM-PRD-001` | Nghiệm thu Go-Live tòa nhà Pilot & Lập kế hoạch mở rộng Phase 4 (Multi-building, Local LAN Fallback, Zone Detail) | Main Agent + `technical_lead` | `FAM-PIL-001` | `P1` | Biên bản nghiệm thu Production & Kế hoạch Phase 4 | Đáp ứng đầy đủ 6 trụ cột thành công (An toàn, Tin cậy, Khả thi, Bảo mật, Bảo trì, UX) | Chi phí vận hành 24/7 vượt dự toán | `PENDING` |
