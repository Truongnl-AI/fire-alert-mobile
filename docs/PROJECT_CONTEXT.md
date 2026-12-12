# PROJECT CONTEXT – FIRE ALERT MOBILE SYSTEM

**Mã dự án:** `FAM` (Fire Alert Mobile System)  
**Phiên bản tài liệu:** 0.2 (Đã qua Gate 0 – Ghi nhận quyết định giai đoạn Phát triển thử / Kiểm thử)  
**Ngày cập nhật:** 2026-12-11  
**Framework quản trị:** Universal AI Development Framework (UADF) – tham chiếu dùng chung tại `D:\AI-DEVELOPMENT\Universal-AI-Development\` (không sao chép vào dự án)  
**Trạng thái:** Gate 0 đã phê duyệt một phần (Chuyển sang Phase 0.5 / Chuẩn bị Phase 1 Design cho giai đoạn phát triển thử & kiểm thử; chưa triển khai mã nguồn)

---

## 1. Định danh dự án (Project Identity)

| Thuộc tính | Giá trị | Trạng thái xác nhận |
|---|---|---|
| Tên dự án | Fire Alert Mobile System | `CONFIRMED` |
| Mã dự án | `FAM` | `PROPOSED` |
| Loại dự án | Building Fire Alarm Integration & Mobile Emergency Notification System | `CONFIRMED` |
| Workspace chính thức | `D:\AI-DEVELOPMENT\Projects-AI\Fire Alram` | `CONFIRMED` (Project Owner xác nhận giữ nguyên ngày 2026-12-11) |
| Mục tiêu giai đoạn hiện tại | Phát triển thử & Kiểm thử (Trial / MVP Building-level Dry Contact, AWS `ap-southeast-1`) | `CONFIRMED` |
| Chủ sở hữu dự án | Project Owner / User | `CONFIRMED` |
| Mô hình điều phối Agent | UADF Option A (Hub-and-Spoke) – 1 Main Agent + 1 Technical Lead + 6 Specialist Subagents | `CONFIRMED` |
| Ngôn ngữ báo cáo & tài liệu | Tiếng Việt (giữ nguyên mã nguồn, API, thuật ngữ kỹ thuật tiếng Anh chuẩn) | `CONFIRMED` |

> **Cập nhật Gate 0 (2026-12-11):** Project Owner đã xác nhận giữ nguyên Workspace `D:\AI-DEVELOPMENT\Projects-AI\Fire Alram`, chấp thuận tiến hành Phase 0.5 (Khảo sát thực địa FACP/BMS & xác nhận nhà thầu PCCC), chấp nhận cảnh báo mức toàn tòa nhà (Dry Contact) ở MVP và chấp thuận triển khai trên AWS Singapore (`ap-southeast-1`). Các quyết định về Apple Critical Alerts, SMS/Voice fallback, quy mô Pilot, ngân sách và Local LAN Fallback được hoãn (`DEFERRED`) do đang ở giai đoạn phát triển thử & kiểm thử.

---

## 2. Bối cảnh nghiệp vụ & Mục tiêu cốt lõi

Hệ thống **Fire Alert Mobile System** nhằm xây dựng một **kênh thông báo khẩn cấp di động bổ trợ** kết nối với hệ thống báo cháy tòa nhà. Khi hệ thống phát hiện cháy của tòa nhà phát sinh sự kiện báo cháy, hệ thống sẽ tiếp nhận, xác thực, phân loại, xác định đúng nhóm người dùng liên quan (theo tòa nhà/tầng/khu vực) và gửi thông báo khẩn cấp tới ứng dụng di động của họ, đồng thời ghi nhận lịch sử sự kiện, trạng thái gửi thông báo và giám sát tình trạng kết nối của lớp tích hợp.

### 10 Năng lực nghiệp vụ kỳ vọng (`CONFIRMED` ở mức mục tiêu; tính khả thi kỹ thuật được đánh giá trong các tài liệu nghiên cứu):
1. Tiếp nhận sự kiện báo cháy từ hệ thống báo cháy tòa nhà.
2. Nhận diện tòa nhà, tầng, zone và vị trí báo động.
3. Xử lý và phân loại sự kiện đầu vào.
4. Xác định đúng danh sách người dùng cần nhận thông báo.
5. Phân phối thông báo tới các thiết bị di động liên quan.
6. Hiển thị rõ ràng thông tin khẩn cấp trên ứng dụng di động.
7. Kích hoạt rung và âm thanh cảnh báo **trong giới hạn năng lực và quyền mà hệ điều hành (iOS/Android) cho phép**.
8. Lưu trữ lịch sử sự kiện và bản ghi phân phối thông báo.
9. Giám sát kết nối và trạng thái hoạt động của các thành phần tích hợp.
10. Cung cấp chức năng quản trị tòa nhà, người dùng, thiết bị và cấu hình thông báo.

---

## 3. Ranh giới an toàn bắt buộc (Critical Safety Boundaries – `CONFIRMED`)

Vì đây là hệ thống liên quan trực tiếp đến an toàn tính mạng (safety-related system), các nguyên tắc sau là **bắt buộc tuyệt đối**:

1. **Kênh bổ trợ duy nhất:** Ứng dụng di động chỉ là kênh thông báo bổ trợ (supplementary notification channel).
2. **Không thay thế hệ thống PCCC kiểm định:** Tuyệt đối không thay thế hệ thống phát hiện cháy, tủ trung tâm báo cháy (FACP), còi/đèn báo động, loa sơ tán hoặc thiết bị điều khiển đã được kiểm định.
3. **Không can thiệp hệ thống gốc:** Mọi tích hợp phải mang tính cô lập một chiều / chỉ đọc (read-only / electrically & logically isolated), tuyệt đối không làm ảnh hưởng đến hoạt động nguyên bản của hệ thống báo cháy tòa nhà.
4. **An toàn khi mất Internet:** Mất kết nối Internet, lỗi Cloud hoặc lỗi Gateway tuyệt đối không được làm vô hiệu hóa hay cản trở hệ thống báo cháy gốc.
5. **Ghi nhận lỗi phân phối:** Hệ thống phải phát hiện và ghi nhận rõ ràng các trường hợp gửi thông báo thất bại; không đánh đồng việc gửi tới push service với việc thiết bị đã nhận thành công.
6. **Phân biệt loại sự kiện theo đặc tả xác thực:** Phân biệt rạch ròi `FIRE_ALARM` (cháy thật), `FAULT` (lỗi thiết bị/đường truyền), `SUPERVISORY` (giám sát), `TEST` (diễn tập/kiểm tra) và các sự kiện khác theo tài liệu kỹ thuật xác thực của nguồn phát.
7. **Không tự động suy đoán cháy thật:** Tuyệt đối không tự động phân loại sự kiện chưa xác định (`UNKNOWN`) thành báo cháy thật (`CONFIRMED_FIRE`).
8. **Chống báo động giả & trùng lặp:** Áp dụng xác thực sự kiện, kiểm tra tính toàn vẹn và cơ chế chống trùng lặp (deduplication).
9. **Bảo vệ kênh truyền tích hợp:** Kênh giao tiếp giữa lớp tích hợp báo cháy và Backend phải được xác thực mạnh và mã hóa.
10. **Tuân thủ tiêu chuẩn & pháp lý:** Nhận diện các tiêu chuẩn an toàn PCCC, quy định địa phương và yêu cầu kiểm định liên quan trước khi triển khai thực tế.

---

## 4. Phạm vi dự án (Scope)

### 4.1. Trong phạm vi (In-Scope – `CONFIRMED` cho Phase 0; Phase 1–2 chờ phê duyệt)
- **Phase 0 (Hiện tại):** Khởi tạo dự án, cấu trúc thư mục, phân tích nghiệp vụ, nghiên cứu khả thi tích hợp báo cháy, khả thi thông báo iOS/Android, phương án kiến trúc & chi phí, phân tích bảo mật & an toàn, sổ rủi ro, sổ quyết định kỹ thuật và lộ trình dự án.
- **Các thành phần hệ thống dự kiến đánh giá (Phase 1+):**
  - Fire Alarm Integration Layer (FACP / BMS / Independent Gateway)
  - Backend System (Ingestion, Event Processing, Notification Orchestration, APIs, Health Monitoring)
  - Mobile Application (iOS & Android)
  - Admin Portal (Web quản trị)
  - Cloud Infrastructure (đánh giá AWS và phương án phù hợp)

### 4.2. Ngoài phạm vi (Out-of-Scope – `CONFIRMED`)
- Mọi chức năng điều khiển ngược (write-back) vào tủ trung tâm báo cháy (ví dụ: tắt còi, reset tủ, kích hoạt hệ thống chữa cháy, điều khiển thang máy/quạt tăng áp).
- Thay thế hệ thống báo cháy kiểm định hoặc cam kết SLA giao thông báo di động 100% bất chấp hạn chế của nhà mạng / hệ điều hành.
- Triển khai mã nguồn ứng dụng, cấp phát hạ tầng AWS hoặc thay đổi hệ thống phần cứng bên ngoài trong Phase 0.

---

## 5. Tổ chức đội ngũ AI Agent (UADF Option A – Hub-and-Spoke)

| Vai trò | Agent ID | TypeName | Phạm vi chính trong Phase 0 |
|---|---|---|---|
| Universal Main Agent | `UADF-MAIN` | Main Agent | Điều phối tổng thể, quản lý phạm vi, tổng hợp tài liệu nghiệp vụ/rủi ro/quyết định/lộ trình, nghiệm thu cuối |
| Technical Lead | `UADF-TL-001` | `technical_lead` | Review chéo toàn bộ kết quả nghiên cứu, phát hiện xung đột kiến trúc/an toàn, tổng hợp khuyến nghị kỹ thuật |
| Backend Engineer | `UADF-BE-001` | `backend_engineer` | Nghiên cứu lớp tích hợp báo cháy (`FIRE_ALARM_INTEGRATION_RESEARCH.md`) |
| Frontend Engineer | `UADF-FE-001` | `frontend_engineer` | Nghiên cứu khả thi thông báo di động iOS/Android (`MOBILE_NOTIFICATION_FEASIBILITY.md`) |
| AWS Engineer | `UADF-AWS-001` | `aws_engineer` | Nghiên cứu phương án kiến trúc, hạ tầng & chi phí (`SYSTEM_ARCHITECTURE_OPTIONS.md`) |
| Security Engineer | `UADF-SEC-001` | `security_engineer` | Nghiên cứu bảo mật, an toàn & tuân thủ (`SECURITY_AND_SAFETY_ANALYSIS.md`) |
| Database Engineer | `UADF-DB-001` | `database_engineer` | Đánh giá mô hình dữ liệu, lưu trữ sự kiện/audit, idempotency, HA/backup |
| QA Engineer | `UADF-QA-001` | `qa_engineer` | Đề xuất mục tiêu độ tin cậy đo lường được (Section 9), khả năng quan sát & kịch bản kiểm thử lỗi |

---

## 6. Tiêu chí thành công của dự án (`CONFIRMED`)

Thành công của dự án được đánh giá toàn diện trên 6 trụ cột:
1. **An toàn (Safety):** Không can thiệp hệ thống PCCC gốc; phân loại sự kiện chuẩn xác; không gây báo động giả.
2. **Độ tin cậy (Reliability):** Phát hiện mất kết nối nhanh, chống trùng lặp, ghi nhận đầy đủ trạng thái phân phối.
3. **Tính khả thi (Feasibility):** Phù hợp hạ tầng phần cứng tòa nhà thực tế và giới hạn thực tế của iOS/Android.
4. **Bảo mật (Security):** Bảo vệ toàn vẹn sự kiện, xác thực Gateway/Device/User, chống giả mạo và replay attack.
5. **Khả năng bảo trì (Maintainability):** Kiến trúc mô-đun rõ ràng, dễ mở rộng nhiều tòa nhà/vendor khác nhau.
6. **Trải nghiệm người dùng (User Experience):** Thông tin khẩn cấp rõ ràng, hướng dẫn cấp quyền minh bạch, không tạo kỳ vọng sai lệch về giới hạn hệ điều hành.
