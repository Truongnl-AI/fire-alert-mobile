# BIỂU MẪU KHẢO SÁT THỰC ĐỊA HỆ THỐNG BÁO CHÁY (SITE SURVEY CHECKLIST)

- **Mã tài liệu:** `FAM-SUR-001A` (Phase 0.5 – Site Survey Checklist)
- **Dự án:** Fire Alert Mobile System (`FAM`)
- **Căn cứ phê duyệt:** `TDR-001` (`APPROVED` – Triển khai MVP mức toàn tòa nhà qua **Dry Contact cách ly quang**, mở rộng chi tiết tầng/zone ở Phase 2); `TDR-002` (`APPROVED_FOR_TRIAL` – AWS Singapore `ap-southeast-1`)
- **Mục đích sử dụng:** Biểu mẫu in trực tiếp hoặc điền trên máy tính bảng tại **Phòng trực PCCC (Fire Control Room)** nhằm xác minh điều kiện kỹ thuật, an toàn, pháp lý trước khi chốt thiết kế chi tiết Phase 1.

> **CẢNH BÁO AN TOÀN BẮT BUỘC TẠI HIỆN TRƯỜNG:**
> 1. **Tuyệt đối không tự ý mở tủ trung tâm báo cháy (FACP), không tự ý đo đạc hay đấu nối dây** khi không có sự hiện diện và trực tiếp thao tác của **Kỹ thuật viên Nhà thầu bảo trì PCCC hiện hữu** và sự cho phép của **Ban Quản lý tòa nhà**.
> 2. Mọi phép đo tiếp điểm (thông mạch / điện áp) chỉ được thực hiện bởi kỹ thuật viên PCCC bằng đồng hồ vạn năng đạt chuẩn, đảm bảo **không gây kích hoạt báo cháy giả, không tắt còi (Silence), không reset tủ và không làm gián đoạn hệ thống báo cháy đang vận hành**.
> 3. Mọi giải pháp tích hợp phải tuân thủ nguyên tắc **chỉ đọc / một chiều (one-way / read-only isolation)**.

---

## Thông tin Phiên Khảo sát

| Hạng mục | Thông tin ghi nhận thực địa |
|---|---|
| **Mã tòa nhà / Dự án con (`building_id` dự kiến)** | `................................................................` |
| **Ngày / Giờ khảo sát** | `..../..../202...` — Từ `....:....` đến `....:....` |
| **Tên tòa nhà & Địa chỉ** | `................................................................` |
| **Người thực hiện khảo sát (FAM Engineer)** | `................................................................` |
| **Đại diện Ban Quản lý tòa nhà (BQL)** | `................................................................` |
| **Đại diện Nhà thầu bảo trì PCCC** | `................................................................` |
| **Đại diện IT / Kỹ thuật tòa nhà** | `................................................................` |

---

## Phần 1: Thông tin Chung Tòa nhà, Phòng trực PCCC & Đơn vị Bảo trì

### 1.1. Đặc điểm Tòa nhà & Quy mô
- **Loại hình tòa nhà:** `[ ]` Chung cư / Căn hộ &nbsp; `[ ]` Văn phòng &nbsp; `[ ]` Tổ hợp Thương mại – Căn hộ &nbsp; `[ ]` Nhà máy / Kho &nbsp; `[ ]` Khác: `..................`
- **Số khối tháp / Block trong phạm vi Pilot:** `......` tháp — **Số tầng nổi:** `......` — **Số tầng hầm:** `......`
- **Ước tính số người sử dụng (cư dân / nhân viên) dự kiến nhận cảnh báo:** `..................` người
- **Vị trí Phòng trực PCCC (Fire Control Room):** `[ ]` Tầng trệt (G/1) &nbsp; `[ ]` Tầng hầm (`B...`) &nbsp; `[ ]` Tầng kỹ thuật (`...`)
- **Chế độ trực phòng PCCC:** `[ ]` Trực 24/7 có nhân sự &nbsp; `[ ]` Giờ hành chính &nbsp; `[ ]` Không trực thường xuyên
- **Kiểm soát ra vào phòng trực PCCC:** `[ ]` Khóa cơ &nbsp; `[ ]` Thẻ từ / Vân tay &nbsp; `[ ]` Có camera giám sát 24/7

### 1.2. Đơn vị Bảo trì PCCC & Quy trình Thử nghiệm Định kỳ
- **Tên đơn vị bảo trì PCCC hiện hữu:** `................................................................`
- **Thông tin liên hệ kỹ thuật trưởng PCCC:** `................................................................`
- **Tần suất bảo trì / thử nghiệm báo cháy định kỳ (Walk-test / Fire Drill):** `[ ]` Hàng tháng &nbsp; `[ ]` Hàng quý &nbsp; `[ ]` 6 tháng/lần &nbsp; `[ ]` Khác: `..................`
- **Khi bảo trì / thử nghiệm, tủ FACP có phát tín hiệu ra tiếp điểm Alarm chung như cháy thật không?**
  `[ ]` Có (phát như cháy thật) &nbsp; `[ ]` Không (có chế độ Walk-test tách biệt) &nbsp; `[ ]` Chưa rõ (`UNKNOWN`)
- **Xác nhận sơ bộ về bảo hành & kiểm định PCCC:** Nhà thầu PCCC có đồng ý trực tiếp đấu nối tiếp điểm khô dự phòng và xác nhận **không ảnh hưởng bảo hành/kiểm định PCCC** không?
  `[ ]` Đồng ý (chờ văn bản xác nhận chính thức) &nbsp; `[ ]` Cần xin ý kiến hãng &nbsp; `[ ]` Từ chối (Nêu lý do): `................................`

---

## Phần 2: Thông tin Tủ Trung tâm Báo cháy (FACP)

> Nếu tòa nhà có nhiều tủ liên kết mạng (Multi-panel Network), ghi nhận tủ chính (Master/Main FACP) ở bảng dưới và đính kèm danh sách các tủ phụ ở ghi chú.

| Hạng mục | Ghi nhận thực địa |
|---|---|
| **Hãng sản xuất FACP** (VD: Notifier, Simplex, Siemens, Bosch, Hochiki, Nohmi, Edwards, Horing...) | `................................................................` |
| **Model chính xác** (đọc từ tem nhãn bên trong/ngoài tủ) | `................................................................` |
| **Số Serial (S/N) & Phiên bản Firmware** (nếu xem được trên màn hình) | `................................................................` |
| **Loại hệ thống** | `[ ]` Tủ địa chỉ (Addressable) &nbsp; `[ ]` Tủ thường (Conventional) &nbsp; `[ ]` Kết hợp (Hybrid) |
| **Cấu trúc tủ** | `[ ]` Tủ đơn (Standalone) &nbsp; `[ ]` Mạng đa tủ (Multi-panel: `....` tủ) |
| **Năm lắp đặt / Đưa vào vận hành** | `..........` |
| **Tình trạng bảo hành hiện tại** | `[ ]` Còn bảo hành hãng (đến `..../202..`) &nbsp; `[ ]` Hết bảo hành hãng, đang thuê bảo trì |
| **Ngày kiểm định / nghiệm thu PCCC gần nhất** | `..../..../202...` (Số biên bản nếu có: `........................`) |
| **Tình trạng vận hành thực tế của tủ lúc khảo sát** | `[ ]` Normal (Bình thường) &nbsp; `[ ]` Đang có lỗi Fault/Trouble (`....` lỗi) &nbsp; `[ ]` Đang Disable zone (`....` zone) |
| **Có sơ đồ nguyên lý / tài liệu kỹ thuật (Datasheet & Wiring Diagram) tại phòng trực không?** | `[ ]` Có bản cứng &nbsp; `[ ]` Có bản mềm (PDF) &nbsp; `[ ]` Không có |

---

## Phần 3: Khảo sát Chi tiết Tiếp điểm Khô Dự phòng (Dry Contact / Relay Outputs) cho MVP (`TDR-001`)

> **Mục tiêu MVP (`APPROVED`):** Đọc tối thiểu các tín hiệu mức toàn tòa nhà (Building-level) qua mạch **Dry Contact cách ly quang (optically isolated DI)**. Khảo sát bắt buộc xác định chính xác từng cầu đấu (terminal) còn trống/dự phòng và chưa bị dùng chung với thiết bị điều khiển quan trọng (như quạt tăng áp, thang máy, còi đèn).

### 3.1. Bảng Kiểm kê Kênh Tín hiệu Dry Contact

| Kênh tín hiệu chuẩn (`FAM`) | Mức độ yêu cầu MVP | Hiện có tiếp điểm dự phòng (Free Relay)? | Ký hiệu cầu đấu (Terminal / Relay ID) | Loại tiếp điểm (NO / NC / Form-C COM-NO-NC) | Điện áp / Dòng chịu tải định mức (Rating) | Tình trạng hiện tại (Đang trống / Dùng chung?) | Khả năng giám sát đứt dây (NC Fail-safe / EOLR) |
|---|---|---|---|---|---|---|---|
| **`FIRE_ALARM`** (Báo cháy chung toàn tòa nhà) | **Bắt buộc** | `[ ]` Có (`...` bộ)<br>`[ ]` Không | `..............` | `[ ]` NO<br>`[ ]` NC<br>`[ ]` COM-NO-NC | `....V / ....A`<br>(Dry / Wet?) | `[ ]` Trống 100%<br>`[ ]` Dùng chung* | `[ ]` Dùng NC<br>`[ ]` Chỉ có NO |
| **`FAULT_TROUBLE`** (Lỗi kỹ thuật tủ/đầu báo/nguồn) | **Bắt buộc** | `[ ]` Có (`...` bộ)<br>`[ ]` Không | `..............` | `[ ]` NO<br>`[ ]` NC<br>`[ ]` COM-NO-NC | `....V / ....A`<br>(Dry / Wet?) | `[ ]` Trống 100%<br>`[ ]` Dùng chung* | `[ ]` Dùng NC<br>`[ ]` Chỉ có NO |
| **`SUPERVISORY`** (Giám sát van/bơm/thiết bị PCCC) | **Khuyến nghị mạnh** | `[ ]` Có (`...` bộ)<br>`[ ]` Không | `..............` | `[ ]` NO<br>`[ ]` NC<br>`[ ]` COM-NO-NC | `....V / ....A`<br>(Dry / Wet?) | `[ ]` Trống 100%<br>`[ ]` Dùng chung* | `[ ]` Dùng NC<br>`[ ]` Chỉ có NO |
| **`RESET_SILENCE`** (Tắt còi / Đặt lại tủ – nếu có) | Tùy chọn | `[ ]` Có (`...` bộ)<br>`[ ]` Không | `..............` | `[ ]` NO<br>`[ ]` NC<br>`[ ]` COM-NO-NC | `....V / ....A`<br>(Dry / Wet?) | `[ ]` Trống 100%<br>`[ ]` Dùng chung* | `[ ]` Dùng NC<br>`[ ]` Chỉ có NO |
| **Relay mở rộng theo Tầng / Zone** (nếu tủ lắp sẵn board relay) | Tham khảo Phase 2 | `[ ]` Có (`...` kênh)<br>`[ ]` Không | `..............` | `[ ]` NO<br>`[ ]` NC<br>`[ ]` COM-NO-NC | `....V / ....A` | `[ ]` Trống<br>`[ ]` Đang dùng | `..............` |

*\*Lưu ý an toàn:* Nếu tiếp điểm đang **dùng chung** cho tải khác (đặc biệt là tiếp điểm có điện áp – Wet Contact), **tuyệt đối không đấu song song trực tiếp** mà phải bổ sung rơ-le trung gian cách ly theo chỉ định của nhà thầu PCCC.

### 3.2. Kiểm tra Đặc tính Tín hiệu & Nhiễu (Debounce / Chatter)
- **Xác nhận tiếp điểm thực sự là tiếp điểm khô không điện áp (Volt-free / Dry Contact):**
  `[ ]` Đã xác nhận không điện áp (0V) &nbsp; `[ ]` Là tiếp điểm có điện áp (Wet Contact: `..... VDC/VAC`) &nbsp; `[ ]` Chưa đo được
- **Hành vi của tiếp điểm `FIRE_ALARM` khi có cháy và khi bấm Silence / Reset:**
  - Khi bấm **Alarm Silence** (tắt còi), tiếp điểm `FIRE_ALARM` vẫn giữ trạng thái kích hoạt hay nhả về bình thường?
    `[ ]` Vẫn giữ kích hoạt cho đến khi bấm Reset &nbsp; `[ ]` Nhả về bình thường ngay khi bấm Silence &nbsp; `[ ]` Chưa rõ (`UNKNOWN`)
- **Tình trạng nhiễu / chập chờn (Chatter) hoặc báo lỗi giả trong lịch sử 3 tháng gần nhất:**
  - Số lần báo cháy giả / lỗi thoáng qua ghi nhận trong sổ trực 3 tháng gần nhất: `......` lần.
  - Môi trường phòng trực có thiết bị gây nhiễu điện từ (EMI) mạnh ngay sát tủ FACP không (biến tần, tủ điện lực lớn, bộ phát sóng)? `[ ]` Có &nbsp; `[ ]` Không
  - Chiều dài tuyến dây dự kiến từ cầu đấu FACP đến vị trí đặt tủ Edge Gateway: `........` mét (khuyến nghị `< 10m`, dùng cáp bọc giáp chống nhiễu – shielded twisted pair và đi ống bảo vệ riêng).

---

## Phần 4: Khảo sát Sẵn sàng cho Giai đoạn Mở rộng (Phase 2 – Floor/Zone Detail)

> Phần này **không chặn MVP Dry Contact**, nhưng bắt buộc thu thập trong cùng một chuyến khảo sát để làm đầu vào quy hoạch Phase 2 (lấy chi tiết tầng/zone/đầu báo).

### 4.1. Cổng Nối tiếp / Máy in (Serial / Printer Port – RS-232 / RS-485)
- **Tủ FACP có cổng nối tiếp (RS-232 / RS-485 / Printer Port) không?** `[ ]` Có &nbsp; `[ ]` Không &nbsp; `[ ]` Chưa rõ
- **Tình trạng hiện tại của cổng:** `[ ]` Đang trống &nbsp; `[ ]` Đang nối máy in kim/nhiệt &nbsp; `[ ]` Đang nối máy tính/CRT giám sát
- **Cổng có bật chế độ giám sát lỗi máy in (Printer Supervision) không?** `[ ]` Có (rút cáp sẽ báo Fault) &nbsp; `[ ]` Không &nbsp; `[ ]` Chưa rõ
- **Dữ liệu log in ra từ tủ (nếu xem được trên bản in mẫu hoặc màn hình) có chứa các trường sau không?**
  - `[ ]` Thời gian phát sinh (`timestamp` – ngày/giờ/phút/giây)
  - `[ ]` Mã định danh sự kiện / số thứ tự log (`source_event_id` / sequence number)
  - `[ ]` Loại sự kiện rõ ràng (`ALARM`, `TROUBLE`, `SUPERVISORY`, `TEST`, `RESET`)
  - `[ ]` Địa chỉ Loop / Zone / Thiết bị và tên tầng/khu vực (Label tiếng Việt hay tiếng Anh không dấu?)
  - Ghi chú mẫu chuỗi log (nếu chụp/ghi lại được): `................................................................`

### 4.2. Hệ thống Quản lý Tòa nhà (BMS) Hiện hữu
- **Tòa nhà có hệ thống BMS không?** `[ ]` Có &nbsp; `[ ]` Không
- **Nếu có, hãng & model BMS:** `................................................................`
- **BMS hiện đã tích hợp đọc tín hiệu từ FACP chưa?** `[ ]` Đã tích hợp sẵn &nbsp; `[ ]` Chưa tích hợp
- **Giao thức BMS hỗ trợ cho tích hợp chỉ đọc (Read-Only):**
  `[ ]` BACnet/IP &nbsp; `[ ]` Modbus TCP &nbsp; `[ ]` OPC-UA &nbsp; `[ ]` REST API / Webhook &nbsp; `[ ]` Khác: `................`
- **Dữ liệu trên BMS có chi tiết đến tầng/zone/đầu báo và có `timestamp` / `source_event_id` không?**
  `[ ]` Có chi tiết tầng/zone &nbsp; `[ ]` Chỉ mức tòa nhà &nbsp; `[ ]` Có `timestamp` &nbsp; `[ ]` Có `source_event_id` &nbsp; `[ ]` Chưa rõ
- **Độ trễ quan sát thực tế từ lúc FACP báo đến lúc BMS hiển thị (nếu đã tích hợp):** `........` giây (`[ ]` Chưa đo được)
- **Chi phí / điều kiện cấp quyền đọc từ nhà thầu BMS:** `[ ]` Miễn phí / Sẵn sàng &nbsp; `[ ]` Cần mua thêm license &nbsp; `[ ]` Chưa rõ

---

## Phần 5: Khảo sát Hạ tầng Phòng trực PCCC cho Edge Gateway

> Căn cứ `TDR-002` (AWS Singapore `ap-southeast-1`) và `TDR-008` (Outbound-Only TLS 1.3 / mTLS, không mở cổng inbound, tủ khóa có tamper switch).

### 5.1. Nguồn điện & Lưu điện Dự phòng (Power & UPS)
- **Nguồn điện 220VAC tại vị trí dự kiến đặt tủ Edge Gateway:** `[ ]` Có ổ cắm/nguồn riêng &nbsp; `[ ]` Cần kéo thêm nguồn (`....` m)
- **Phòng trực PCCC có nguồn điện máy phát dự phòng (Generator) không?** `[ ]` Có (thời gian chuyển mạch: `....` giây) &nbsp; `[ ]` Không
- **Phòng trực có sẵn UPS tập trung cho thiết bị IT/giám sát không?** `[ ]` Có (công suất dư: `....`) &nbsp; `[ ]` Không (bắt buộc lắp UPS độc lập bên trong/cạnh tủ Gateway)
- **Thời gian lưu điện tối thiểu yêu cầu cho Edge Gateway khi mất điện lưới:** `[ ]` ≥ 2 giờ &nbsp; `[ ]` ≥ 4 giờ &nbsp; `[ ]` ≥ 8 giờ &nbsp; `[ ]` Khác: `....` giờ
- **Lưu ý bắt buộc:** *Tuyệt đối KHÔNG lấy nguồn 24VDC từ ắc-quy của tủ FACP để nuôi Edge Gateway (tránh ảnh hưởng tính toán dung lượng ắc-quy dự phòng PCCC).*

### 5.2. Hạ tầng Mạng LAN / OT-IoT VLAN & Chính sách Firewall
- **Có sẵn cổng mạng Ethernet (RJ45) tại phòng trực PCCC không?** `[ ]` Có (`....` cổng trống) &nbsp; `[ ]` Chưa có (cần kéo cáp: `....` m)
- **IT tòa nhà có thể cấp 01 VLAN riêng biệt (Dedicated OT/IoT VLAN) tách khỏi Wi-Fi cư dân/văn phòng không?**
  `[ ]` Có thể cấp &nbsp; `[ ]` Không có thiết bị quản lý VLAN &nbsp; `[ ]` Cần phê duyệt IT tập đoàn
- **Chính sách Firewall Outbound-Only (Đóng 100% Inbound):**
  - Cho phép kết nối đi ra (Outbound) tới AWS Singapore (`ap-southeast-1`) qua **HTTPS / TLS 1.3 (TCP port `443`)**: `[ ]` Được phép &nbsp; `[ ]` Cần whitelist domain/IP &nbsp; `[ ]` Bị chặn
  - Cho phép kết nối đi ra (Outbound) qua **MQTT over TLS (TCP port `8883`)** (dự phòng nếu dùng): `[ ]` Được phép &nbsp; `[ ]` Bị chặn / Chỉ cho phép port 443
  - Cho phép đồng bộ thời gian **NTP (UDP port `123`)** hoặc có NTP server nội bộ: `[ ]` NTP ngoài &nbsp; `[ ]` NTP nội bộ (`............`) &nbsp; `[ ]` Bị chặn
  - Có sử dụng HTTP Proxy / SSL Inspection (MITM proxy) trên mạng tòa nhà không? `[ ]` Không &nbsp; `[ ]` Có *(Lưu ý: SSL Inspection sẽ làm lỗi mTLS, cần bypass cho Gateway VLAN)*
- **Độ trễ mạng (Ping/HTTPS RTT) thử nghiệm tới AWS Singapore (`ap-southeast-1`)** (nếu đo được tại chỗ): `........` ms

### 5.3. Đo Cường độ Sóng 4G/LTE Đa nhà mạng (Kênh Dự phòng Failover)
> **Đặc biệt quan trọng nếu phòng trực PCCC nằm ở tầng hầm hoặc phòng kín bê tông.** Đo trực tiếp **ngay tại vị trí dự kiến đặt tủ Edge Gateway** (đóng cửa phòng trực như điều kiện vận hành thực tế).

| Nhà mạng di động | Công nghệ bắt được (4G/LTE / 3G / Không có sóng) | Cường độ sóng (RSRP dBm hoặc số vạch) | Tốc độ thử nghiệm (Upload / Download) | Ghi chú (Cần kéo ăng-ten ngoài không?) |
|---|---|---|---|---|
| **Viettel** | `[ ]` 4G/LTE &nbsp; `[ ]` Mất sóng | `........ dBm` (`.../5` vạch) | `.... / .... Mbps` | `[ ]` Đạt &nbsp; `[ ]` Cần ăng-ten rời |
| **VNPT (VinaPhone)** | `[ ]` 4G/LTE &nbsp; `[ ]` Mất sóng | `........ dBm` (`.../5` vạch) | `.... / .... Mbps` | `[ ]` Đạt &nbsp; `[ ]` Cần ăng-ten rời |
| **MobiFone** | `[ ]` 4G/LTE &nbsp; `[ ]` Mất sóng | `........ dBm` (`.../5` vạch) | `.... / .... Mbps` | `[ ]` Đạt &nbsp; `[ ]` Cần ăng-ten rời |

- **Khả năng kéo dây ăng-ten 4G/LTE ngoài (External SMA Antenna)** ra hành lang/khu vực có sóng nếu phòng trực bị che chắn sóng:
  `[ ]` Không cần (sóng tốt tại chỗ) &nbsp; `[ ]` Kéo được (chiều dài cáp dự kiến: `....` m) &nbsp; `[ ]` Khó / Không kéo được

### 5.4. Không gian Lắp đặt Vật lý & An toàn Chống Can thiệp (Physical Security)
- **Vị trí dự kiến treo/đặt tủ Edge Gateway (kích thước dự kiến ~300×400×200mm, tủ kim loại có khóa + công tắc tamper):**
  `[ ]` Treo tường cạnh tủ FACP (cách `....` m) &nbsp; `[ ]` Đặt trong tủ rack IT phòng trực &nbsp; `[ ]` Vị trí khác: `..................`
- **Điều kiện môi trường tại vị trí đặt tủ:**
  - Nhiệt độ phòng ước tính: `.... °C` — Có điều hòa 24/7 không? `[ ]` Có &nbsp; `[ ]` Không
  - Độ ẩm / Nguy cơ thấm dột, bụi bẩn: `[ ]` Khô ráo, sạch &nbsp; `[ ]` Ẩm / Nhiều bụi (cần chuẩn vỏ tủ IP54/IP65)
- **Khả năng đi ống luồn dây bảo vệ (conduit)** từ tủ FACP sang tủ Gateway: `[ ]` Thuận lợi &nbsp; `[ ]` Cần khoan/đục tường (cần duyệt BQL)

---

## Phần 6: Danh mục Ảnh chụp & Tài liệu Cần Thu thập tại Hiện trường

> **Lưu ý bảo mật dữ liệu:** Ảnh chụp mặt tủ, sơ đồ đấu nối và cấu hình mạng thuộc tài liệu kỹ thuật nội bộ của tòa nhà — **chỉ lưu trong kho tài liệu dự án có phân quyền**, không chia sẻ công khai.

| STT | Hạng mục cần thu thập | Đã thu thập? | Tên tệp / Ghi chú |
|---|---|---|---|
| 1 | Ảnh chụp toàn cảnh Phòng trực PCCC và vị trí dự kiến đặt tủ Edge Gateway | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |
| 2 | Ảnh chụp mặt trước tủ FACP (hiển thị rõ màn hình trạng thái & đèn báo) | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |
| 3 | Ảnh chụp cận cảnh **tem nhãn (Nameplate)** ghi Hãng, Model, Serial Number của FACP | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |
| 4 | Ảnh chụp khu vực **cầu đấu tiếp điểm khô (Dry Contact / Relay Terminal Block)** (do kỹ thuật PCCC mở tủ) | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |
| 5 | Ảnh chụp **cổng Serial/Printer** và card mở rộng mạng/BMS (nếu có) trên FACP | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |
| 6 | Ảnh chụp / Bản scan **Sơ đồ đấu nối (Wiring Diagram)** & **Danh sách Zone/Tầng** của tòa nhà | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |
| 7 | Ảnh chụp / Bản sao **Biên bản kiểm định / nghiệm thu PCCC gần nhất** (trang thông tin chung & thời hạn) | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |
| 8 | Ảnh chụp màn hình **đo cường độ sóng 4G/LTE** (Field Test / Speedtest) tại vị trí đặt tủ Gateway | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |
| 9 | Bản chụp **mẫu log sự kiện** in ra từ máy in hoặc hiển thị trên màn hình FACP/BMS (nếu có, cho Phase 2) | `[ ]` Đã có &nbsp; `[ ]` Chưa | `..........................` |

---

## Phần 7: Đánh giá Điều kiện Go / No-Go cho MVP Dry Contact & Xác nhận Khảo sát

### 7.1. Bảng Kiểm tra Điều kiện Go / No-Go (Phase 1 MVP – Building-Level Dry Contact)

| Mã tiêu chí | Tiêu chí bắt buộc (Mandatory Gate Criteria) | Kết quả | Ghi chú / Biện pháp khắc phục nếu `NO` |
|---|---|---|---|
| `GNG-01` | **Pháp lý & Bảo hành PCCC:** Ban Quản lý và Nhà thầu bảo trì PCCC đồng thuận phương án đấu nối đọc tiếp điểm khô cách ly quang, không ảnh hưởng bảo hành/kiểm định PCCC. | `[ ]` ĐẠT (GO)<br>`[ ]` CHƯA ĐẠT (NO-GO) | `................................................` |
| `GNG-02` | **Tín hiệu Báo cháy (`FIRE_ALARM`):** Có sẵn ít nhất 01 tiếp điểm khô dự phòng độc lập (hoặc phương án rơ-le cách ly được nhà thầu PCCC duyệt) cho báo cháy chung toàn tòa nhà. | `[ ]` ĐẠT (GO)<br>`[ ]` CHƯA ĐẠT (NO-GO) | `................................................` |
| `GNG-03` | **Tín hiệu Lỗi (`FAULT_TROUBLE`):** Có sẵn ít nhất 01 tiếp điểm khô dự phòng cho lỗi kỹ thuật chung của tủ FACP. | `[ ]` ĐẠT (GO)<br>`[ ]` CHƯA ĐẠT (NO-GO) | `................................................` |
| `GNG-04` | **Kết nối Mạng Outbound-Only:** Có tối thiểu 01 kênh truyền tin cậy (LAN VLAN mở Outbound TCP 443 **và/hoặc** sóng 4G/LTE ổn định sau khi lắp ăng-ten nếu cần) kết nối được tới AWS Singapore (`ap-southeast-1`). | `[ ]` ĐẠT (GO)<br>`[ ]` CHƯA ĐẠT (NO-GO) | `................................................` |
| `GNG-05` | **Nguồn điện & Lưu điện:** Có nguồn 220VAC và phương án UPS độc lập (không lấy nguồn từ ắc-quy FACP) đảm bảo duy trì hoạt động Gateway khi mất điện lưới. | `[ ]` ĐẠT (GO)<br>`[ ]` CHƯA ĐẠT (NO-GO) | `................................................` |
| `GNG-06` | **An toàn Vật lý:** Có vị trí lắp đặt tủ Edge Gateway có khóa và công tắc tamper trong khu vực kiểm soát ra vào của phòng trực PCCC. | `[ ]` ĐẠT (GO)<br>`[ ]` CHƯA ĐẠT (NO-GO) | `................................................` |

### 7.2. Kết luận Khảo sát
- **Kết luận tổng thể cho Phase 1 MVP (Dry Contact Building-level):**
  `[ ]` **GO** (Đạt toàn bộ 6 tiêu chí `GNG-01` đến `GNG-06` — Đủ điều kiện chuyển sang Phase 1 Design)
  `[ ]` **CONDITIONAL GO** (Cần bổ sung hạng mục nhỏ như kéo ăng-ten 4G / lắp thêm rơ-le trung gian / xin văn bản xác nhận PCCC trước khi lắp đặt)
  `[ ]` **NO-GO** (Chưa đủ điều kiện triển khai — Cần xử lý vấn đề chặn đứng nêu bên dưới)
- **Mức độ sẵn sàng cho Phase 2 (Floor/Zone Detail):**
  `[ ]` Sẵn sàng qua Serial/Printer RX-only &nbsp; `[ ]` Sẵn sàng qua BMS Read-Only &nbsp; `[ ]` Cần nâng cấp card/license hãng &nbsp; `[ ]` Chưa khả thi (tủ Conventional không có relay theo zone)
- **Các vấn đề tồn đọng / Hành động tiếp theo (Action Items):**
  1. `........................................................................................................................`
  2. `........................................................................................................................`
  3. `........................................................................................................................`

### 7.3. Khối Ký Xác nhận Khảo sát Thực địa

> Các bên dưới đây xác nhận các thông tin kỹ thuật ghi nhận trong biểu mẫu này phản ánh đúng hiện trạng khảo sát tại thời điểm thực hiện và không có bất kỳ can thiệp làm thay đổi trạng thái vận hành của hệ thống báo cháy tòa nhà.

| Vai trò | Họ và tên | Đơn vị / Chức vụ | Chữ ký & Ngày |
|---|---|---|---|
| **Kỹ sư Khảo sát (FAM)** | `........................` | `........................` | `........................` |
| **Đại diện Ban Quản lý Tòa nhà** | `........................` | `........................` | `........................` |
| **Đại diện Nhà thầu Bảo trì PCCC** | `........................` | `........................` | `........................` |
| **Đại diện IT / Kỹ thuật Tòa nhà** | `........................` | `........................` | `........................` |
