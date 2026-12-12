# BUSINESS REQUIREMENTS – FIRE ALERT MOBILE SYSTEM

**Mã tài liệu:** `FAM-REQ-001`  
**Phiên bản:** 0.1 (Phase 0 – Initial Business Requirement Analysis, chờ phê duyệt)  
**Ngày tạo:** 2026-12-11  
**Quy ước nhãn:** `CONFIRMED` (từ yêu cầu người dùng) | `PROPOSED` (đề xuất phân tích) | `ASSUMED` (giả định tạm thời, cần xác nhận) | `UNKNOWN` (chưa có thông tin, đối chiếu `OPEN_QUESTIONS.md`)

---

## 1. Mục tiêu nghiệp vụ (Business Objectives – `CONFIRMED`)

1. Rút ngắn thời gian tiếp cận thông tin cảnh báo cháy cho cư dân, nhân viên tòa nhà và đội vận hành/PCCC cơ sở thông qua kênh di động bổ trợ.
2. Cung cấp ngữ cảnh vị trí chính xác (tòa nhà, tầng, zone, loại sự kiện) để người nhận và ban quản lý phản ứng kịp thời, đúng khu vực.
3. Minh bạch hóa trạng thái hoạt động của hệ thống tích hợp (Gateway/FACP/BMS) và lịch sử gửi thông báo phục vụ vận hành và kiểm toán.
4. Giảm thiểu báo động giả, thông báo trùng lặp và không tạo sự phụ thuộc nguy hiểm thay thế hệ thống báo cháy kiểm định.

---

## 2. Các bên liên quan (Stakeholders – `PROPOSED`)

| Nhóm Stakeholder | Vai trò & Mối quan tâm chính | Trạng thái |
|---|---|---|
| Chủ đầu tư / Ban Quản lý tòa nhà | Phê duyệt phạm vi, ngân sách, vận hành tòa nhà, quản lý cư dân/nhân viên | `ASSUMED` |
| Đội PCCC cơ sở / An ninh / Kỹ thuật tòa nhà | Nhận cảnh báo tức thời (cháy, lỗi, giám sát, mất kết nối gateway), xác minh hiện trường | `PROPOSED` |
| Cư dân / Nhân viên làm việc trong tòa nhà | Người dùng cuối nhận cảnh báo cháy khẩn cấp trên ứng dụng di động | `ASSUMED` |
| Quản trị viên hệ thống (System Admin) | Cấu hình tòa nhà, tầng/zone, gateway, người dùng, quy tắc phân phối thông báo | `CONFIRMED` |
| Nhà cung cấp / Đơn vị bảo trì FACP & BMS | Cung cấp đặc tả giao thức, lắp đặt kết nối vật lý hợp chuẩn không làm mất bảo hành/kiểm định | `PROPOSED` |
| Cơ quan PCCC / Tư vấn pháp lý địa phương | Xác nhận yêu cầu tuân thủ quy chuẩn PCCC và bảo vệ dữ liệu cá nhân | `PROPOSED` |

---

## 3. Vai trò người dùng (User Roles – `PROPOSED`)

| Role ID | Tên vai trò | Phạm vi quyền dự kiến | Trạng thái |
|---|---|---|---|
| `ROLE-SUPER-ADMIN` | Quản trị hệ thống tổng | Quản lý toàn hệ thống, nhiều tòa nhà, cấu hình toàn cục, audit log tổng | `PROPOSED` |
| `ROLE-BUILDING-ADMIN` | Quản trị tòa nhà (BQL) | Quản lý tầng/zone, người dùng, thiết bị, gateway, cấu hình thông báo trong phạm vi tòa nhà được phân quyền | `PROPOSED` |
| `ROLE-OPERATOR` | Nhân viên trực vận hành / PCCC cơ sở | Theo dõi sự kiện thời gian thực (cháy, lỗi, giám sát, test, gateway offline), xem lịch sử | `PROPOSED` |
| `ROLE-END-USER` | Người dùng di động (Cư dân / Nhân viên) | Đăng nhập, quản lý hồ sơ, chọn/được gán tòa nhà/tầng/zone, nhận cảnh báo, xem chi tiết & lịch sử thông báo | `CONFIRMED` |

---

## 4. Ca sử dụng chính (Main Use Cases)

| UC ID | Tên Use Case | Tác nhân chính | Mô tả tóm tắt | Trạng thái |
|---|---|---|---|---|
| `UC-01` | Tiếp nhận & xử lý sự kiện báo cháy | Integration Gateway / Backend | Nhận sự kiện từ lớp tích hợp, xác thực, chuẩn hóa, phân loại, chống trùng lặp và lưu lịch sử | `CONFIRMED` |
| `UC-02` | Xác định người nhận & gửi cảnh báo khẩn cấp | Backend / Push Services | Tra cứu người dùng/thiết bị thuộc tòa nhà/tầng/zone liên quan (và đội vận hành) và gửi push notification | `CONFIRMED` |
| `UC-03` | Hiển thị cảnh báo khẩn cấp trên Mobile | Mobile User | Hiển thị màn hình/thông báo khẩn cấp rõ vị trí, loại sự kiện, thời gian; kích hoạt âm thanh/rung theo quyền OS | `CONFIRMED` |
| `UC-04` | Đăng ký thiết bị & hướng dẫn cấp quyền thông báo | Mobile User | Đăng nhập, đăng ký push token, kiểm tra & hướng dẫn người dùng bật quyền thông báo / pin / DND | `CONFIRMED` |
| `UC-05` | Xem chi tiết & lịch sử sự kiện trên Mobile | Mobile User | Xem trạng thái sự kiện hiện tại (đang báo cháy / đã reset / test) và lịch sử các thông báo đã nhận | `CONFIRMED` |
| `UC-06` | Giám sát kết nối Integration Gateway | Backend / Operator | Theo dõi heartbeat từ gateway; phát hiện mất kết nối và cảnh báo ngay cho đội vận hành | `CONFIRMED` |
| `UC-07` | Quản trị tòa nhà, tầng, zone & gateway | Building/System Admin | Khai báo cấu trúc tòa nhà, ánh xạ mã zone phần cứng sang tên dễ hiểu, quản lý vòng đời gateway | `CONFIRMED` |
| `UC-08` | Quản trị người dùng, thiết bị & cấu hình thông báo | Building/System Admin | Quản lý tài khoản, phân nhóm nhận cảnh báo theo tầng/zone, theo dõi thiết bị hoạt động/lỗi token | `CONFIRMED` |
| `UC-09` | Diễn tập / kiểm tra hệ thống (`TEST` event) | Building Admin / Operator | Gửi/tiếp nhận sự kiện chế độ test có nhãn rõ ràng, tránh gây hoảng loạn như cháy thật | `PROPOSED` |
| `UC-10` | Tra cứu lịch sử sự kiện & Audit Log | Admin / Operator | Xem lịch sử sự kiện, trạng thái gửi từng thiết bị và nhật ký thao tác cấu hình | `CONFIRMED` |

---

## 5. Yêu cầu chức năng (Functional Requirements)

| FR ID | Nhóm | Mô tả yêu cầu | Ưu tiên | Trạng thái |
|---|---|---|---|---|
| `FR-01` | Integration | Tiếp nhận sự kiện từ lớp tích hợp (FACP/BMS/Gateway) kèm metadata: mã tòa nhà, mã thiết bị/zone, loại sự kiện gốc, timestamp nguồn, mã định danh sự kiện | `P0` | `CONFIRMED` |
| `FR-02` | Event Processing | Xác thực nguồn gửi, kiểm tra hợp lệ payload, ánh xạ sang cấu trúc tòa nhà/tầng/zone và phân loại sự kiện (`FIRE_ALARM`, `FAULT`, `SUPERVISORY`, `TEST`, `RESET`, `UNKNOWN`) | `P0` | `CONFIRMED` |
| `FR-03` | Event Processing | Loại bỏ sự kiện trùng lặp (deduplication) trong cửa sổ cấu hình và bảo toàn thứ tự sự kiện theo nguồn phát | `P0` | `CONFIRMED` |
| `FR-04` | Notification | Xác định danh sách người nhận theo quy tắc cấu hình (ví dụ: toàn tòa nhà hay theo tầng/zone + luôn gửi đội vận hành/PCCC cơ sở) | `P0` | `CONFIRMED` |
| `FR-05` | Notification | Phân phối thông báo tới iOS (APNs) và Android (FCM), đồng thời ghi nhận riêng biệt trạng thái gửi từng thiết bị | `P0` | `CONFIRMED` |
| `FR-06` | Mobile App | Hỗ trợ đăng nhập, quản lý hồ sơ, đăng ký/hủy thiết bị, xem thông tin tòa nhà/vị trí liên kết | `P0` | `CONFIRMED` |
| `FR-07` | Mobile App | Hiển thị chi tiết sự kiện khẩn cấp (tòa nhà, tầng, zone, loại sự kiện, thời gian, trạng thái mới nhất) và kích hoạt âm thanh/rung trong giới hạn OS | `P0` | `CONFIRMED` |
| `FR-08` | Mobile App | Quản lý và hiển thị trạng thái quyền thông báo, cảnh báo người dùng nếu tắt quyền thông báo hoặc bật tối ưu pin cản trở push | `P1` | `CONFIRMED` |
| `FR-09` | Mobile App | Xem lịch sử thông báo và tự động đồng bộ lại trạng thái sự kiện mới nhất khi thiết bị có mạng trở lại | `P1` | `CONFIRMED` |
| `FR-10` | Monitoring | Giám sát heartbeat và trạng thái kết nối của các Gateway tích hợp; phát cảnh báo vận hành khi quá ngưỡng mất tín hiệu | `P0` | `CONFIRMED` |
| `FR-11` | Admin Portal | Quản lý tòa nhà, tầng, zone, ánh xạ địa chỉ báo cháy, người dùng, thiết bị, gateway và cấu hình quy tắc thông báo | `P1` | `CONFIRMED` |
| `FR-12` | Audit & History | Lưu trữ lịch sử sự kiện, bản ghi phân phối thông báo và audit log các thay đổi cấu hình | `P0` | `CONFIRMED` |

---

## 6. Yêu cầu phi chức năng (Non-Functional Requirements)

*(Các chỉ tiêu đo lường chi tiết về độ tin cậy, độ trễ và khả năng quan sát được chuẩn hóa cùng kết quả nghiên cứu QA/Database trong `SYSTEM_ARCHITECTURE_OPTIONS.md` và `TECHNICAL_DECISION_REGISTER.md`.)*

| NFR ID | Hạng mục | Yêu cầu cốt lõi | Trạng thái |
|---|---|---|---|
| `NFR-01` | An toàn (Safety) | Cô lập hoàn toàn một chiều/chỉ đọc; lỗi phần mềm hoặc mất Internet không ảnh hưởng hệ thống PCCC gốc | `CONFIRMED` |
| `NFR-02` | Độ trễ (Latency) | Xử lý đầu vào và đẩy tới push provider trong thời gian ngắn có thể đo lường (mục tiêu đề xuất: ingestion + processing + submission tổng < vài giây ở P95; không cam kết thời gian phát của mạng di động/APNs/FCM) | `PROPOSED` |
| `NFR-03` | Khả năng quan sát (Observability) | Phân biệt rõ 4 trạng thái: Backend đã gửi (`SUBMITTED`), Push service chấp nhận (`ACCEPTED`), App trên thiết bị nhận được (`DELIVERED`), Người dùng xác nhận đã xem (`ACKNOWLEDGED`) | `CONFIRMED` |
| `NFR-04` | Sẵn sàng (Availability) | Thiết kế High Availability (Multi-AZ) cho các thành phần xử lý sự kiện trọng yếu; không có điểm lỗi đơn (SPOF) ở tầng Cloud | `PROPOSED` |
| `NFR-05` | Bảo mật (Security) | Xác thực mạnh Gateway (mTLS), mã hóa đường truyền (TLS 1.2+/1.3), mã hóa dữ liệu lưu trữ, chống replay attack và audit log không thể sửa xóa trái phép | `CONFIRMED` |
| `NFR-06` | Khả năng mở rộng | Hỗ trợ mở rộng từ 1 tòa nhà pilot sang nhiều tòa nhà (multi-building / multi-tenant) và nhiều vendor FACP/BMS thông qua lớp adapter chuẩn hóa | `PROPOSED` |
| `NFR-07` | Minh bạch trải nghiệm | Ứng dụng phải hiển thị rõ tuyên bố kênh thông báo bổ trợ và giới hạn âm thanh/rung theo hệ điều hành | `CONFIRMED` |

---

## 7. Quy tắc nghiệp vụ cốt lõi (Business Rules)

| BR ID | Quy tắc nghiệp vụ | Lý do / Cơ sở | Trạng thái |
|---|---|---|---|
| `BR-01` | **Không tự suy đoán cháy thật:** Sự kiện có mã lạ hoặc không ánh xạ được vào đặc tả đã xác thực phải được gán trạng thái `UNKNOWN`, ghi log và cảnh báo đội kỹ thuật/vận hành — **tuyệt đối không** phát thông báo "Cháy thật" tới cư dân | Ràng buộc an toàn bắt buộc #7 | `CONFIRMED` |
| `BR-02` | **Phân tách đối tượng theo loại sự kiện:** `FIRE_ALARM` gửi tới cư dân/nhân viên liên quan + đội vận hành; `FAULT`, `SUPERVISORY`, `GATEWAY_OFFLINE` chỉ gửi tới đội vận hành/kỹ thuật tòa nhà (trừ khi BQL cấu hình khác) | Tránh báo động giả và mỏi cảnh báo (alert fatigue) | `PROPOSED` |
| `BR-03` | **Phân biệt rõ sự kiện `TEST`:** Sự kiện kiểm tra/diễn tập phải có tiền tố/nhãn `[TEST / DIỄN TẬP]` nổi bật và chỉ gửi tới nhóm thử nghiệm hoặc nhóm được cấu hình nhận diễn tập | Ràng buộc an toàn #6 & #8 | `PROPOSED` |
| `BR-04` | **Chống trùng lặp có kiểm soát:** Các tín hiệu lặp lại từ cùng 1 zone/nguồn trong cửa sổ chống lặp được gộp vào cùng sự kiện đang mở (cập nhật bản ghi), không spam push lặp lại liên tục; tuy nhiên nếu cháy lan sang zone/tầng mới thì phải gửi thông báo cập nhật | Chống bão thông báo (alarm storm) | `PROPOSED` |
| `BR-05` | **Hết hạn thông báo cũ (TTL):** Thông báo cháy bị kẹt quá lâu do thiết bị offline khi nhận lại phải hiển thị rõ timestamp phát sinh gốc và trạng thái hiện tại của sự kiện (ví dụ: đã kết thúc/reset) để tránh hiểu nhầm | Tránh hoảng loạn từ thông báo trễ | `PROPOSED` |
| `BR-06` | **Không ghi ngược vào FACP:** Hệ thống phần mềm không có bất kỳ API hay lệnh nào tác động ngược tới tủ báo cháy | Ràng buộc an toàn #3 | `CONFIRMED` |

---

## 8. Kịch bản vận hành chính (Operational Scenarios)

1. **Báo cháy thật tại 1 zone cụ thể:** FACP kích hoạt báo cháy tại Tầng 5 – Zone 02 -> Gateway đọc tín hiệu một chiều và đẩy lên Backend -> Backend xác thực, phân loại `FIRE_ALARM`, lưu DB, đẩy push tới cư dân/nhân viên theo quy tắc tòa nhà và đội PCCC cơ sở -> App hiển thị chi tiết Tầng 5 – Zone 02.
2. **Bão sự kiện (Alarm Storm):** Nhiều đầu báo trong cùng tòa nhà kích hoạt liên tiếp trong vài giây -> Backend xử lý song song có hàng đợi, chống trùng lặp theo từng zone, cập nhật diễn biến mới nhất mà không làm nghẽn hệ thống.
3. **Mất kết nối Internet tại tòa nhà:** Hệ thống báo cháy gốc của tòa nhà vẫn hoạt động hoàn toàn bình thường -> Backend phát hiện mất heartbeat từ Gateway sau ngưỡng cấu hình -> Gửi cảnh báo `GATEWAY_OFFLINE` tới đội vận hành/kỹ thuật -> Khi mạng phục hồi, Gateway đồng bộ lại trạng thái hiện tại.
4. **Cư dân tắt quyền thông báo hoặc bật chế độ Không làm phiền (DND):** App cảnh báo chủ động trong quá trình onboarding và định kỳ khi mở app; Backend ghi nhận lỗi phân phối nếu token không hợp lệ và hiển thị trên Admin Portal cho BQL nắm tình trạng phủ sóng.
5. **Diễn tập PCCC định kỳ:** BQL bật chế độ `TEST` hoặc hệ thống nhận mã sự kiện `TEST` từ nguồn xác thực -> Gửi thông báo có nhãn diễn tập tới đúng nhóm mục tiêu, ghi nhận riêng trong lịch sử.

---

## 9. Ràng buộc & Giả định (Constraints & Assumptions)

### Ràng buộc (`CONFIRMED`)
- Không giả định FACP hỗ trợ tích hợp trực tiếp trước khi khảo sát thực tế.
- Không cam kết âm thanh/rung chắc chắn khi iOS/Android không cho phép.
- Không chọn dịch vụ AWS khi chưa đánh giá nhu cầu thực tế và chi phí vận hành.
- Không bắt đầu viết code cho tới khi các quyết định kiến trúc và tích hợp trọng yếu được phê duyệt.

### Giả định tạm thời (`ASSUMED` – cần xác nhận trong `OPEN_QUESTIONS.md`)
- `ASM-01`: Dự án khởi đầu ở quy mô Pilot (1–3 tòa nhà) trước khi mở rộng nhiều tòa nhà.
- `ASM-02`: Tòa nhà mục tiêu vận hành tại Việt Nam (cần xác nhận để chốt chuẩn PCCC QCVN/TCVN và Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân).
- `ASM-03`: Người dùng cuối sử dụng cả iOS và Android.
- `ASM-04`: Ban quản lý tòa nhà có nhu cầu sử dụng Web Admin Portal để quản lý cấu trúc tòa nhà, người dùng và giám sát trạng thái gateway.

---

## 10. Câu hỏi mở liên quan nghiệp vụ
Toàn bộ các câu hỏi mở ảnh hưởng trực tiếp tới phạm vi, tích hợp và kiến trúc được tổng hợp tập trung tại [OPEN_QUESTIONS.md](./OPEN_QUESTIONS.md).
