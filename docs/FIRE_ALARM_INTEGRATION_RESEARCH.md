# Nghiên cứu Khả thi Kỹ thuật: Lớp Tích hợp Hệ thống Báo cháy (Fire Alarm Integration Layer)

- **Mã tài liệu:** `FAM-INT-001` (Task 6.2 – Fire Alarm Integration Research)
- **Dự án:** Fire Alert Mobile System (`FAM`)
- **Phiên bản:** `0.1-DRAFT` (Phase 0 – Technical Research)
- **Người thực hiện:** Backend Engineer (`UADF-BE-001`)
- **Trạng thái:** `PROPOSED` (Chờ khảo sát thực địa tòa nhà & thẩm định của Technical Lead / Security / Stakeholder)

> **Cảnh báo An toàn Bắt buộc (`CONFIRMED` – Quy tắc bất biến của dự án):**
> 1. Ứng dụng di động và toàn bộ lớp tích hợp này chỉ là **kênh thông báo bổ trợ (supplementary notification channel)**, tuyệt đối **không thay thế** và **không được phép can thiệp** vào hệ thống báo cháy, phát hiện cháy, còi/đèn báo động hoặc điều khiển sơ tán đã được kiểm định (certified fire alarm system / FACP).
> 2. Mọi kết nối tới tủ trung tâm báo cháy (FACP) hoặc hệ thống quản lý tòa nhà (BMS) phải tuân thủ nguyên tắc **chỉ đọc / một chiều (one-way / read-only isolation)**. Sự cố mất Internet, lỗi Backend, lỗi Gateway hoặc tấn công mạng **tuyệt đối không được làm gián đoạn, vô hiệu hóa, tắt tiếng (silence) hoặc đặt lại (reset)** hệ thống báo cháy.
> 3. **Không bao giờ tự động phân loại** sự kiện không xác định (`UNKNOWN_EVENT`) hoặc dữ liệu lỗi là báo cháy xác nhận (`FIRE_ALARM`).

---

## Quy ước Nhãn Trạng thái Thông tin

Để đảm bảo tính minh bạch và không suy diễn kỹ thuật, tài liệu sử dụng nghiêm ngặt 4 nhãn sau:

| Nhãn | Ý nghĩa |
|---|---|
| `CONFIRMED / VERIFIED` | Sự thật đã được xác nhận từ yêu cầu dự án, nguyên tắc an toàn bắt buộc hoặc tài liệu chính thức của dự án. |
| `ASSUMED` | Giả định kỹ thuật hoặc mẫu hình phổ biến trong ngành (industry pattern) chưa được xác minh trên thiết bị thực tế của tòa nhà mục tiêu. |
| `PROPOSED` | Kiến nghị kiến trúc, phương án thiết kế hoặc lộ trình đề xuất cho dự án `FAM` (chưa được phê duyệt chính thức). |
| `UNKNOWN` | Thông tin thực địa của tòa nhà mục tiêu chưa có dữ liệu (cần khảo sát thực địa – Site Survey). |

---

## 1. Bối cảnh & Mục tiêu Nghiên cứu

- **Hiện trạng thông tin tòa nhà (`UNKNOWN`):** Tại thời điểm Phase 0, dự án **chưa có thông tin xác nhận** về hãng sản xuất, model tủ trung tâm báo cháy (FACP – Fire Alarm Control Panel), cấu hình BMS hiện hữu, chính sách bảo hành/bảo trì PCCC, cũng như hạ tầng mạng tại phòng trực PCCC của tòa nhà mục tiêu.
- **Mục tiêu nghiên cứu (`CONFIRMED`):**
  1. Đánh giá và so sánh 3 hướng tích hợp chính: **Direct FACP**, **BMS Integration**, và **Independent Gateway**.
  2. Phân tích các giao diện vật lý và giao thức truyền thông khả dụng mà **không bịa đặt** khả năng hỗ trợ của từng hãng.
  3. Xác định cơ chế truyền nhận sự kiện, phân loại sự kiện (Event Taxonomy), quy tắc an toàn, chi phí/độ phức tạp tương đối và yêu cầu bảo mật OT/IT.
  4. Đề xuất lộ trình tích hợp theo giai đoạn (`PROPOSED`), bộ câu hỏi khảo sát thực địa và các rủi ro trọng yếu cho Risk Register.

---

## 2. So sánh 3 Hướng Tích hợp (Integration Approaches)

### 2.1. Hướng 1: Tích hợp Trực tiếp vào Tủ Trung tâm Báo cháy (Direct FACP Integration)

- **Mô tả (`ASSUMED`):** Backend hoặc một phần mềm trung gian kết nối trực tiếp vào cổng truyền thông chính thức của FACP thông qua card mở rộng mạng/serial, High-Level Interface (HLI), hoặc SDK/API độc quyền của hãng FACP.
- **Ưu điểm tiềm năng (`ASSUMED`):**
  - Độ trễ thấp nhất (gần như tức thời khi tủ phát sinh sự kiện).
  - Có khả năng lấy dữ liệu chi tiết cao nhất (addressable point: địa chỉ đầu báo, zone, tầng, loại sự kiện chi tiết) *nếu* tủ là hệ địa chỉ (addressable FACP) và giao thức/card hỗ trợ.
- **Nhược điểm & Rủi ro lớn (`CONFIRMED` nguyên lý an toàn / `ASSUMED` thực tế triển khai):**
  - **Rủi ro chứng nhận & bảo hành PCCC:** Can thiệp vào cấu hình hoặc phần cứng tủ FACP có thể vi phạm quy định kiểm định PCCC, làm mất hiệu lực bảo hành hoặc bị nhà thầu bảo trì PCCC từ chối trách nhiệm.
  - **Phụ thuộc chặt vào hãng (Vendor Lock-in):** Giao thức thường độc quyền, yêu cầu mua license/card HLI đắt đỏ và cần kỹ sư được hãng ủy quyền cấu hình.
  - **Rủi ro an toàn OT:** Nếu giao tiếp hai chiều (bidirectional) hoặc cấu hình sai, lỗi phần mềm có thể gây treo cổng truyền thông hoặc phát sinh lỗi Trouble trên FACP.
  - **Khả năng mở rộng đa tòa nhà kém:** Mỗi tòa nhà dùng hãng/model FACP khác nhau sẽ đòi hỏi phát triển/duy trì connector riêng.

### 2.2. Hướng 2: Tích hợp qua Hệ thống Quản lý Tòa nhà (BMS Integration)

- **Mô tả (`ASSUMED`):** Tận dụng kết nối hiện có giữa FACP và BMS (Building Management System), sau đó hệ thống `FAM` đọc sự kiện báo cháy từ BMS (thường qua BACnet/IP, Modbus TCP, OPC-UA hoặc API/Webhook của BMS) theo chế độ chỉ đọc (read-only).
- **Ưu điểm tiềm năng (`ASSUMED`):**
  - Không phải đấu nối vật lý trực tiếp vào tủ FACP (giảm rủi ro tác động vào phần cứng PCCC nếu FACP đã tích hợp sẵn với BMS).
  - Có thể thu được dữ liệu đã chuẩn hóa ở mức Zone/Tầng và ngữ cảnh tòa nhà từ BMS.
- **Nhược điểm & Rủi ro (`ASSUMED`):**
  - **Không phải tòa nhà nào cũng có BMS** hoặc BMS có thể không được kết nối với FACP (`UNKNOWN` cho tòa nhà hiện tại).
  - **Thêm điểm lỗi đơn (Single Point of Failure – SPOF) & Độ trễ tăng:** Sự kiện phải đi qua `FACP -> BMS -> Connector -> Backend`. Nếu BMS bảo trì, treo phần mềm hoặc bị quá tải polling HVAC/điện nhẹ, sự kiện báo cháy có thể bị chậm hoặc mất.
  - **Rủi ro cấu hình điểm dữ liệu (Point Mapping):** Bản đồ điểm (point mapping) trên BMS đôi khi lỗi thời so với thực tế FACP sau khi bảo trì PCCC.
  - **Rào cản phối hợp đa bên:** Phải làm việc thêm với nhà thầu BMS và đội vận hành IT/OT của BMS.

### 2.3. Hướng 3: Tích hợp qua Gateway Độc lập Chỉ đọc (Independent Read-Only Gateway)

- **Mô tả (`PROPOSED`):** Đặt một thiết bị Gateway công nghiệp (Industrial Edge Gateway / Din-rail IPC / certified I/O module) độc lập tại phòng trực PCCC hoặc phòng kỹ thuật, đọc tín hiệu **một chiều (read-only)** từ các ngõ ra được phép của FACP (ví dụ: Dry Contact / Relay outputs cho Alarm, Fault, Supervisory; hoặc cổng máy in nối tiếp Serial/Printer Port; hoặc cổng giao thức read-only tách biệt) và đẩy sự kiện ra ngoài (outbound-only) qua kết nối bảo mật tới Backend.
- **Ưu điểm (`PROPOSED` / `ASSUMED`):**
  - **Cô lập an toàn cao nhất (Physical / Electrical Isolation):** Đặc biệt với Dry Contact / Relay (có cách ly quang – opto-isolation), không có đường truyền lệnh ngược về FACP; mất điện Gateway, mất Internet hay lỗi Backend hoàn toàn không ảnh hưởng hoạt động của FACP.
  - **Độc lập với hãng FACP (Vendor-agnostic ở mức cơ bản):** Hầu hết các tủ FACP đạt chuẩn đều có tiếp điểm khô (Dry Contact / Relay) tối thiểu cho Báo cháy chung (General Fire Alarm) và Lỗi chung (General Fault/Trouble) (`ASSUMED` – cần xác minh trên tủ thực tế).
  - **Hỗ trợ Store-and-Forward & Heartbeat chủ động:** Gateway có thể lưu đệm sự kiện cục bộ, gửi nhịp tim (heartbeat) liên tục và hỗ trợ đường truyền dự phòng (Ethernet + 4G/LTE).
  - **Dễ chuẩn hóa cho nhiều tòa nhà:** Chuẩn hóa giao thức từ Gateway lên Backend (JSON/HTTPS hoặc MQTT over mTLS), chỉ thay đổi lớp adapter đầu vào tại hiện trường.
- **Nhược điểm & Hạn chế (`ASSUMED`):**
  - **Giới hạn độ chi tiết nếu chỉ dùng Dry Contact:** Tiếp điểm khô chung chỉ cho biết có cháy / lỗi / giám sát (building-level hoặc zone-level theo số relay có sẵn), **không** cho biết chính xác mã đầu báo (addressable detector ID) trừ khi kết hợp thêm đọc Serial/Printer port hoặc Protocol Gateway (BACnet/Modbus).
  - **Cần cấp nguồn dự phòng (UPS) & bảo trì phần cứng Gateway:** Phải giám sát sức khỏe phần cứng, cập nhật firmware an toàn và bảo vệ vật lý thiết bị tại hiện trường.

### 2.4. Bảng So sánh Tổng hợp 3 Hướng Tích hợp

| Tiêu chí đánh giá | 1. Direct FACP Integration | 2. BMS Integration | 3. Independent Read-Only Gateway (`PROPOSED`) |
|---|---|---|---|
| **Mức độ cô lập an toàn với FACP** | Thấp – Trung bình (rủi ro cao nếu 2 chiều) | Trung bình – Cao (gián tiếp qua BMS) | **Rất cao** (cách ly điện / một chiều vật lý với Dry Contact; read-only với Serial/Protocol) |
| **Ảnh hưởng bảo hành / kiểm định PCCC** | **Cao** (cần hãng & đơn vị kiểm định duyệt) | Thấp (nếu BMS đã kết nối sẵn) | **Thấp** (nếu đấu nối vào tiếp điểm phụ/cổng máy in đúng chuẩn bởi nhà thầu PCCC) |
| **Độ chi tiết sự kiện (Granularity)** | Cao nhất (tới từng đầu báo – nếu addressable) | Trung bình – Cao (Zone/Tầng tùy BMS) | Cơ bản (Dry Contact: Alarm/Fault/Supv) đến Cao (nếu bổ sung Serial/BACnet/Modbus read-only) |
| **Độ trễ truyền sự kiện (Latency)** | Rất thấp (`ASSUMED`: < 1–2s) | Trung bình – Biến động (`ASSUMED`: 2–15s tùy chu kỳ poll BMS) | Thấp (`ASSUMED`: < 1–3s với push/interrupt) |
| **Điểm lỗi phụ thuộc (Dependencies)** | FACP + HLI/SDK + Network | FACP + **BMS** + Connector + Network | FACP + Gateway (có UPS & dual-WAN) + Network |
| **Tính khả chuyển giữa nhiều tòa nhà** | Kém (phụ thuộc từng hãng/model) | Trung bình (phụ thuộc BMS hiện hữu) | **Cao** (chuẩn hóa mô hình Edge-to-Cloud) |
| **Độ phức tạp triển khai ban đầu** | Cao | Trung bình – Cao | **Thấp – Trung bình** (giai đoạn Dry Contact) |
| **Khả năng áp dụng ngay khi chưa rõ hạ tầng** | Không khuyến nghị | Phụ thuộc tòa nhà có BMS hay không (`UNKNOWN`) | **Phù hợp nhất làm phương án nền tảng (baseline)** |

---

## 3. Đánh giá Giao diện Truyền thông & Giao thức (Interfaces & Protocols)

> **Lưu ý quan trọng (`CONFIRMED`):** Khả năng hỗ trợ bất kỳ giao diện hay giao thức nào dưới đây **phụ thuộc hoàn toàn vào hãng sản xuất, model cụ thể, phiên bản firmware, card mở rộng (expansion cards) đã lắp đặt và license bản quyền** của tủ FACP hoặc BMS tại tòa nhà mục tiêu. Trạng thái hỗ trợ thực tế tại tòa nhà hiện là **`UNKNOWN`** cho đến khi khảo sát thực địa.

| Giao diện / Giao thức | Bản chất & Cách hoạt động (`ASSUMED` phổ biến ngành) | Độ chi tiết dữ liệu | Tính an toàn một chiều (Read-Only) | Hạn chế & Điều kiện cần xác minh (`UNKNOWN`) |
|---|---|---|---|---|
| **Dry Contact / Relay Outputs** (NO/NC) | Tiếp điểm khô vật lý đóng/mở khi tủ chuyển trạng thái (Fire Alarm, Fault/Trouble, Supervisory). Đọc qua module Digital Input (DI) cách ly quang. | Thấp (chỉ trạng thái nhị phân theo từng relay; mở rộng được nếu tủ có bảng relay theo Zone). | **Cao nhất** (cách ly điện hoàn toàn, không thể gửi lệnh ngược về FACP). | Cần xác nhận tủ còn tiếp điểm khô dự phòng (auxiliary relays) hay không, trạng thái thường đóng (NC – fail-safe) hay thường mở (NO). |
| **RS-232 / RS-485 / Printer Port** (Serial ASCII stream) | Nhiều tủ FACP có cổng nối tiếp xuất dòng văn bản sự kiện (event log) ra máy in kim/nhiệt theo thời gian thực. | **Cao** (thường có timestamp, loại sự kiện, loop, địa chỉ thiết bị, mô tả zone/tầng). | **Cao** nếu dùng cáp/bộ chuyển đổi chỉ nhận (RX-only / hardware unidirectional adapter) không nối dây TX. | Định dạng chuỗi ASCII khác nhau theo từng hãng/ngôn ngữ/firmware; dễ vỡ parser nếu kỹ thuật viên đổi cấu hình ngôn ngữ tủ; cần kiểm tra tủ có bật giám sát lỗi cổng máy in (printer supervision) hay không. |
| **Modbus RTU (RS-485) / Modbus TCP** | Giao thức công nghiệp dạng Master/Slave (Client/Server) đọc các thanh ghi (coils/registers) chứa trạng thái điểm/zone. | Trung bình – Cao (tùy bảng ánh xạ thanh ghi – register map của card giao tiếp). | Trung bình (cần cấu hình chỉ đọc – Read-only function codes ở cấp card/firewall; bản thân giao thức hỗ trợ ghi). | Thường yêu cầu card mở rộng/gateway chuyên dụng của hãng FACP hoặc thông qua BMS; dựa trên cơ chế polling (cần tinh chỉnh chu kỳ poll); Modbus TCP nguyên bản **không có mã hóa TLS/xác thực**. |
| **BACnet/IP & BACnet MS/TP** | Giao thức tiêu chuẩn tự động hóa tòa nhà (BMS), hỗ trợ đọc đối tượng (objects/properties) và đăng ký thay đổi giá trị (COV – Change of Value). | Cao (Zone, trạng thái báo cháy, lỗi, giám sát, mô tả điểm). | Trung bình (phải khóa quyền ghi ở phía FACP/BMS gateway và tường lửa). | Yêu cầu license/card BACnet trên FACP hoặc qua BMS; BACnet/IP truyền thống thiếu bảo mật mạnh (BACnet/SC mới có TLS nhưng chưa phổ biến rộng ở hệ thống cũ). |
| **OPC-UA** | Giao thức công nghiệp hiện đại hỗ trợ mô hình dữ liệu có cấu trúc, cơ chế Subscription (push) và bảo mật tích hợp (TLS, X.509). | Cao. | Cao (phân quyền chỉ đọc theo Role/Node trên OPC-UA Server). | Hiếm khi có sẵn trực tiếp trên tủ FACP; thường chỉ tồn tại ở tầng BMS hoặc SCADA/Integration Server. |
| **Proprietary Vendor SDK / API / HLI** | Giao diện mức cao (High-Level Interface) hoặc REST/WebSocket/TCP SDK do chính hãng FACP/BMS cung cấp. | Rất cao (đầy đủ thông tin thiết bị, trạng thái hệ thống). | Phụ thuộc phân quyền API/license của hãng. | Chi phí bản quyền cao, quy trình cấp phép/NDA phức tạp, phụ thuộc nhà sản xuất (vendor lock-in). |

---

## 4. Khả năng Tương thích theo Hãng FACP (Vendor Compatibility Considerations)

> **Tuyên bố miễn trừ & Nhãn trạng thái (`ASSUMED` – Industry Pattern / `UNKNOWN` cho tòa nhà mục tiêu):**
> Danh sách dưới đây chỉ phản ánh **mẫu hình phổ biến trong ngành báo cháy doanh nghiệp** nhằm giúp đội dự án chuẩn bị câu hỏi khảo sát. **Không có hãng hoặc model nào dưới đây được xác nhận là đang lắp đặt tại tòa nhà mục tiêu**, và **không được phép mặc định** một tính năng/giao thức nào đó tồn tại nếu chưa kiểm tra datasheet đúng model + kiểm tra thực tế trên tủ.

| Nhóm hãng FACP phổ biến (`ASSUMED` – Tham khảo ngành) | Dòng sản phẩm thường gặp trên thị trường (Ví dụ tham khảo) | Mẫu hình tích hợp thường gặp trong thực tế (`ASSUMED`, cần xác minh từng model) | Lưu ý kỹ thuật khi khảo sát (`UNKNOWN`) |
|---|---|---|---|
| **Notifier (Honeywell)** | NFS2-3030, NFS2-640, NFN network | Tiếp điểm khô (relay); cổng máy in/CRT nối tiếp; gateway tích hợp BMS (BACnet/Modbus) qua module chuyên dụng của hãng. | Kiểm tra có sẵn NFN gateway hay không; chính sách license của đại lý ủy quyền Honeywell. |
| **Simplex (Johnson Controls)** | 4100ES, 4010ES, 4007ES | Tiếp điểm khô; cổng RS-232; giao tiếp BACnet/Modbus thường thông qua card/gateway tích hợp riêng của Simplex/JCI. | Hệ thống Simplex thường có quy trình cấu hình/bảo mật chặt bởi đại lý ủy quyền; tránh mọi can thiệp không có văn bản xác nhận. |
| **Siemens** | Cerberus PRO, Sinteso | Tiếp điểm khô; giao tiếp BACnet/Modbus/OPC thường qua module hoặc trạm quản lý trung tâm (Desigo/MM8000). | Kiểm tra phiên bản hệ thống và xem tòa nhà có sẵn trạm quản lý trung tâm hay chỉ có tủ độc lập. |
| **Bosch** | AVENAR, FPA-5000 / FPA-1200 | Tiếp điểm khô; giao diện OPC / BACnet / Modbus hoặc FSM tùy cấu hình module và license. | Xác minh license tích hợp bên thứ 3 trên tủ hoặc phần mềm quản lý đi kèm. |
| **Hochiki / Nohmi / Edwards (EST) / Morley-IAS** | Nhiều dòng tủ địa chỉ (addressable) và tủ thường (conventional) | Tủ thường (conventional) hầu như **chỉ có Dry Contact / Relay** (hoặc board relay theo zone). Tủ địa chỉ có thể có thêm cổng máy in nối tiếp hoặc card giao tiếp BMS tùy model. | Nếu tòa nhà dùng **tủ thường (conventional)**, phương án thực tế duy nhất ở tầng vật lý thường là **Dry Contact / Relay Gateway**. |

---

## 5. Cơ chế Truyền nhận Sự kiện (Event Transmission Mechanisms)

### 5.1. Push vs. Poll

| Cơ chế | Ưu điểm | Nhược điểm | Khuyến nghị áp dụng (`PROPOSED`) |
|---|---|---|---|
| **Event-Driven Push (Interrupt / COV / Serial Stream)** | Độ trễ thấp nhất (tức thời khi tiếp điểm đổi trạng thái hoặc cổng serial xuất log); tiết kiệm băng thông và tải xử lý. | Nếu mất kết nối tại thời điểm phát sinh sự kiện mà không có bộ đệm, sự kiện sẽ bị mất. | **Ưu tiên làm cơ chế chính** từ Gateway lên Backend (HTTPS/TLS hoặc MQTT over mTLS) và từ phần cứng DI/Serial vào Gateway. |
| **Periodic Polling (Modbus / BACnet Poll)** | Đơn giản khi giao tiếp với thiết bị không hỗ trợ push; tự đồng bộ lại trạng thái hiện tại sau lỗi tạm thời. | Độ trễ phụ thuộc chu kỳ poll (polling interval); poll quá nhanh gây quá tải cho FACP/BMS hoặc gây lỗi truyền thông. | Chỉ dùng ở chặng cục bộ (Gateway <-> BMS/Modbus) nếu thiết bị nguồn bắt buộc poll; kết hợp với kiểm tra thay đổi trạng thái (state diff) để đẩy sự kiện lên Cloud. |

### 5.2. Buffering / Store-and-Forward & Idempotency (`PROPOSED`)

Để chống mất sự kiện khi mạng chập chờn nhưng vẫn đảm bảo an toàn:
1. **Persistent Local Queue:** Gateway phải lưu sự kiện vào bộ nhớ bền vững (SQLite / embedded WAL queue trên flash công nghiệp chịu ghi) trước khi gửi lên Backend.
2. **Idempotency & Deduplication Key:** Mỗi sự kiện phát sinh từ Gateway phải có `event_id` (UUIDv7 hoặc `gateway_id + monotonic_seq + source_timestamp`), giúp Backend chống xử lý trùng lặp khi Gateway gửi lại (retry).
3. **Debounce & Anti-Chatter (Chống nhiễu tiếp điểm):** Với đầu vào Dry Contact, cần áp dụng bộ lọc chống dội tiếp điểm (debounce, ví dụ `PROPOSED`: 100–300ms cho tiếp điểm cơ khí) để tránh nhiễu điện thoáng qua kích hoạt báo giả, đồng thời không làm chậm đáng kể tín hiệu báo cháy thật.
4. **Thứ tự ưu tiên (Priority Queue):** Sự kiện `FIRE_ALARM` luôn có độ ưu tiên truyền cao nhất, vượt trước `HEARTBEAT` và `FAULT_TROUBLE`.

### 5.3. Heartbeat / Keepalive & Giám sát Mất kết nối (`PROPOSED`)

- **Heartbeat định kỳ:** Gateway gửi gói tin `SYSTEM_HEARTBEAT` định kỳ (ví dụ `PROPOSED`: mỗi 30 giây, kèm trạng thái nguồn điện chính/UPS, trạng thái các kênh đầu vào, uptime, độ trễ mạng).
- **Phát hiện mất kết nối (Dead-Man Detection):** Backend giám sát thời gian nhận heartbeat cuối cùng. Nếu quá ngưỡng (ví dụ `PROPOSED`: 90–120 giây không nhận được heartbeat), Backend đánh dấu Gateway ở trạng thái `OFFLINE / CONNECTION_LOST` và **chỉ cảnh báo cho Quản trị viên / Đội vận hành tòa nhà (Admin/Operator Alert)** — **tuyệt đối KHÔNG phát cảnh báo cháy cho cư dân/nhân viên**.
- **Giám sát đứt dây vật lý (Line Supervision):** Đối với Dry Contact, nên ưu tiên đấu nối kiểu **Fail-Safe (Normally Closed – NC)** hoặc mạch có điện trở cuối tuyến (End-of-Line Resistor – EOLR) nếu phần cứng DI hỗ trợ, để phân biệt được giữa trạng thái bình thường, trạng thái kích hoạt và tình huống đứt dây/hở mạch.

### 5.4. Hành vi Khi Ngoại tuyến (Offline Behavior) & Chính sách Gửi lại Sự kiện Cũ (`PROPOSED`)

| Kịch bản sự cố | Tác động lên FACP | Hành vi bắt buộc của Gateway & Backend (`PROPOSED`) |
|---|---|---|
| **Mất Internet / WAN tại tòa nhà** | **Không có bất kỳ tác động nào** (FACP hoạt động độc lập 100%). | Gateway tự động chuyển sang đường truyền dự phòng (nếu có 4G/LTE failover); nếu mất cả hai, lưu sự kiện vào bộ đệm cục bộ và ghi log. Backend kích hoạt cảnh báo `GATEWAY_OFFLINE` cho đội vận hành. |
| **Mất điện lưới tòa nhà** | FACP chạy bằng ắc-quy dự phòng theo chuẩn PCCC. | Gateway phải có nguồn dự phòng (UPS công nghiệp riêng hoặc nguồn dự phòng phù hợp) để duy trì tối thiểu 2–4 giờ (`ASSUMED`, cần xác nhận yêu cầu vận hành) và gửi ngay sự kiện `GATEWAY_POWER_LOSS` cho vận hành. |
| **Kết nối phục hồi sau thời gian dài offline (Stale Event Replay)** | Không tác động. | **Quy tắc an toàn chống báo cháy muộn gây hoảng loạn:** Khi Gateway gửi lại hàng đợi cũ, Backend phải kiểm tra chênh lệch giữa `occurred_at` (thời điểm phát sinh tại hiện trường) và `received_at` (thời điểm Backend nhận). Nếu sự kiện `FIRE_ALARM` đã quá cũ (ví dụ > ngưỡng cấu hình `stale_threshold`, `PROPOSED`: 5–10 phút) **và** trạng thái hiện tại của FACP đã trở về bình thường (`RESET`), Backend **KHÔNG phát push báo cháy khẩn cấp như cháy đang diễn ra**, mà ghi nhận vào Audit Log và thông báo dạng lịch sử cho Admin/Operator. Nếu tín hiệu cháy **vẫn đang active** tại thời điểm kết nối lại, lập tức phát cảnh báo khẩn cấp kèm timestamp thực tế. |

---

## 6. Phân loại Sự kiện & Quy tắc An toàn Bắt buộc (Event Taxonomy & Safety Rules)

### 6.1. Bảng Phân loại Sự kiện Chuẩn hóa (Canonical Event Taxonomy – `PROPOSED`)

| Mã sự kiện chuẩn (`event_type`) | Mức độ nghiêm trọng | Ý nghĩa nghiệp vụ | Hành động đề xuất ở tầng Notification (`PROPOSED`) |
|---|---|---|---|
| `FIRE_ALARM` | `CRITICAL` | Tín hiệu báo cháy xác nhận từ kênh Alarm chính thức của FACP (đã map rõ ràng và không nằm trong chế độ Test/Drill được phê duyệt). | Kích hoạt quy trình thông báo khẩn cấp tới người dùng mục tiêu (sau khi đối chiếu quy tắc lọc/xác nhận của hệ thống) + cảnh báo phòng trực/Admin. |
| `FAULT_TROUBLE` | `HIGH` (Vận hành) | Lỗi kỹ thuật hệ thống báo cháy (đứt dây, lỗi đầu báo, yếu ắc-quy, mất nguồn chính FACP). | **Chỉ gửi cho Kỹ thuật tòa nhà / Đội vận hành / Admin**. Không gửi báo cháy cho cư dân/nhân viên. |
| `SUPERVISORY` | `HIGH` (Vận hành) | Tín hiệu giám sát thiết bị PCCC (ví dụ: van khóa đường ống chữa cháy bị đóng, áp suất bơm chữa cháy giảm). | **Chỉ gửi cho Đội vận hành / PCCC cơ sở / Admin**. Không phát báo cháy. |
| `TEST_DRILL` | `INFO` / `DRILL` | Sự kiện phát sinh trong khung thời gian diễn tập PCCC / bảo trì định kỳ (được đánh dấu từ FACP Walk-Test hoặc chế độ Maintenance/Drill được Admin kích hoạt có thời hạn trên hệ thống). | Gắn nhãn rõ ràng `[DIỄN TẬP / THỬ NGHIỆM]` hoặc chặn gửi tới cư dân tùy cấu hình kịch bản diễn tập; luôn yêu cầu thời gian tự động hết hạn (auto-expiry) để tránh quên tắt chế độ test. |
| `RESET_SILENCE` | `INFO` | Sự kiện tắt còi (Silence) hoặc đặt lại tủ (Reset) sau báo cháy/lỗi. | Cập nhật trạng thái sự cố trên dashboard vận hành; việc phát thông báo "An toàn / Hết báo động" cho người dùng **phải do con người (Admin/Chỉ huy PCCC) xác nhận thủ công**, không tự động gửi chỉ vì tủ bị bấm Silence/Reset. |
| `SYSTEM_HEARTBEAT` | `LOW` | Nhịp tim kiểm tra kết nối và sức khỏe Gateway. | Cập nhật trạng thái liveness; không tạo thông báo người dùng. |
| `UNKNOWN_EVENT` | `WARNING` (Kỹ thuật) | Sự kiện không khớp bảng ánh xạ (unmapped), lỗi cú pháp (malformed serial string), mã thiết bị lạ hoặc xung đột trạng thái. | **TUYỆT ĐỐI KHÔNG phân loại thành `FIRE_ALARM`**. Lưu nguyên văn raw payload vào Audit Log, chuyển vào hàng đợi xem xét của Kỹ thuật/Admin (`Operator Review Queue`). |

### 6.2. Các Quy tắc An toàn Bắt buộc (Mandatory Safety Invariants – `CONFIRMED`)

1. **Nguyên tắc Cô lập Một chiều (Strict One-Way Isolation):** Không thiết kế, không cấp quyền và không đấu nối bất kỳ đường điều khiển nào (Silence, Reset, Evacuate, Disable Zone) từ Mobile App, Backend hay Gateway ngược về FACP.
2. **Nguyên tắc Không Tự động Suy diễn Cháy (No Auto-Escalation of Unknown Events):** Mọi sự kiện `UNKNOWN_EVENT` hoặc mất kết nối `GATEWAY_OFFLINE` không bao giờ được tự động nâng cấp thành `FIRE_ALARM`.
3. **Phân biệt rõ 4 trạng thái phân phối thông báo (Delivery State Distinction):** Trong thiết kế Backend/Audit Log, hệ thống phải phân biệt rõ ràng:
   - `INGESTED`: Backend đã tiếp nhận và xác thực sự kiện từ Gateway.
   - `SUBMITTED`: Backend đã gửi yêu cầu thông báo sang Push Provider (FCM/APNs) hoặc kênh dự phòng (SMS/Voice).
   - `PROVIDER_ACCEPTED`: Push Provider xác nhận đã tiếp nhận vào hàng đợi của họ (không có nghĩa là điện thoại đã nhận).
   - `DEVICE_RECEIVED / ACKNOWLEDGED`: Ứng dụng trên thiết bị người dùng thực sự nhận được hoặc người dùng bấm xác nhận (nếu có kết nối mạng phản hồi).
4. **Cơ chế Chống Quên Chế độ Bảo trì (Maintenance Mode Auto-Expiry):** Nếu hệ thống có chế độ `TEST_DRILL / MAINTENANCE` để tránh báo giả khi bảo trì PCCC, bắt buộc phải có thời hạn tối đa (ví dụ tự động trở về chế độ giám sát thật sau 1–2 giờ trừ khi gia hạn có chủ đích) và hiển thị cảnh báo nổi bật trên màn hình trực vận hành.

---

## 7. Đánh giá Chi phí & Độ phức tạp Tích hợp (Cost & Complexity Analysis)

> **Lưu ý về tính chính xác (`CONFIRMED`):** Chưa có báo giá nhà thầu hay khảo sát thực địa tại thời điểm Phase 0. Toàn bộ mức chi phí và độ phức tạp dưới đây là **ước lượng tương đối (`ASSUMED / ESTIMATED`)** nhằm phục vụ so sánh giữa các phương án, **không phải ngân sách đã chốt**.

| Hạng mục chi phí / Độ phức tạp | 1. Direct FACP Integration | 2. BMS Integration | 3. Independent Read-Only Gateway (`PROPOSED`) |
|---|---|---|---|
| **Phần cứng bổ sung (`ASSUMED`)** | Cao (Card HLI / Network interface chính hãng FACP) | Thấp – Trung bình (nếu BMS đã có sẵn kết nối; chỉ cần Edge/Connector server) | Thấp – Trung bình (Industrial Gateway + DI module cách ly quang + UPS + tủ khóa + SIM 4G dự phòng) |
| **Bản quyền phần mềm / License hãng (`ASSUMED`)** | **Rất cao** (SDK/HLI license, phí tích hợp từ đại lý ủy quyền) | Trung bình – Cao (License BACnet/OPC-UA/API phía BMS nếu chưa mở khóa) | **Thấp / Bằng 0** (phần mềm Gateway tự chủ hoặc mã nguồn mở chuẩn công nghiệp) |
| **Công sức kỹ thuật & Phát triển (`ASSUMED`)** | Cao (nghiên cứu giao thức độc quyền, phụ thuộc lịch hỗ trợ của hãng) | Trung bình (map điểm dữ liệu BMS, kiểm thử độ trễ và ổn định) | **Thấp** (Phase 1 Dry Contact); **Trung bình** (Phase 2 thêm Serial/BACnet parser) |
| **Rủi ro pháp lý / Bảo hành / Phê duyệt (`ASSUMED`)** | **Rất cao** (thời gian xin phép hãng & đơn vị kiểm định PCCC có thể kéo dài) | Trung bình (phụ thuộc hợp đồng vận hành giữa Ban quản lý và nhà thầu BMS) | **Thấp** (thuê chính nhà thầu bảo trì PCCC hiện hữu đấu nối tiếp điểm phụ) |
| **Chi phí vận hành định kỳ (`ASSUMED`)** | Trung bình – Cao (bảo trì license hãng) | Trung bình (phải cập nhật lại mapping mỗi khi BMS/FACP thay đổi) | Thấp – Trung bình (chi phí SIM 4G dự phòng, thay pin UPS định kỳ, quản trị bảo mật Gateway) |

---

## 8. Phân tích Bảo mật Lớp Tích hợp (Security Implications of Integration Layer)

Lớp tích hợp nằm ở ranh giới giữa mạng vận hành tòa nhà (**OT – Operational Technology**) và hạ tầng đám mây (**IT / Cloud**), do đó phải áp dụng phòng thủ theo chiều sâu (Defense-in-Depth – `PROPOSED`):

1. **Bảo mật Vật lý & Chống Can thiệp (Physical Tamper Protection):**
   - Đặt Gateway trong tủ kỹ thuật công nghiệp có khóa (locked NEMA/IP enclosure) đặt tại phòng trực PCCC hoặc phòng MDF có kiểm soát ra vào và camera giám sát.
   - Gắn cảm biến mở cửa tủ (tamper switch) nối vào một kênh DI riêng của Gateway để phát cảnh báo `GATEWAY_TAMPER` cho đội vận hành khi có người mở tủ trái phép.
   - Bọc ống bảo vệ dây tín hiệu giữa FACP và Gateway nhằm hạn chế rủi ro đứt dây hoặc đấu nối trái phép (tap/spoofing).
2. **Phân đoạn Mạng (Network Segmentation & Zero Inbound):**
   - Đặt Gateway trên một **VLAN riêng biệt (Dedicated OT/IoT VLAN)**, không chung mạng với Wi-Fi văn phòng/cư dân và không có định tuyến ngang (lateral movement) sang các hệ thống nội bộ khác.
   - **Outbound-Only Architecture:** Gateway chỉ được phép khởi tạo kết nối đi ra (outbound) tới đúng domain/IP cố định của Backend Ingestion API trên cổng `443` (HTTPS/mTLS hoặc MQTT over TLS). **Đóng 100% cổng kết nối đi vào (zero inbound ports)** trên Gateway và tường lửa tòa nhà.
   - Nếu đọc từ BMS/FACP qua Ethernet (BACnet/Modbus), sử dụng Gateway có **2 card mạng vật lý tách biệt (dual-homed NIC)** với tính năng IP forwarding bị vô hiệu hóa hoàn toàn ở mức OS, ngăn chặn cầu nối trực tiếp từ Internet vào mạng OT.
3. **Xác thực Mạnh & Mã hóa Truyền tải (TLS 1.3 / mTLS & Credential Rotation):**
   - Bắt buộc sử dụng **TLS 1.3** kết hợp **mTLS (Mutual TLS)** với chứng chỉ X.509 riêng cho từng thiết bị Gateway (unique per-device client certificate).
   - Lưu trữ khóa bí mật (private key) trong phần cứng bảo mật (TPM 2.0 / Secure Element) nếu phần cứng Gateway hỗ trợ.
   - Thiết lập quy trình **luân chuyển chứng chỉ tự động (automated certificate rotation)** (ví dụ 90–180 ngày) và cơ chế thu hồi tức thì (revocation) khi thiết bị bị mất cắp hoặc nghi ngờ xâm nhập.
4. **Toàn vẹn Dữ liệu & Chống Phát lại (Anti-Replay & Integrity):**
   - Mọi payload sự kiện gửi lên Backend phải chứa `gateway_id`, `sequence_number` tăng đơn điệu, `timestamp` đồng bộ NTP bảo mật (NTS/internal NTP) và chữ ký toàn vẹn (hoặc được bảo vệ qua phiên mTLS + kiểm tra anti-replay window trên Backend) nhằm ngăn kẻ tấn công phát lại (replay) một gói tin `FIRE_ALARM` cũ để gây báo cháy giả hàng loạt.
5. **Bảo mật Phần mềm & Audit Log:**
   - Vô hiệu hóa SSH/Debug port ở môi trường production; cập nhật firmware/phần mềm Gateway phải có chữ ký số (signed OTA/offline package) và kiểm tra toàn vẹn trước khi cài đặt.
   - Ghi nhận toàn bộ sự kiện thô (raw event), trạng thái kết nối và thay đổi cấu hình vào Audit Log bất biến (append-only) phục vụ điều tra sự cố.

---

## 9. Kiến trúc Đề xuất & Lộ trình Triển khai theo Giai đoạn (`PROPOSED`)

### 9.1. Sơ đồ Kiến trúc Cô lập Đề xuất (Independent Read-Only Gateway)

```mermaid
flowchart LR
    subgraph OT["Vùng OT Tòa nhà (Certified Fire System - Không can thiệp)"]
        FACP["Tủ Trung tâm Báo cháy (FACP)\n(Certified & Isolated)"]
        BMS["Hệ thống BMS (Tùy chọn Phase 2)\n(Nếu có sẵn & được duyệt)"]
    end

    subgraph EDGE["Vùng Biên Cô lập (Locked Enclosure + UPS)"]
        ISO["Mạch Cách ly Một chiều\n(Opto-isolated DI / RX-only Serial)"]
        GW["Independent Read-Only Gateway\n- Debounce & Event Normalizer\n- Local Store-and-Forward Queue\n- Heartbeat & Tamper Monitor"]
    end

    subgraph NET["Mạng Truyền tải (Outbound-Only)"]
        WAN1["Ethernet (OT/IoT VLAN)\nFirewall: Outbound 443 Only"]
        WAN2["4G/LTE Failover\n(SIM chuyên dụng / APN riêng)"]
    end

    subgraph CLOUD["Backend Fire Alert Mobile System"]
        ING["Ingestion API (mTLS)\n- Auth & Anti-Replay\n- Deduplication\n- Strict Event Classifier"]
        ALERT["Notification Orchestrator\n(FIRE_ALARM -> Users\nFAULT/UNKNOWN/OFFLINE -> Ops)"]
    end

    FACP -- "Phase 1: Dry Contact (Alarm/Fault/Supv)\n(1-chiều vật lý)" --> ISO
    FACP -. "Phase 2 (Tùy chọn): Serial RX-only / HLI" .-> ISO
    BMS -. "Phase 2 (Tùy chọn): BACnet/Modbus Read-Only" .-> GW
    ISO --> GW
    GW -- "mTLS Outbound" --> WAN1
    GW -. "Failover mTLS" .-> WAN2
    WAN1 --> ING
    WAN2 --> ING
    ING --> ALERT
```

### 9.2. Chiến lược Triển khai theo Giai đoạn (`PROPOSED`)

1. **Giai đoạn 0.5 – Khảo sát Thực địa & Thẩm định Pháp lý/PCCC (Bắt buộc trước Phase 1 Design):**
   - Thực hiện Site Survey cùng Ban Quản lý tòa nhà và Nhà thầu bảo trì PCCC hiện hữu.
   - Xác nhận hãng/model FACP, số lượng tiếp điểm khô khả dụng, sự tồn tại của cổng máy in / BMS, và lấy xác nhận bằng văn bản rằng việc đấu nối đọc tín hiệu không ảnh hưởng bảo hành/kiểm định PCCC.
2. **Giai đoạn 1 (MVP – An toàn & Khả thi nhanh nhất): Independent Read-Only Gateway qua Dry Contact / Relay:**
   - Đọc tối thiểu 3 tín hiệu cốt lõi từ tiếp điểm khô cách ly quang: `General Fire Alarm`, `General Fault/Trouble`, `Supervisory` (và bổ sung relay theo tầng/zone nếu tủ hỗ trợ sẵn).
   - Triển khai đầy đủ: Store-and-Forward, Heartbeat, Tamper Alert, mTLS Outbound-Only, UPS cục bộ và (khuyến nghị) 4G/LTE failover.
   - **Giá trị đạt được:** Đưa hệ thống vào vận hành nhanh, rủi ro an toàn PCCC thấp nhất, không phụ thuộc license phức tạp của hãng FACP.
3. **Giai đoạn 2 (Nâng cao độ chi tiết theo Tầng/Zone/Đầu báo): Read-Only Protocol / Serial Enrichment hoặc BMS Read-Only:**
   - Chỉ triển khai sau khi Phase 1 vận hành ổn định và có kết quả khảo sát xác nhận FACP/BMS hỗ trợ.
   - Bổ sung đầu đọc cổng Serial/Printer (chỉ nhận RX-only) hoặc đọc BACnet/IP / Modbus TCP (chỉ đọc) từ Gateway/BMS để làm giàu thông tin (tầng, khu vực, mã đầu báo) cho cảnh báo di động.
   - Duy trì Dry Contact làm kênh dự phòng/đối chiếu độc lập (cross-check) cho tín hiệu `FIRE_ALARM` mức tòa nhà.
4. **Hướng Direct FACP Integration:**
   - **Không khuyến nghị cho Phase 1.** Chỉ xem xét trong tương lai nếu có yêu cầu bắt buộc về dữ liệu chuyên sâu không thể lấy qua Gateway/BMS, có xác nhận chính thức của hãng FACP và có ngân sách bản quyền/bảo trì tương ứng.

---

## 10. Danh sách Câu hỏi Mở cho Khảo sát Thực địa (Open Questions for Site Survey)

Các câu hỏi sau đang ở trạng thái **`UNKNOWN`** và **bắt buộc phải được làm rõ** trước khi chốt thiết kế chi tiết lớp tích hợp ở Phase 1:

| Mã câu hỏi | Câu hỏi cần khảo sát thực địa | Đối tượng cần xác nhận | Ảnh hưởng tới thiết kế |
|---|---|---|---|
| `OQ-INT-01` | Hãng sản xuất, model chính xác, năm lắp đặt và phiên bản firmware của tủ trung tâm báo cháy (FACP) hiện tại là gì? Hệ thống là tủ địa chỉ (Addressable) hay tủ thường (Conventional)? | Ban Quản lý / Nhà thầu bảo trì PCCC | Quyết định khả năng lấy dữ liệu chi tiết tầng/zone hay chỉ mức tòa nhà. |
| `OQ-INT-02` | Tủ FACP hiện còn bao nhiêu tiếp điểm khô dự phòng (auxiliary Dry Contact / Relay outputs) cho Alarm, Fault/Trouble, Supervisory? Trạng thái mặc định là NO hay NC? | Nhà thầu bảo trì PCCC | Quyết định tính khả thi ngay của phương án Phase 1 Dry Contact Gateway. |
| `OQ-INT-03` | Việc đấu nối đọc tiếp điểm phụ hoặc cổng máy in nối tiếp (RS-232) do chính nhà thầu PCCC thực hiện có ảnh hưởng đến bảo hành thiết bị hoặc biên bản kiểm định PCCC của tòa nhà không? | Nhà thầu PCCC / Ban Quản lý / Pháp chế | Điều kiện tiên quyết (Go/No-Go) về an toàn & pháp lý. |
| `OQ-INT-04` | Tòa nhà có hệ thống BMS hiện hữu không? Nếu có, hãng/model BMS là gì và BMS hiện đã kết nối nhận tín hiệu từ FACP chưa (qua giao thức nào, độ trễ bao nhiêu)? | Đội Kỹ thuật Tòa nhà / Nhà thầu BMS | Đánh giá khả năng áp dụng Hướng 2 (BMS) hoặc Phase 2 Enrichment. |
| `OQ-INT-05` | Tủ FACP có cổng máy in nối tiếp (Printer Port / RS-232) hoặc card giao tiếp BMS (BACnet/Modbus) đang hoạt động không? Có bật giám sát lỗi cổng máy in không? | Nhà thầu bảo trì PCCC | Xác định khả năng đọc log chi tiết theo địa chỉ đầu báo ở Phase 2. |
| `OQ-INT-06` | Hệ thống báo cháy tòa nhà có bao nhiêu tủ (mạng đa tủ / multi-panel network hay tủ đơn) và có bao nhiêu tòa/tháp trong phạm vi dự án? | Ban Quản lý tòa nhà | Quyết định số lượng Gateway và kiến trúc tổng hợp sự kiện. |
| `OQ-INT-07` | Tòa nhà có quy trình thử nghiệm/bảo trì báo cháy định kỳ (Walk-test / Fire drill) như thế nào? Tủ FACP có xuất tín hiệu riêng cho chế độ Test hay chỉ phát tín hiệu Alarm như thật? | Đội PCCC cơ sở / Ban Quản lý | Thiết kế cơ chế `TEST_DRILL` / Maintenance Mode để chống báo giả. |
| `OQ-INT-08` | Tại phòng trực PCCC có sẵn hạ tầng mạng Ethernet (có thể tách VLAN outbound-only), nguồn điện UPS và sóng di động 4G/LTE ổn định không? | Bộ phận IT Tòa nhà | Thiết kế hạ tầng mạng, dual-WAN failover và nguồn dự phòng cho Gateway. |
| `OQ-INT-09` | Mức độ chi tiết tối thiểu mà nghiệp vụ yêu cầu cho MVP là gì: chỉ cần biết "Tòa nhà A đang có báo cháy" (Building-level) hay bắt buộc biết ngay tầng/khu vực (Floor/Zone-level)? | Product Owner / Ban Quản lý | Nếu bắt buộc Floor/Zone ngay từ MVP mà tủ không có relay theo tầng, phải đẩy nhanh giải pháp Serial/BACnet/BMS. |
| `OQ-INT-10` | Có yêu cầu cụ thể về thời gian duy trì hoạt động của Gateway khi mất điện lưới (ví dụ 2 giờ, 4 giờ, 24 giờ) và độ trễ tối đa chấp nhận được từ lúc FACP báo cháy đến khi Backend nhận sự kiện không? | Ban Quản lý / Technical Lead | Tính toán dung lượng UPS và SLA đường truyền/polling. |

---

## 11. Các Rủi ro Trọng yếu cho Risk Register (Key Risks for Initial Risk Register)

| Mã rủi ro | Mô tả rủi ro | Mức độ tác động | Khả năng xảy ra | Biện pháp giảm thiểu đề xuất (`PROPOSED`) |
|---|---|---|---|---|
| `RSK-INT-01` | **Can thiệp hoặc làm mất hiệu lực kiểm định/bảo hành FACP** nếu đấu nối sai quy chuẩn hoặc dùng kết nối hai chiều. | Rất cao (An toàn & Pháp lý) | Trung bình | Áp dụng bắt buộc kiến trúc **Read-Only Isolation** (ưu tiên Dry Contact cách ly quang); yêu cầu nhà thầu bảo trì PCCC chính thức thực hiện đấu nối và ký biên bản nghiệm thu. |
| `RSK-INT-02` | **Báo cháy giả (False Alarm) do nhiễu điện, bảo trì PCCC hoặc lỗi parser**, gây hoảng loạn và mất niềm tin người dùng (alert fatigue). | Cao | Trung bình – Cao | Áp dụng debounce phần cứng/phần mềm; quy tắc **không bao giờ nâng cấp `UNKNOWN_EVENT` thành `FIRE_ALARM`**; xây dựng chế độ `TEST_DRILL` có auto-expiry; phối hợp quy trình vận hành khi bảo trì PCCC. |
| `RSK-INT-03` | **Bỏ lỡ hoặc chậm trễ cảnh báo cháy thật** do mất Internet tòa nhà, mất điện Gateway hoặc lỗi kết nối âm thầm (silent failure). | Rất cao | Trung bình | Triển khai UPS riêng cho Gateway, mạng dự phòng 4G/LTE failover, Heartbeat liên tục 30s kèm cảnh báo `GATEWAY_OFFLINE` ngay cho đội vận hành; nhắc lại nguyên tắc hệ thống chỉ là kênh bổ trợ. |
| `RSK-INT-04` | **Báo cháy muộn gây hoảng loạn (Stale Event Replay)** khi mạng khôi phục sau nhiều giờ offline và Gateway đẩy lại sự kiện báo cháy cũ đã được xử lý. | Cao | Trung bình | Áp dụng chính sách kiểm tra `occurred_at` vs `received_at` và trạng thái hiện tại của FACP trước khi phát push; sự kiện quá ngưỡng stale và đã reset chỉ ghi Audit Log + thông báo vận hành. |
| `RSK-INT-05` | **Giả mạo tín hiệu báo cháy (Spoofing / Replay Attack)** do xâm nhập vật lý tủ Gateway hoặc lộ chứng chỉ thiết bị. | Cao (An toàn & An ninh) | Thấp – Trung bình | Khóa vật lý tủ Gateway + cảm biến tamper; mTLS với chứng chỉ riêng từng thiết bị (TPM/Secure Element); kiểm tra monotonic sequence & anti-replay trên Backend; mạng outbound-only tách VLAN. |
| `RSK-INT-06` | **Tủ FACP hiện hữu không có đủ tiếp điểm khô dự phòng hoặc không hỗ trợ giao thức mở**, dẫn đến phát sinh chi phí mua card/license hãng ngoài dự kiến. | Trung bình – Cao | Trung bình (`UNKNOWN`) | Thực hiện Site Survey (`OQ-INT-01` đến `OQ-INT-05`) như điều kiện tiên quyết trước khi chốt kiến trúc và ngân sách Phase 1. |
| `RSK-INT-07` | **Thay đổi định dạng log Serial hoặc cấu hình BMS sau bảo trì** làm vỡ bộ phân tích sự kiện (parser breakage). | Trung bình | Trung bình | Tự động chuyển mọi dữ liệu không khớp định dạng sang `UNKNOWN_EVENT` + cảnh báo kỹ thuật ngay lập tức; duy trì kênh Dry Contact độc lập làm lớp bảo vệ tối thiểu (fallback). |
| `RSK-INT-08` | **Lệch đồng hồ (Clock Drift) trên Gateway** làm sai lệch mốc thời gian sự kiện và ảnh hưởng chính sách chống replay / stale event. | Trung bình | Thấp – Trung bình | Đồng bộ NTP nội bộ/bảo mật định kỳ; Backend lưu cả `gateway_occurred_at` và `server_received_at`, đồng thời cảnh báo khi độ lệch đồng hồ vượt ngưỡng cho phép. |
