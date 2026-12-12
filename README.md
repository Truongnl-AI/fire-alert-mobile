# Fire Alert Mobile System

**Mã dự án:** `FAM` (Fire Alert Mobile System)  
**Loại dự án:** Building Fire Alarm Integration & Mobile Emergency Notification System  
**Framework quản trị:** Universal AI Development Framework (UADF) – tham chiếu dùng chung tại `D:\AI-DEVELOPMENT\Universal-AI-Development\` (không sao chép vào dự án)  
**Trạng thái hiện tại:** Phase 0 – Project Initialization & Technical Research (Chưa triển khai mã nguồn)

> **Cảnh báo an toàn bắt buộc:** Ứng dụng di động chỉ là **kênh thông báo bổ trợ (supplementary notification channel)**, tuyệt đối **không thay thế** và **không can thiệp** vào hệ thống báo cháy, phát hiện cháy, còi/đèn báo động hoặc điều khiển sơ tán đã được kiểm định (certified fire alarm systems).

## Cấu trúc thư mục dự án

```text
Fire Alram/
├── README.md
├── docs/                  # Tài liệu khởi tạo, nghiên cứu, phân tích & kế hoạch
│   ├── PROJECT_CONTEXT.md
│   ├── BUSINESS_REQUIREMENTS.md
│   ├── OPEN_QUESTIONS.md
│   ├── FIRE_ALARM_INTEGRATION_RESEARCH.md
│   ├── MOBILE_NOTIFICATION_FEASIBILITY.md
│   ├── SYSTEM_ARCHITECTURE_OPTIONS.md
│   ├── SECURITY_AND_SAFETY_ANALYSIS.md
│   ├── INITIAL_RISK_REGISTER.md
│   ├── TECHNICAL_DECISION_REGISTER.md
│   ├── PROJECT_ROADMAP.md
│   ├── design/            # Dành cho Phase 1 – Design (chưa triển khai)
│   └── tasks/             # Theo dõi task theo chuẩn UADF
├── src/                   # Dành cho Phase 2 – Development (chưa triển khai)
│   ├── backend/
│   ├── mobile/
│   ├── admin-portal/
│   └── gateway/
├── infra/                 # Dành cho hạ tầng (IaC) sau khi kiến trúc được duyệt
└── tests/                 # Dành cho chiến lược và kịch bản kiểm thử
```

## Danh mục 10 tài liệu khởi tạo & nghiên cứu (Phase 0)

1. [PROJECT_CONTEXT.md](./docs/PROJECT_CONTEXT.md)
2. [BUSINESS_REQUIREMENTS.md](./docs/BUSINESS_REQUIREMENTS.md)
3. [OPEN_QUESTIONS.md](./docs/OPEN_QUESTIONS.md)
4. [FIRE_ALARM_INTEGRATION_RESEARCH.md](./docs/FIRE_ALARM_INTEGRATION_RESEARCH.md)
5. [MOBILE_NOTIFICATION_FEASIBILITY.md](./docs/MOBILE_NOTIFICATION_FEASIBILITY.md)
6. [SYSTEM_ARCHITECTURE_OPTIONS.md](./docs/SYSTEM_ARCHITECTURE_OPTIONS.md)
7. [SECURITY_AND_SAFETY_ANALYSIS.md](./docs/SECURITY_AND_SAFETY_ANALYSIS.md)
8. [INITIAL_RISK_REGISTER.md](./docs/INITIAL_RISK_REGISTER.md)
9. [TECHNICAL_DECISION_REGISTER.md](./docs/TECHNICAL_DECISION_REGISTER.md)
10. [PROJECT_ROADMAP.md](./docs/PROJECT_ROADMAP.md)

## Tài liệu Phase 0.5 – Khảo sát Thực địa & Xác nhận PCCC

- [SITE_SURVEY_CHECKLIST.md](./docs/SITE_SURVEY_CHECKLIST.md) – Phiếu khảo sát thực địa FACP/BMS & phòng trực PCCC (MVP Dry Contact + sẵn sàng Phase 2).
- [PCCC_CONTRACTOR_CONFIRMATION_TEMPLATE.md](./docs/PCCC_CONTRACTOR_CONFIRMATION_TEMPLATE.md) – Mẫu biên bản xác nhận kỹ thuật, cách ly an toàn & không ảnh hưởng bảo hành/kiểm định PCCC (ký 3 bên).

## Bộ 15 Tài liệu Thiết kế Chi tiết (Phase 1 – `docs/design/`)

1. [BRS.md](./docs/design/BRS.md) – Business Requirements Specification & Canonical Baseline
2. [SYSTEM_ARCHITECTURE_DESIGN.md](./docs/design/SYSTEM_ARCHITECTURE_DESIGN.md) – Kiến trúc Hệ thống & Đề xuất Tech Stack Trial/MVP
3. [BASIC_DESIGN.md](./docs/design/BASIC_DESIGN.md) – Thiết kế Cơ bản & Phân rã Module
4. [DETAIL_DESIGN.md](./docs/design/DETAIL_DESIGN.md) – Thiết kế Chi tiết Backend, Gateway Agent & Dry Contact Simulator
5. [API_SPECIFICATION.md](./docs/design/API_SPECIFICATION.md) – Đặc tả REST API (Gateway, Mobile, Admin)
6. [DATABASE_DESIGN_AND_ERD.md](./docs/design/DATABASE_DESIGN_AND_ERD.md) – Thiết kế CSDL PostgreSQL 16 & Mermaid ERD
7. [SCREEN_DESIGN.md](./docs/design/SCREEN_DESIGN.md) – Thiết kế Màn hình Mobile App & Web Admin Portal
8. [SCREEN_TRANSITION_DIAGRAM.md](./docs/design/SCREEN_TRANSITION_DIAGRAM.md) – Sơ đồ Chuyển màn hình Mobile & Admin
9. [SEQUENCE_DIAGRAMS.md](./docs/design/SEQUENCE_DIAGRAMS.md) – 5 Sơ đồ Tuần tự Luồng Nghiệp vụ Trọng yếu
10. [EVENT_PROCESSING_FLOW.md](./docs/design/EVENT_PROCESSING_FLOW.md) – Luồng Xử lý Sự kiện, Deduplication & Outbox
11. [NOTIFICATION_FLOW.md](./docs/design/NOTIFICATION_FLOW.md) – Luồng Gửi Thông báo APNs/FCM, Native Layer & 4-Stage Observability
12. [SECURITY_DESIGN.md](./docs/design/SECURITY_DESIGN.md) – Thiết kế Bảo mật (mTLS/PKI, Anti-Replay, MFA, RBAC+ABAC, WORM Audit)
13. [INFRASTRUCTURE_DESIGN.md](./docs/design/INFRASTRUCTURE_DESIGN.md) – Thiết kế Hạ tầng AWS `ap-southeast-1` (`trial` vs `prod`)
14. [TEST_STRATEGY.md](./docs/design/TEST_STRATEGY.md) – Chiến lược Kiểm thử (`FM-01..FM-07`, `SIM-01..SIM-08`, Thiết bị thật)
15. [DEPLOYMENT_STRATEGY.md](./docs/design/DEPLOYMENT_STRATEGY.md) – Chiến lược Triển khai CI/CD, Migration, Rollback & Shadow Mode
