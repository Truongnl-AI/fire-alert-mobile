# OPEN QUESTIONS – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-OQ-001`  
**Phiên bản:** 0.2 (Đã cập nhật phản hồi Gate 0 của Project Owner ngày 2026-12-11)  
**Ngày tạo:** 2026-12-11  
**Mục đích:** Ghi nhận đầy đủ các thông tin còn thiếu (`UNKNOWN`) hoặc sai khác có ảnh hưởng trực tiếp tới phạm vi, tích hợp phần cứng, kiến trúc, pháp lý, chi phí và lộ trình trước khi chuyển sang Phase 1 (Design).

---

## 1. Câu hỏi Mở Cấp Quản trị & Phạm vi Dự án (Blocking cho Phase 1)

| OQ ID | Nhóm | Câu hỏi cần làm rõ | Tác động nếu chưa chốt | Độ ưu tiên | Nguồn đề xuất |
|---|---|---|---|---|---|
| `OQ-001` | Workspace | ~~Giữ nguyên `D:\AI-DEVELOPMENT\Projects-AI\Fire Alram` hay đổi?~~ → **ĐÃ CHỐT (`RESOLVED`):** Giữ nguyên `D:\AI-DEVELOPMENT\Projects-AI\Fire Alram`. | Đã khóa đường dẫn chính thức | `CLOSED` | Main Agent |
| `OQ-002` | Quy mô | Quy mô Pilot và mở rộng mục tiêu là bao nhiêu tòa nhà, tầng/zone, thiết bị? → **HOÃN (`DEFERRED`):** Giai đoạn phát triển thử/kiểm thử chưa chốt; tạm dùng giả định 1 tòa nhà thử nghiệm. | Cần chốt trước khi lên Production | `P1` | QA / AWS / DB |
| `OQ-003` | Độ chi tiết cảnh báo | ~~MVP bắt buộc tầng/zone hay chấp nhận toàn tòa nhà?~~ → **ĐÃ CHỐT (`RESOLVED`):** Chấp nhận cảnh báo mức **toàn tòa nhà (Building-level)** qua Dry Contact ở MVP trước khi mở rộng. | Đã mở khóa thiết kế MVP | `CLOSED` | Backend / AWS |
| `OQ-004` | Ngân sách | Ngân sách CapEx/OpEx dự kiến? → **HOÃN (`DEFERRED`):** Giai đoạn kiểm thử chưa chốt; ưu tiên cấu hình tối giản chi phí cho môi trường Dev/Test. | Cần chốt trước khi cấp phát Production HA | `P1` | AWS / QA |

---

## 2. Câu hỏi Mở về Tích hợp Báo cháy & Khảo sát Thực địa (Site Survey – Blocking)

| OQ ID | Nhóm | Câu hỏi cần làm rõ | Tác động nếu chưa chốt | Độ ưu tiên | Nguồn đề xuất |
|---|---|---|---|---|---|
| `OQ-005` | Phần cứng FACP | Hãng sản xuất, model tủ trung tâm báo cháy (FACP) tại tòa nhà Pilot là gì? Tủ thuộc loại địa chỉ (Addressable) hay thường (Conventional)? | Không thể chọn giao thức tích hợp hoặc ước lượng chi phí card/license | `P0` | Backend / Security |
| `OQ-006` | Giao tiếp vật lý | Tủ FACP có sẵn tiếp điểm khô dự phòng (Dry Contact / Relay: Alarm, Fault, Supervisory; NO hay NC), cổng Serial/Printer (RS-232/RS-485), hay đã kết nối BMS (BACnet/Modbus/OPC-UA) không? | Xác định khả năng đọc dữ liệu một chiều và độ chi tiết zone/tầng | `P0` | Backend / DB |
| `OQ-007` | Định danh sự kiện | Nguồn phát (FACP/BMS) có cung cấp `source_event_id`, `sequence_number` và `timestamp` chuẩn hay chỉ xuất tín hiệu tiếp điểm khô thô? | Quyết định cơ chế deduplication, chống đảo thứ tự và lưu trữ event | `P1` | Database / QA |
| `OQ-008` | Bảo hành & Kiểm định | Nhà thầu bảo trì PCCC hiện hữu / hãng FACP có xác nhận bằng văn bản rằng việc lấy tín hiệu một chiều (cách ly quang) không làm mất bảo hành hay ảnh hưởng biên bản nghiệm thu PCCC không? | Rủi ro pháp lý và an toàn PCCC cực cao nếu đấu nối tự phát | `P0` | Backend / Security |
| `OQ-009` | Hạ tầng phòng trực | Phòng trực PCCC nơi đặt Gateway có sẵn UPS, VLAN mạng riêng (OT/IoT) và sóng 4G/LTE ổn định cho Dual-WAN failover không? | Ảnh hưởng khả năng chống mất điện/mất mạng khi xảy ra cháy | `P1` | Backend / AWS |

---

## 3. Câu hỏi Mở về Ứng dụng Di động & Kênh Thông báo

| OQ ID | Nhóm | Câu hỏi cần làm rõ | Tác động nếu chưa chốt | Độ ưu tiên | Nguồn đề xuất |
|---|---|---|---|---|---|
| `OQ-010` | iOS Critical Alerts | Pháp nhân đứng tên tài khoản Apple Developer để xin **Apple Critical Alerts**? → **HOÃN (`DEFERRED`):** Giai đoạn phát triển thử chưa quyết định; dùng APNs chuẩn (`time-sensitive`) và giữ sẵn extension hook. | Cần chốt trước khi phát hành Production trên App Store | `P1` | Frontend / QA |
| `OQ-011` | Android Policy | Chấp nhận fallback Heads-up Notification + `USAGE_ALARM` nếu Google Play từ chối `USE_FULL_SCREEN_INTENT`? → **HOÃN (`DEFERRED`):** Giai đoạn phát triển thử chưa quyết định; mặc định thiết kế hỗ trợ graceful fallback. | Cần chốt trước khi phát hành Google Play | `P1` | Frontend |
| `OQ-012` | Fallback SMS/Voice | Phạm vi áp dụng **SMS / Automated Voice Call**? → **HOÃN (`DEFERRED`):** Giai đoạn phát triển thử chưa quyết định; thiết kế interface mở rộng để cắm provider sau. | Cần chốt trước Production | `P1` | Frontend / AWS / Security |
| `OQ-013` | Thiết bị mục tiêu | Tỷ trọng thiết bị thực tế của người dùng (iOS vs từng hãng Android OEM như Samsung/Xiaomi/Oppo/Vivo) và phiên bản iOS/Android tối thiểu cần hỗ trợ là gì? | Quyết định danh mục thiết bị vật lý bắt buộc trong phòng lab kiểm thử (`FM-05`) | `P1` | Frontend / QA |
| `OQ-014` | Chế độ Diễn tập | Quy trình vận hành chế độ Diễn tập / Kiểm thử (`TEST` / `DRILL`) mong muốn là gì để tránh gây hoảng loạn và tránh người dùng tắt quyền thông báo? | Ảnh hưởng luồng Admin Portal, Mobile UI và chính sách Apple/Google | `P2` | Frontend / Main Agent |

---

## 4. Câu hỏi Mở về Bảo mật, Pháp lý & Vận hành

| OQ ID | Nhóm | Câu hỏi cần làm rõ | Tác động nếu chưa chốt | Độ ưu tiên | Nguồn đề xuất |
|---|---|---|---|---|---|
| `OQ-015` | Data Residency | ~~Bắt buộc lưu tại VN hay được dùng AWS Singapore?~~ → **ĐÃ CHỐT (`RESOLVED`):** Chấp thuận triển khai trên **AWS Singapore (`ap-southeast-1`)**. | Đã chốt Region triển khai | `CLOSED` | AWS / Security / DB |
| `OQ-016` | Pháp lý PCCC & PDPD | Xác minh với chuyên gia PCCC/pháp chế địa phương về QCVN 06/BXD, TCVN 5738/3890, ranh giới với thiết bị truyền tin báo sự cố PCCC (NĐ 136/2020, NĐ 50/2024) và phân vai Kiểm soát/Xử lý dữ liệu theo Nghị định 13/2023/NĐ-CP. | Tránh vi phạm quy định PCCC và bảo vệ dữ liệu cá nhân | `P0` | Security |
| `OQ-017` | Thời hạn lưu trữ | Thời hạn lưu trữ bắt buộc (hot DB vs cold archive S3 WORM) đối với lịch sử báo cháy, bản ghi gửi thông báo và audit log là bao lâu (1 năm, 3 năm, hay 5+ năm)? | Quyết định chính sách phân vùng, archive và chi phí lưu trữ | `P1` | Database / Security / QA |
| `OQ-018` | Unknown Event Policy | Khi nhận mã sự kiện chưa xác định (`UNKNOWN_EVENT`), hệ thống chỉ cảnh báo đội IT/Ops hay đồng thời gửi cảnh báo kỹ thuật cho đội trực PCCC cơ sở? *(Lưu ý: tuyệt đối không phân loại thành cháy thật.)* | Quyết định luồng escalation và trải nghiệm trực ban | `P1` | QA / Security |
| `OQ-019` | Quy trình Vận hành | Ai chịu trách nhiệm trực vận hành 24/7 (xử lý `GATEWAY_OFFLINE`, kích hoạt Gateway Kill-Switch khi nghi ngờ giả mạo, duyệt đăng ký cư dân vào đúng tòa nhà/căn hộ)? | Quyết định thiết kế RBAC, Admin Portal và Runbook vận hành | `P1` | Security / AWS |
| `OQ-020` | Local LAN Fallback | Có yêu cầu màn hình Local LAN Fallback ngay ở MVP không? → **HOÃN (`DEFERRED`):** Giai đoạn kiểm thử chưa quyết định; tạm đưa vào phạm vi mở rộng sau MVP. | Cần chốt trước Pilot thực địa quy mô lớn | `P2` | AWS |
