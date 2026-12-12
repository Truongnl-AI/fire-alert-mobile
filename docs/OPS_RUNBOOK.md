# Sổ Tay Vận Hành & Ứng Phó Sự Cố (Operations Runbook)

**Mã tài liệu:** `FAM-OPS-001`  
**Dự án:** Fire Alert Mobile System (`FAM`)  
**Môi trường áp dụng:** AWS Singapore (`ap-southeast-1`) – `trial` & `prod`  
**Tham chiếu:** [INFRASTRUCTURE_DESIGN.md](./design/INFRASTRUCTURE_DESIGN.md), [DEPLOYMENT_STRATEGY.md](./design/DEPLOYMENT_STRATEGY.md), [SITE_SURVEY_CHECKLIST.md](./SITE_SURVEY_CHECKLIST.md)  

> [!CAUTION]
> **Ranh giới An toàn PCCC Bắt buộc:**  
> Ứng dụng `FAM` chỉ là **kênh thông báo bổ trợ**. Khi xử lý sự cố vận hành (mất Gateway, lỗi Cloud, rollback), **TUYỆT ĐỐI KHÔNG** hướng dẫn nhân sự hiện trường tác động vào tủ báo cháy trung tâm (`FACP`), ngắt còi/đèn báo động hay tháo đấu nối PCCC đã kiểm định. Mọi thao tác vật lý gần `FACP` chỉ do nhà thầu PCCC có chứng chỉ thực hiện.

---

## Ngưỡng chuẩn vận hành (Canonical Thresholds)

| Thông số | Giá trị chuẩn | Mức độ cảnh báo |
| :--- | :--- | :---: |
| Chu kỳ Heartbeat Gateway | `30 giây` | Bình thường |
| Ngưỡng `GATEWAY_OFFLINE` | **`> 90 giây`** không nhận heartbeat | **P1 – Critical** |
| Hard Stale Cutoff (Push TTL) | **`300 giây` (5 phút)** | **Cấm replay Push quá hạn** |
| Độ sâu SQS DLQ (`apns`/`fcm`) | **`> 0`** message | **P1 – Critical** |
| Thời gian hiệu lực Kill-Switch | **`< 5 giây`** | **P1 – Security** |
| Cảnh báo hết hạn Chứng chỉ | **`30 / 14 / 7 ngày`** | **P3 → P2 → P1** |
| Mục tiêu Rollback ECS | **`< 3 phút`** | P1 Incident |

---

## 1. Xử lý Cảnh báo `GATEWAY_OFFLINE > 90s` (P1 – Critical)

### Dấu hiệu kích hoạt
- CloudWatch Alarm `FAM-Gateway-Offline` kích hoạt hoặc Admin Portal hiển thị Gateway chuyển sang trạng thái `OFFLINE` (`last_heartbeat_age > 90s`).

### Các bước Triage (Thực hiện trong 5 phút đầu)
1. **Kiểm tra phạm vi ảnh hưởng (1 tòa nhà hay toàn hệ thống?):**
   - Mở CloudWatch Dashboard `FAM-Executive-Health` và Admin Portal → tab `Gateways`.
   - Nếu **tất cả** Gateway đồng loạt `OFFLINE`: Kiểm tra ngay `ALB` Target Health, `ECS` tasks và `RDS` trên AWS `ap-southeast-1` (chuyển sang Quy trình 5 nếu do lỗi vừa deploy).
   - Nếu **chỉ 1 tòa nhà** `OFFLINE`: Tiếp tục Bước 2.
2. **Kiểm tra trạng thái bảo trì & Kill-Switch:**
   - Xác minh trên Admin Portal xem tòa nhà có đang ở `MAINTENANCE_MODE` (tối đa 4 giờ) hoặc Gateway có vừa bị kích hoạt `Kill-Switch` không.
3. **Kiểm tra nhật ký gần nhất của Gateway (CloudWatch Logs `/fam/{env}/ecs`):**
   - Tìm `gateway_id` trong 15 phút gần nhất để xem trạng thái `wan_interface` (`LAN` vs `4G`), trạng thái nguồn (`AC` vs `UPS_BATTERY`), hoặc lỗi TLS/mTLS handshake (`403`/`495`).
4. **Liên hệ Phòng trực Bảo vệ / BQL tòa nhà (trong vòng 10 phút):**
   - Yêu cầu kiểm tra trực quan (không chạm tủ `FACP`):
     - Đèn nguồn `UPS` và đèn nguồn `Integration Gateway` có sáng không?
     - Cáp mạng LAN tòa nhà có bị rút/mất Internet không?
     - Đèn tín hiệu sóng 4G/5G trên modem dự phòng có sáng không?
5. **Khắc phục & Đóng sự cố:**
   - Nếu mất mạng LAN + nghẽn 4G: Khởi động lại router/modem của Gateway (chỉ phần Gateway, không chạm `FACP`).
   - Xác nhận Gateway gửi lại `heartbeat` liên tục ổn định ít nhất 3 chu kỳ (`90s`) trên Admin Portal.
   - Ghi nhận nguyên nhân vào nhật ký sự cố. **Lưu ý:** Mọi sự kiện báo cháy lưu đệm trên Gateway quá **`300s`** khi kết nối lại sẽ tự động bị đánh dấu `STALE_DROPPED` (chỉ lưu Audit Log, **không** gửi Push để tránh hoảng loạn giả).

---

## 2. Điều tra & Replay An toàn khi `SQS DLQ > 0` (P1 – Critical)

### Dấu hiệu kích hoạt
- CloudWatch Alarm `fam-{env}-dlq-non-empty-fam-push-apns` hoặc `fam-push-fcm` chuyển trạng thái `ALARM` (`ApproximateNumberOfMessagesVisible > 0`).

### Quy tắc An toàn Cứng (Hard Safety Rule)
> [!WARNING]
> **HARD STALE CUTOFF `> 300s`:**  
> **TUYỆT ĐỐI KHÔNG** redrive/replay message báo cháy từ DLQ về main queue để gửi Push nếu `event_occurred_at` (hoặc `ingested_at`) đã cũ hơn **`300 giây` (5 phút)**. Việc gửi Push báo cháy trễ sẽ gây hoảng loạn giả và sơ tán nhầm tại tòa nhà.

### Các bước Điều tra & Xử lý
1. **Đọc thử message trong DLQ (không xóa ngay):**
   ```bash
   aws sqs receive-message \
     --region ap-southeast-1 \
     --queue-url "<DLQ_URL>" \
     --max-number-of-messages 5 \
     --attribute-names All \
     --message-attribute-names All
   ```
2. **Kiểm tra nguyên nhân gốc (Root Cause) trên CloudWatch Logs theo `correlation_id`:**
   - Lỗi `401/403` từ APNs/FCM → Khóa `.p8` / FCM Service Account bị thu hồi hoặc hết hạn (xem Quy trình 4).
   - Lỗi `429/5xx` kéo dài từ Apple/Google → Kiểm tra Apple System Status / Firebase Status; xác minh Bulkhead không làm ảnh hưởng nền tảng còn lại.
   - Lỗi payload schema/poison pill → Ghi nhận bug để Backend xử lý.
3. **Phân loại và Xử lý từng message trong DLQ:**
   - **Trường hợp A – Message đã quá hạn (`now - occurred_at > 300s`):**
     1. Xuất toàn bộ nội dung message + `correlation_id` lưu vào hồ sơ sự cố / S3 Audit Archive.
     2. **KHÔNG** đẩy ngược về main queue.
     3. Xóa message khỏi DLQ (`delete-message`) sau khi đã xác nhận lưu trữ, đưa Alarm về `OK`.
   - **Trường hợp B – Sự cố cháy vẫn đang `ACTIVE` và message còn mới (`≤ 300s`) + nguyên nhân gốc đã được sửa:**
     1. Thực hiện **SQS StartMessageMoveTask (Redrive)** hoặc gửi lại có kiểm soát từ DLQ về main queue.
     2. Theo dõi CloudWatch Metrics xác nhận `ACCEPTED_BY_PUSH_PROVIDER` tăng trở lại và DLQ về `0`.

---

## 3. Quy trình Kích hoạt Instant Kill-Switch `< 5s` (Nghi ngờ Gateway bị Xâm nhập)

### Khi nào kích hoạt ngay lập tức?
- Phát hiện lưu lượng báo cháy giả bất thường từ 1 `gateway_id` cụ thể (nghi ngờ giả mạo/chiếm quyền thiết bị).
- Phát hiện cảnh báo bất thường về chứng chỉ `mTLS` hoặc truy cập vật lý trái phép vào tủ chứa Gateway tại tòa nhà.

### Bước 1: Cô lập tức thì (`< 5 giây` – Ngăn chặn Blast Radius)
- **Cách 1 (Admin Portal – Ưu tiên):** Đăng nhập Admin Portal (bắt buộc MFA) → `Gateways` → Chọn `gateway_id` nghi vấn → Bấm **`ACTIVATE KILL-SWITCH`** → Nhập lý do sự cố → Xác nhận.
- **Cách 2 (API khẩn cấp nếu Portal gián đoạn):**
  ```bash
  curl -X POST "https://api.fam.<domain>/api/v1/gateways/<GATEWAY_ID>/kill-switch" \
    -H "Authorization: Bearer <SUPER_ADMIN_JWT>" \
    -H "Content-Type: application/json" \
    -d '{"reason": "Suspected gateway compromise - incident #INC-XXX"}'
  ```
- **Xác minh hiệu lực (`< 5 giây`):** Kiểm tra CloudWatch Logs xác nhận mọi request tiếp theo từ `gateway_id` đó bị từ chối ngay với mã `403 GATEWAY_REVOKED` và không có sự kiện mới nào được đẩy vào `SQS`.

### Bước 2: Thu hồi tầng mạng & Thông báo hiện trường (trong 15 phút)
1. **Thu hồi chứng chỉ mTLS:** Loại bỏ leaf certificate của Gateway khỏi `ALB Trust Store` (hoặc cập nhật CRL) để chặn ngay từ lớp TLS handshake.
2. **Thông báo BQL tòa nhà:** Xác nhận kênh ứng dụng của tòa nhà tạm ngưng để kiểm tra an ninh; nhắc lại hệ thống còi/đèn báo cháy `FACP` tại tòa nhà vẫn hoạt động độc lập bình thường.
3. **Bảo toàn bằng chứng:** Không xóa `raw_integration_events` hoặc `audit_logs` (trên `prod` đã được bảo vệ bởi `S3 Object Lock WORM`).
4. **Khôi phục an toàn:** Chỉ gỡ `Kill-Switch` sau khi thay thế/cài lại phần cứng Gateway với cặp khóa **TPM 2.0 / Secure Element mới** và cấp phát chứng chỉ mTLS mới.

---

## 4. Xoay vòng Chứng chỉ APNs / FCM / mTLS (Alarms `30 / 14 / 7 ngày`)

| Ngưỡng cảnh báo | Mức độ | Hành động bắt buộc |
| :--- | :---: | :--- |
| **`≤ 30 ngày`** | **P3** | Tạo ticket xoay vòng chứng chỉ theo lịch bảo trì tuần tới. |
| **`≤ 14 ngày`** | **P2** | Leo thang cho Technical Lead & AWS Engineer; hoàn tất xoay vòng trong vòng 72 giờ. |
| **`≤ 7 ngày`** | **P1** | Xử lý khẩn cấp ngay trong ngày; không để chứng chỉ hết hạn gây ngưng hàng loạt. |

### Quy trình Xoay vòng Không Gián đoạn (Zero-Downtime Rotation)
1. **Gateway mTLS Client Cert / CA:**
   - Bước 1: Thêm Intermediate CA / Certificate mới vào `ALB Trust Store` (chạy song song cũ + mới).
   - Bước 2: Cấp phát chứng chỉ mới cho Gateway (qua quy trình OTA bảo mật hoặc bảo trì thực địa) và xác minh `heartbeat` dùng serial mới.
   - Bước 3: Sau khi 100% Gateway chuyển sang chứng chỉ mới, gỡ chứng chỉ cũ khỏi Trust Store.
2. **APNs Auth Key (`.p8`) & FCM Service Account:**
   - Tạo khóa mới trên Apple Developer Portal / Google Cloud IAM (giữ khóa cũ còn hiệu lực trong thời gian chuyển đổi).
   - Cập nhật secret mới vào `AWS Secrets Manager` (mã hóa KMS).
   - Thực hiện rolling restart `fam-api-service` / `fam-worker-service` trên ECS và xác nhận gửi thử nghiệm push `DRILL` thành công.
   - Thu hồi khóa cũ trên Apple/Google sau khi xác nhận 24 giờ không còn lỗi `401/403`.

---

## 5. Rollback Ứng dụng ECS (`< 3 phút`) & Khôi phục DB An toàn

### 5.1. Rollback Backend trên ECS Fargate (`< 3 phút`)
> ECS đã bật sẵn **Deployment Circuit Breaker (`rollback = true`)** để tự hoàn nguyên khi task mới không qua được health check `/health/ready`. Nếu lỗi logic chỉ phát hiện sau khi deploy ổn định, thực hiện rollback thủ công:

```bash
# 1. Xem danh sách revision gần nhất của Task Definition
aws ecs list-task-definitions \
  --region ap-southeast-1 \
  --family-prefix fam-<env>-api \
  --sort DESC \
  --max-items 5

# 2. Hoàn nguyên về revision ổn định trước đó (ví dụ revision N-1)
aws ecs update-service \
  --region ap-southeast-1 \
  --cluster fam-<env>-cluster \
  --service fam-<env>-api-service \
  --task-definition fam-<env>-api:<PREVIOUS_REVISION>

# 3. Chờ dịch vụ ổn định và xác minh /health/ready
aws ecs wait services-stable \
  --region ap-southeast-1 \
  --cluster fam-<env>-cluster \
  --services fam-<env>-api-service
```

### 5.2. Khôi phục Database an toàn (Expand-Contract Policy)
- **TUYỆT ĐỐI KHÔNG chạy `down` migration có lệnh `DROP TABLE` / `DROP COLUMN` / `DELETE`** trên các bảng sự kiện & kiểm toán (`raw_integration_events`, `normalized_alarm_events`, `audit_logs`).
- Vì mọi migration tuân thủ chuẩn **Expand-Contract**, khi rollback code ECS về phiên bản `N-1`, code cũ vẫn chạy bình thường trên schema mới → ưu tiên **Rollback App trước**, sau đó viết **Forward-Fix Migration** ở bản phát hành kế tiếp.
- Chỉ thực hiện **RDS Point-in-Time Recovery (PITR)** sang một instance mới khi xảy ra hỏng dữ liệu nghiêm trọng và bắt buộc có phê duyệt bằng văn bản của Incident Commander.

---

## 6. Checklist Chuyển từ Shadow Mode (`7–14 ngày`) sang Pilot Go-Live

Không được phép onboard cư dân vào một tòa nhà nếu chưa hoàn tất 100% các mục sau:

- [ ] **Phase 0.5 Site Survey hoàn tất:** Đã có đủ biên bản `SITE_SURVEY_CHECKLIST.md` và xác nhận đấu nối cách ly 1 chiều (Read-Only) có chữ ký nhà thầu PCCC (`PCCC_CONTRACTOR_CONFIRMATION_TEMPLATE.md`).
- [ ] **Shadow Mode Soak Test (`7–14 ngày`):** Gateway chạy ổn định liên tục trên `prod` với uptime `≥ 99.5%`, `0` lỗi mất sự kiện, `0` message tồn đọng trong `SQS DLQ`, chỉ gửi cảnh báo tới nhóm test BQL/QA.
- [ ] **Kiểm thử dự phòng thực địa:** Đã test rút cáp LAN (chuyển mạch 4G/5G không kích hoạt `GATEWAY_OFFLINE > 90s`) và test ngắt nguồn lưới (UPS duy trì hoạt động ổn định).
- [ ] **QA Gate 2 & Bảo mật:** Đã pass test `debounce (250ms)` / `dedup (30s)` / `Hard Stale Cutoff (300s)`, test **Instant Kill-Switch `< 5s`**, xác minh `MFA` bắt buộc trên Admin Portal và `S3 Object Lock WORM` trên `prod`.
- [ ] **Cảnh báo & Rollback đã diễn tập:** Đã kích hoạt thử tất cả CloudWatch Alarms (`GATEWAY_OFFLINE`, `DLQ > 0`, `ALB 5xx`, `Cert Expiry`) tới kênh On-Call và diễn tập thành công ECS Rollback `< 3 phút`.
- [ ] **Đào tạo & Ký duyệt Go-Live:** BQL tòa nhà đã được hướng dẫn sử dụng `Drill Mode` & `Maintenance Mode` (mặc định 2h, tối đa 4h), nắm rõ cảnh báo ứng dụng chỉ là kênh bổ trợ, và có chữ ký phê duyệt Go-Live từ Stakeholder & Technical Lead.
