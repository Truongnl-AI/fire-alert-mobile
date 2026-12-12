# MẪU BIÊN BẢN XÁC NHẬN KỸ THUẬT & AN TOÀN ĐẤU NỐI HỆ THỐNG PCCC
*(PCCC Contractor Technical & Safety Confirmation Template)*

**Mã tài liệu:** `FAM-SUR-001B`  
**Dự án:** Fire Alert Mobile System (`FAM`) – Phase 0.5 (Site Survey & Pre-Connection Gate)  
**Phạm vi MVP đã phê duyệt (`TDR-001`):** Cảnh báo mức toàn tòa nhà (**Building-level alert**) thông qua tiếp điểm khô cách ly quang/điện học (**Optically Isolated Dry Contact**), trước khi đánh giá mở rộng sang mức Tầng/Khu vực (Floor/Zone).  
**Môi trường Trial/Dev đã phê duyệt:** AWS Singapore (`ap-southeast-1`).  
**Ngày lập biên bản:** `[DD/MM/YYYY]`  
**Số biên bản:** `[FAM-PCCC-XXXX]`

> **LƯU Ý PHÁP LÝ & AN TOÀN BẮT BUỘC (MANDATORY LEGAL & SAFETY NOTICE):**  
> 1. Biên bản này là **điều kiện tiên quyết (mandatory gate)** bắt buộc phải được xem xét và ký xác nhận bởi đủ **03 bên** trước khi thực hiện bất kỳ thao tác đấu nối vật lý nào vào tủ trung tâm báo cháy (FACP) hoặc hạ tầng liên quan.  
> 2. Tài liệu này là **mẫu xác nhận kỹ thuật và phân định trách nhiệm an toàn nội bộ giữa các bên**, **KHÔNG** thay thế văn bản thẩm duyệt thiết kế PCCC, biên bản nghiệm thu PCCC hoặc giấy chứng nhận kiểm định phương tiện PCCC của Cơ quan Cảnh sát PCCC & CNCH và cơ quan nhà nước có thẩm quyền.

---

## THÔNG TIN CÔNG TRÌNH & ĐỐI TƯỢNG ĐẤU NỐI

### A. Thông tin Công trình & Các Bên Tham Gia
| Hạng mục | Thông tin chi tiết (Điền trước khi ký) |
| :--- | :--- |
| **Tên tòa nhà / Công trình** | `[Tên tòa nhà / Khu chung cư / Tòa văn phòng]` |
| **Địa chỉ công trình** | `[Địa chỉ đầy đủ]` |
| **Ban Quản Lý Tòa Nhà (Bên A)** | Đơn vị: `[...]` – Đại diện: `[...]` – Chức vụ: `[...]` – SĐT: `[...]` |
| **Đơn vị Bảo trì PCCC / Hãng FACP (Bên B)** | Đơn vị: `[...]` – Đại diện: `[...]` – Số GCN đủ điều kiện kinh doanh dịch vụ PCCC (nếu có): `[...]` – SĐT: `[...]` |
| **Đại diện Kỹ thuật Dự án `FAM` (Bên C)** | Đơn vị: `[...]` – Đại diện: `[...]` – Chức vụ: `[...]` – SĐT: `[...]` |

### B. Thông tin Tủ Trung tâm Báo cháy (FACP) & Thiết bị Integration Gateway
| Hạng mục | Thông tin kỹ thuật (Điền theo khảo sát thực tế) |
| :--- | :--- |
| **Hãng / Model FACP** | `[Ví dụ: Hochiki / Notifier / Siemens / Bosch / ...]` – Model: `[...]` |
| **Số Serial / Vị trí đặt FACP** | Serial: `[...]` – Vị trí: `[Phòng trực PCCC tầng ...]` |
| **Cổng đầu ra dự kiến đấu nối (MVP)** | `[ ]` Auxiliary Fire Alarm Dry Contact (NO/NC) – Chân đấu: `[Terminal ...]`<br>`[ ]` Auxiliary Fault/Trouble Dry Contact *(tùy chọn)* – Chân đấu: `[Terminal ...]` |
| **Thiết bị Integration Gateway (`FAM`)** | Model: `[...]` – Device ID / Serial: `[...]` – Vị trí lắp tủ riêng: `[...]` |

---

## 1. TUYÊN BỐ PHẠM VI & RANH GIỚI AN TOÀN BẮT BUỘC

Các bên cùng thống nhất và xác nhận tuân thủ tuyệt đối 04 nguyên tắc an toàn sau đây:

1. **Vai trò Kênh Thông báo Bổ trợ (Supplementary Notification Channel Only):**
   - Hệ thống `Fire Alert Mobile` (`FAM`) chỉ là **kênh thông báo di động bổ trợ** giúp cư dân, nhân viên và Ban Quản Lý tiếp nhận thông tin cảnh báo nhanh hơn trên điện thoại.
   - Hệ thống `FAM` **tuyệt đối không thay thế** hệ thống báo cháy tự động, đầu báo khói/nhiệt, nút nhấn khẩn cấp, chuông/còi/đèn báo động, hệ thống âm thanh sơ tán (PA/VA) đã được kiểm định, và **không thay thế** thiết bị truyền tin báo sự cố PCCC kết nối tới cơ quan Cảnh sát PCCC.
2. **Nguyên tắc Đọc Một Chiều / Chỉ Đọc (Strictly One-Way / Read-Only):**
   - Toàn bộ tín hiệu lấy từ FACP sang Integration Gateway chỉ đi theo **01 chiều duy nhất (FACP → Gateway)** thông qua tiếp điểm khô có cách ly quang/điện học (**Galvanic / Optical Isolation**).
   - **Cấm tuyệt đối** mọi cơ chế, đường dây hoặc lệnh điều khiển ngược từ Mobile App, Admin Portal, Cloud Backend hoặc Integration Gateway gửi về FACP (bao gồm nhưng không giới hạn: `RESET`, `SILENCE`, `ACKNOWLEDGE`, `BYPASS`, `DISABLE ZONE`, kích hoạt relay ngược).
3. **Độc lập Lỗi (Fail-Safe Independence):**
   - Mọi sự cố xảy ra ở phía hệ thống `FAM` — bao gồm mất điện Gateway, hư hỏng phần cứng Gateway, mất kết nối Internet tòa nhà, gián đoạn Cloud Backend (AWS), hoặc sự cố an ninh mạng — **tuyệt đối không được** làm treo, tắt nguồn, báo lỗi mạch báo cháy chính, hay ảnh hưởng đến khả năng hoạt động bình thường của FACP.
4. **Xử lý Sự kiện Không Xác định (`UNKNOWN_EVENT`):**
   - Hệ thống `FAM` **tuyệt đối không tự động phân loại** các tín hiệu bất thường, lỗi đứt dây cảm biến/kết nối Gateway, mất nguồn Gateway hoặc trạng thái chưa xác định thành cảnh báo cháy đã xác nhận (`CONFIRMED_FIRE`) gửi tới cư dân. Các sự kiện này chỉ được gửi tới kênh cảnh báo kỹ thuật cho đội vận hành.

---

## 2. BẢNG KIỂM AN TOÀN ĐIỆN HỌC, ĐẤU NỐI & BẢO VỆ VẬT LÝ / MẠNG OT-IT

*Hướng dẫn: Đánh dấu `[X]` vào cột tương ứng sau khi kiểm tra thiết kế/hiện trường. Mọi hạng mục đánh dấu **(Bắt buộc – P0)** phải đạt trạng thái **Đạt** trước khi cho phép đấu nối chính thức.*

### 2.1. An toàn Điện học & Đấu nối (Electrical & Isolation Safety)
| Mã | Hạng mục kiểm tra | Mức độ | Đạt | Không đạt | N/A | Ghi chú / Bằng chứng đo kiểm |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **EL-01** | Chỉ đấu nối vào tiếp điểm khô phụ trợ (Auxiliary Dry Contact) do Đơn vị PCCC/hãng FACP chỉ định; **không** đấu vào mạch loop đầu báo hoặc mạch chuông/còi (NAC). | **P0** | `[ ]` | `[ ]` | `[ ]` | Chân terminal: `[...]` |
| **EL-02** | Đã lắp đặt mạch **cách ly quang (Opto-Isolator)** hoặc **relay trung gian cách ly điện học (Galvanic Isolation)** đạt chuẩn công nghiệp giữa FACP và đầu vào Gateway. | **P0** | `[ ]` | `[ ]` | `[ ]` | Model module cách ly: `[...]` |
| **EL-03** | Có **cầu chì bảo vệ dòng (inline fuse)** / chống xung áp phù hợp; dây tín hiệu đi gọn trong ống gen/máng riêng và có nhãn đánh dấu 2 đầu. | **P0** | `[ ]` | `[ ]` | `[ ]` | Giá trị cầu chì: `[...]` |
| **EL-04** | **Nguồn điện độc lập:** Gateway sử dụng nguồn điện riêng (có UPS/ắc-quy dự phòng riêng); **tuyệt đối không** lấy nguồn từ ắc-quy dự phòng hoặc bộ nguồn (PSU) của FACP. | **P0** | `[ ]` | `[ ]` | `[ ]` | Nguồn cấp: `[...]` |
| **EL-05** | Đã xác nhận có cầu đấu cách ly nhanh (disconnect terminal block) và CB nguồn riêng cho Gateway để ngắt cô lập an toàn không ảnh hưởng FACP. | **P0** | `[ ]` | `[ ]` | `[ ]` | Vị trí CB/Terminal: `[...]` |

### 2.2. An toàn Vật lý & Mạng OT-IT (Physical & OT-IT Network Security)
| Mã | Hạng mục kiểm tra | Mức độ | Đạt | Không đạt | N/A | Ghi chú / Xác minh |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **PH-01** | Gateway đặt trong **tủ kỹ thuật riêng có khóa cơ**, bố trí tại phòng trực PCCC hoặc khu vực kỹ thuật có kiểm soát ra vào. | **P0** | `[ ]` | `[ ]` | `[ ]` | Vị trí tủ: `[...]` |
| **PH-02** | Tủ Gateway có trang bị **công tắc chống cạy mở (Tamper Switch)** kết nối về đầu vào giám sát của Gateway để cảnh báo mở tủ trái phép. | **P1** | `[ ]` | `[ ]` | `[ ]` | `[ ]` Có lắp / `[ ]` Chưa lắp (lý do: `[...]`) |
| **PH-03** | Đã dán nhãn cảnh báo ngoài tủ: *"Thiết bị kênh thông báo bổ trợ FAM – Chỉ đọc 1 chiều – Không thay thế FACP"* và niêm phong/vô hiệu hóa các cổng debug vật lý (USB/Console). | **P0** | `[ ]` | `[ ]` | `[ ]` | |
| **NW-01** | Gateway kết nối trên **VLAN riêng biệt**, cách ly hoàn toàn khỏi mạng văn phòng/cư dân và không nối vào mạng điều khiển OT trọng yếu của tòa nhà. | **P0** | `[ ]` | `[ ]` | `[ ]` | VLAN ID: `[...]` |
| **NW-02** | Quy tắc Firewall: **Chỉ mở chiều Outbound** (`TLS 1.3 / mTLS`, port `443` hoặc `8883` tới Cloud Endpoint tại AWS `ap-southeast-1` cho Trial/Dev); **đóng 100% chiều Inbound** (cấm SSH/HTTP/Telnet từ ngoài vào). | **P0** | `[ ]` | `[ ]` | `[ ]` | Endpoint whitelist: `[...]` |
| **NW-03** | Gateway sử dụng chứng chỉ định danh riêng (**per-device X.509 mTLS**) và cấu hình đường truyền dự phòng (**4G/5G SIM failover**) nếu có sóng tại phòng trực. | **P1** | `[ ]` | `[ ]` | `[ ]` | Tín hiệu 4G/5G: `[Tốt / Cần ăng-ten ngoài]` |

---

## 3. CAM KẾT VỀ BẢO HÀNH THIẾT BỊ & KHÔNG ẢNH HƯỞNG NGHIỆM THU / KIỂM ĐỊNH PCCC

Trên cơ sở kiểm tra hồ sơ kỹ thuật và hiện trạng tủ trung tâm báo cháy tại công trình, **Đơn vị Bảo trì PCCC / Đại diện Hãng FACP (Bên B)** xác nhận:

1. **Tuân thủ hướng dẫn kỹ thuật của hãng FACP:**  
   Phương án lấy tín hiệu một chiều từ tiếp điểm khô phụ trợ (Auxiliary Dry Contact) qua mạch cách ly quang/điện học và nguồn cấp độc lập theo Mục 1 và Mục 2 là phù hợp với tài liệu kỹ thuật của hãng sản xuất FACP `[Điền tên hãng/model]`.
2. **Không làm mất hiệu lực bảo hành thiết bị:**  
   Việc đấu nối theo đúng Bảng kiểm tại Mục 2 **không** vi phạm điều kiện bảo hành/bảo trì của tủ FACP và hệ thống báo cháy hiện hữu (với điều kiện thao tác đấu nối trực tiếp tại chân terminal của FACP do kỹ thuật viên của Bên B thực hiện hoặc giám sát trực tiếp).
3. **Không làm ảnh hưởng nghiệm thu / kiểm định PCCC hiện hành:**  
   Trong phạm vi đánh giá kỹ thuật của Bên B (tham chiếu các yêu cầu kỹ thuật của **QCVN 06/BXD**, **TCVN 5738**, **TCVN 3890**), phương án đấu nối chỉ đọc có cách ly quang này không làm thay đổi thiết kế hệ thống báo cháy tự động đã nghiệm thu và không làm suy giảm tính năng an toàn của hệ thống PCCC chính.
   - *Tình trạng yêu cầu thông báo/thẩm định bổ sung với cơ quan chức năng (Bên A & Bên B chọn một):*  
     `[ ]` Không cần thủ tục thẩm duyệt bổ sung vì sử dụng cổng đầu ra phụ trợ tiêu chuẩn có sẵn của FACP.  
     `[ ]` Cần thông báo/xác nhận bổ sung với cơ quan Cảnh sát PCCC hoặc chủ đầu tư trước khi vận hành chính thức *(ghi rõ yêu cầu tại đây: `[...]`)*.

> **Xác nhận về thẩm quyền:** Các bên hiểu rõ rằng thẩm quyền thẩm duyệt, kiểm định và kết luận pháp lý về PCCC thuộc về Cơ quan Cảnh sát PCCC & CNCH và các cơ quan quản lý nhà nước có thẩm quyền. Biên bản này xác nhận sự thống nhất về mặt kỹ thuật, bảo hành và an toàn thi công giữa 03 bên liên quan.

---

## 4. QUY TRÌNH PHỐI HỢP THỬ NGHIỆM, BẢO TRÌ & CÔ LẬP NHANH

### 4.1. Phối hợp Bảo trì / Kiểm định / Diễn tập FACP (Phòng ngừa Báo cháy Giả)
- **Bảo trì/diễn tập theo kế hoạch:** Bên A hoặc Bên B thông báo trước tối thiểu **`[24 giờ]`** cho đầu mối vận hành `FAM` (Bên C) kèm khung giờ và phạm vi thử nghiệm.
- **Bảo trì/sửa chữa đột xuất:** Thông báo qua điện thoại khẩn cấp trước tối thiểu **`[30 phút]`** trước khi tác động kích hoạt thử tín hiệu báo cháy trên FACP.
- **Kích hoạt Maintenance / Test Mode:** Đầu mối có thẩm quyền bật chế độ `Maintenance / Test Mode` (yêu cầu xác thực MFA, gắn thời gian tự động hết hạn **Auto-Expiry TTL tối đa 2–4 giờ**). Trong thời gian này, tín hiệu thử nghiệm chỉ ghi nhận trên kênh kiểm thử/vận hành và **không** phát cảnh báo cháy khẩn cấp tới cư dân đại trà.
- **Kết thúc bảo trì:** Bên B xác nhận FACP đã trở về trạng thái `NORMAL` (không còn tín hiệu Fire/Alarm treo) trước khi Bên C tắt `Maintenance / Test Mode`.

### 4.2. Kịch bản Nghiệm thu An toàn tại Hiện trường (Site Acceptance Test – SAT)
Trước khi chuyển sang vận hành thử nghiệm, 03 bên phối hợp thực hiện đủ 04 bài kiểm tra (trong trạng thái `Test Mode`):
1. `[ ]` **Test tín hiệu cháy (Dry Contact Close/Open):** Kích hoạt tiếp điểm báo cháy thử nghiệm → Hệ thống `FAM` nhận đúng sự kiện `CONFIRMED_FIRE` (gắn nhãn `[TEST]`) trong thời gian mục tiêu; không phát cho cư dân.
2. `[ ]` **Test cô lập nguồn Gateway (Fail-Safe Power Cut):** Ngắt CB nguồn riêng của Gateway → Xác nhận FACP hoạt động bình thường 100%, không báo lỗi; Cloud `FAM` phát cảnh báo kỹ thuật `GATEWAY_OFFLINE` sau chu kỳ Heartbeat.
3. `[ ]` **Test mất mạng WAN:** Rút dây mạng LAN của Gateway → Xác nhận FACP không bị ảnh hưởng; Gateway chuyển mạch 4G/5G (nếu có) hoặc Cloud báo `GATEWAY_OFFLINE`.
4. `[ ]` **Test sự kiện kỹ thuật / mở tủ (Unknown/Fault/Tamper):** Mở cửa tủ Gateway (nếu có Tamper Switch) hoặc ngắt dây cảm biến phụ → Xác nhận hệ thống chỉ phát cảnh báo kỹ thuật cho Operator, **tuyệt đối không** phát báo cháy giả.

### 4.3. Quy trình Cô lập / Ngắt kết nối Nhanh (Emergency Isolation SOP)
Khi phát hiện Gateway hoạt động bất thường, phát báo động giả hoặc có dấu hiệu xâm nhập:
1. **Cô lập Logic (`< 5 giây`):** Bên C (hoặc Quản trị viên có thẩm quyền) kích hoạt **Gateway Kill-Switch** (thu hồi chứng chỉ mTLS trên Cloud) và phối hợp Bên A phát thông báo đính chính (`FALSE_ALARM_NOTICE` / `ALL_CLEAR`, yêu cầu MFA) nếu đã phát nhầm thông báo.
2. **Cô lập Vật lý (`< 2 phút`):** Kỹ thuật tòa nhà (Bên A) hoặc Bên B mở tủ Gateway, **ngắt CB nguồn riêng của Gateway** và **mở cầu đấu cách ly (disconnect terminal block)** phía Gateway. Thao tác này không làm gián đoạn hoạt động của FACP.

### 4.4. Danh bạ Đầu mối Phối hợp Khẩn cấp 24/7
| Vai trò | Họ và tên | Chức vụ / Đơn vị | Số điện thoại 24/7 | Email / Kênh liên hệ |
| :--- | :--- | :--- | :--- | :--- |
| **Đầu mối Ban Quản Lý (Bên A)** | `[...]` | `[...]` | `[...]` | `[...]` |
| **Đầu mối Bảo trì PCCC (Bên B)** | `[...]` | `[...]` | `[...]` | `[...]` |
| **Đầu mối Kỹ thuật `FAM` (Bên C)** | `[...]` | `[...]` | `[...]` | `[...]` |

---

## 5. XÁC NHẬN & KÝ TÊN CỦA 03 BÊN (THREE-PARTY SIGN-OFF)

Ba bên xác nhận đã đọc, kiểm tra thực tế và thống nhất toàn bộ các nguyên tắc an toàn, bảng kiểm kỹ thuật, cam kết bảo hành và quy trình phối hợp trong biên bản này. Biên bản được lập thành **03 bản gốc** có giá trị như nhau, mỗi bên giữ **01 bản**.

| ĐẠI DIỆN BAN QUẢN LÝ TÒA NHÀ (BÊN A) | ĐẠI DIỆN ĐƠN VỊ BẢO TRÌ PCCC / HÃNG FACP (BÊN B) | ĐẠI DIỆN KỸ THUẬT DỰ ÁN `FAM` (BÊN C) |
| :---: | :---: | :---: |
| *(Ký, ghi rõ họ tên & đóng dấu)* | *(Ký, ghi rõ họ tên & đóng dấu)* | *(Ký, ghi rõ họ tên & đóng dấu)* |
| <br><br><br><br> | <br><br><br><br> | <br><br><br><br> |
| **Họ và tên:** `..............................` | **Họ và tên:** `..............................` | **Họ và tên:** `..............................` |
| **Chức vụ:** `................................` | **Chức vụ:** `................................` | **Chức vụ:** `................................` |
| **Ngày ký:** `.... / .... / 20....` | **Chứng chỉ PCCC (nếu có):** `.............`<br>**Ngày ký:** `.... / .... / 20....` | **Ngày ký:** `.... / .... / 20....` |
