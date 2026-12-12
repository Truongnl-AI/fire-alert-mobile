# INITIAL RISK REGISTER – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-RSK-001`  
**Phiên bản:** 0.1 (Phase 0 – Tổng hợp rủi ro từ 6 Specialist Subagent & Main Agent)  
**Ngày tạo:** 2026-12-11  
**Thang đánh giá:** Mức độ nghiêm trọng (Impact) & Khả năng xảy ra (Likelihood): `Rất cao (Critical)` | `Cao (High)` | `Trung bình (Medium)` | `Thấp (Low)`.

---

## 1. Bảng Tổng hợp Rủi ro Trọng yếu

| Risk ID | Nhóm | Mô tả rủi ro | Impact | Likelihood | Biện pháp giảm thiểu đề xuất (`PROPOSED`) | Owner |
|---|---|---|---|---|---|---|
| `RSK-001` | An toàn / PCCC | Can thiệp điện học/logic vào tủ FACP gây lỗi hệ thống gốc hoặc làm mất hiệu lực bảo hành/kiểm định PCCC | Rất cao | Trung bình | Bắt buộc khảo sát thực địa (Phase 0.5); chỉ đọc một chiều cách ly quang (Dry Contact/RX-only); thi công bởi nhà thầu PCCC có chứng chỉ và xác nhận bằng văn bản | Backend / Security |
| `RSK-002` | An toàn / Nghiệp vụ | Kỳ vọng sai lệch rằng Mobile App đảm bảo 100% giao nhận và thay thế còi/đèn báo cháy kiểm định | Rất cao | Cao | Ghi rõ disclaimer trong hợp đồng, tài liệu và UI ứng dụng; tách bạch 4 trạng thái delivery observability trên dashboard | Main Agent / QA |
| `RSK-003` | Hạ tầng / Mạng | Cháy làm mất điện và đứt Internet tòa nhà đồng thời khiến Gateway không gửi được sự kiện lên Cloud | Rất cao | Trung bình | Trang bị UPS cục bộ cho Gateway + Dual-WAN (Ethernet + 4G/5G failover) + Store-and-Forward; Phase 2 bổ sung Local LAN Fallback tại phòng trực bảo vệ | AWS / Backend |
| `RSK-004` | Vận hành | Lỗi kết nối âm thầm (`Silent Failure`) của Gateway hoặc hết hạn chứng chỉ APNs/FCM/TLS không bị phát hiện cho đến khi cháy thật | Rất cao | Cao | Heartbeat định kỳ 15–30s, cảnh báo Ops sau 45–90s mất nhịp; Synthetic Canary test định kỳ; cảnh báo chứng chỉ hết hạn mốc 30/14/7 ngày | QA / AWS / Backend |
| `RSK-005` | Bảo mật | Xâm nhập vật lý/mạng vào Gateway để phát báo cháy giả (Spoofing) hoặc phát lại sự kiện cũ (Replay Attack) | Rất cao | Trung bình | Tủ khóa + Tamper Switch; mTLS X.509 per-device (TPM/Secure Element); khóa `cert ↔ gateway_id ↔ building_id`; chữ ký sự kiện + `sequence_number` + nonce; Instant Kill-Switch (< 5s) | Security |
| `RSK-006` | Mobile (iOS) | Apple từ chối hoặc kéo dài thời gian xét duyệt quyền **Critical Alerts** khiến iOS không phát âm thanh khi bật Mute Switch | Cao | Trung bình–Cao | Chuẩn bị hồ sơ pháp nhân & bằng chứng tích hợp FACP thật sớm từ Phase 1; fallback sang `time-sensitive` + SMS/Voice Call cho nhóm trực ban | Frontend |
| `RSK-007` | Mobile (Android) | Phân mảnh OEM Android (Xiaomi, Oppo, Vivo, Samsung) đóng băng app nền gây trì hoãn/mất FCM; Google Play hạn chế `USE_FULL_SCREEN_INTENT` (Android 14+) | Cao | Cao | Xây dựng màn hình Alert Readiness Check hướng dẫn tắt Battery Optimization theo từng hãng OEM; kiểm thử bắt buộc trên thiết bị vật lý thật (`FM-05`); fallback Heads-up Notification + `USAGE_ALARM` | Frontend / QA |
| `RSK-008` | Mobile (User) | Người dùng tắt quyền Notification, bật chế độ Không làm phiền (DND), hết pin hoặc mất sóng di động khi xảy ra sự cố | Cao | Cao | Guided Onboarding + tự kiểm tra quyền định kỳ + báo cáo tỷ lệ thiết bị sẵn sàng cho BQL; bổ sung SMS/Voice fallback cho đội ứng trực | Frontend / QA |
| `RSK-009` | Xử lý Sự kiện | Báo cháy giả (False Alarm), bão sự kiện (Alarm Storm) hoặc nhiễu tiếp điểm (Chatter) gây spam push, quá tải DB và bùng nổ chi phí SMS/Voice | Cao | Cao | Debounce vật lý (200–500ms); deduplication 2 tầng + Transactional Outbox; giới hạn SMS/Voice cho nhóm BQL/PCCC + Budget Alarm; chế độ Maintenance có MFA + Auto-Expiry TTL | Backend / DB / AWS |
| `RSK-010` | Xử lý Sự kiện | Báo cháy muộn do Stale Event Replay sau khi mạng phục hồi gây hoảng loạn giả khi sự cố đã kết thúc | Cao | Trung bình | Áp dụng `TTL` cho push (ví dụ 300s) và Freshness Window khi Gateway replay; sự kiện cũ chỉ ghi lịch sử/audit, không bắn push khẩn cấp; bắt buộc đồng bộ NTP | Backend / QA |
| `RSK-011` | Tích hợp / Phần cứng | Hãng/model FACP tại tòa nhà thực tế không hỗ trợ cổng đọc chi tiết hoặc thiếu tiếp điểm khô dự phòng, phát sinh chi phí card/license lớn | Cao | Trung bình | Thực hiện Site Survey (Phase 0.5) trước khi chốt thiết kế; áp dụng chiến lược 2 bước (Phase 1 Dry Contact baseline → Phase 2 mở rộng Serial/BMS) | Backend |
| `RSK-012` | Dữ liệu / DB | Mất sự kiện do lỗi Dual-Write (DB vs Queue), đảo thứ tự (`CLEAR` ghi đè `FIRE_ALARM`), hoặc phình bảng `gateway_heartbeats`/`delivery_records` | Cao | Trung bình | Bắt buộc Transactional Outbox Pattern; state-machine guard + 3 mốc timestamp; tách `last_heartbeat_at` khỏi lịch sử heartbeat; Range Partitioning theo tháng + S3 WORM archive | Database |
| `RSK-013` | Pháp lý / Tuân thủ | Vi phạm quy định Data Residency / Nghị định 13/2023/NĐ-CP (PDPD) hoặc quy chuẩn PCCC địa phương | Cao | Trung bình | Rà soát pháp chế & PCCC trước Phase 1; tối thiểu hóa PII, tách `user_id` khỏi audit log, không đưa PII nhạy cảm vào Push payload; thiết kế kiến trúc container/PostgreSQL dễ di chuyển vùng hạ tầng nếu bắt buộc | Security / AWS / DB |
| `RSK-014` | Bảo mật / Admin | Lộ tài khoản Admin hoặc lỗi phân quyền chéo tòa nhà (BOLA/IDOR) cho phép phát cảnh báo giả diện rộng hoặc sửa cấu hình trái phép | Rất cao | Thấp–Trung bình | Bắt buộc MFA (FIDO2/TOTP) cho mọi Admin/Operator; RBAC + ABAC + cô lập tenant ở tầng server/DB; Tamper-Evident Audit Log cho mọi thao tác cấu hình | Security |
| `RSK-015` | Mobile (Push) | FCM High-Priority bị Google hạ cấp ưu tiên (deprioritization) nếu gửi sai mục đích hoặc gửi data-only không hiện UI | Cao | Trung bình | Chỉ dùng High-Priority cho cảnh báo khẩn cấp thật hiển thị UI ngay lập tức; tách hoàn toàn luồng heartbeat/sync khỏi FCM High-Priority | Frontend / Backend |

---

## 2. Cơ chế Theo dõi Rủi ro
- Sổ rủi ro này là tài liệu sống, được rà soát lại ở mỗi cổng chuyển pha (Gate 0→1, Gate 1→2, Gate 2→Pilot).
- Không một rủi ro mức `Rất cao (Critical)` nào được phép bỏ qua mà chưa có biện pháp kiểm soát hoặc quyết định chấp nhận rủi ro bằng văn bản từ Project Owner trước khi triển khai Pilot/Production.
