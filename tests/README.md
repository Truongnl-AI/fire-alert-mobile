# BỘ KIỂM THỬ TỰ ĐỘNG – FIRE ALERT MOBILE SYSTEM (`tests/`)

**Giai đoạn:** Phase 2 – Sprint 1 Verification (`FAM-QA-S1`)  
**Tài liệu chiến lược tham chiếu:** [`docs/design/TEST_STRATEGY.md`](../docs/design/TEST_STRATEGY.md) (`FAM-DES-QA`)

---

## 1. Cấu trúc Bộ Kiểm thử Hiện tại

| Tệp kiểm thử | Công cụ | Chế độ chạy | Phạm vi bao phủ |
|---|---|---|---|
| `src/backend/tests/sprint1.spec.ts` | `Vitest` + Fastify `app.inject(...)` | `STORAGE_MODE=memory` (không mở cổng TCP thật, không cần PostgreSQL ngoài) | Toàn bộ kịch bản lõi Sprint 1: `SIM-01` → `SIM-08` và `FM-01`, `FM-02`, `FM-03`, `FM-04`, `FM-06` |

---

## 2. Danh mục Kịch bản đã Triển khai trong `sprint1.spec.ts`

1. **`SIM-01` – Normal `FIRE_ALARM` E2E & 4-Stage Observability:**
   - Gửi sự kiện `FIRE_ALARM` có chữ ký HMAC hợp lệ từ Gateway → `202 Accepted` → Outbox đẩy vào 2 hàng đợi cô lập `APNs` & `FCM` → `ACCEPTED_BY_PUSH_PROVIDER`.
   - Mobile gọi `/api/v1/mobile/alerts/:deliveryId/receipt` → `DELIVERED_TO_DEVICE_APP`; gọi `/api/v1/mobile/alerts/:deliveryId/ack` → `ACKNOWLEDGED_BY_USER`.
   - Kiểm tra báo cáo 4 trạng thái tại `/api/v1/admin/events/:alarmEventId/deliveries` và xác minh tuyên bố **kênh thông báo bổ trợ** tại `/api/v1/mobile/alerts/active`.
2. **`SIM-02` – Physical Debounce (`250 ms`):**
   - Kiểm thử `DryContactDebouncer` (`src/gateway/src/debouncer.ts`) với `vi.useFakeTimers()`: lọc toàn bộ nhiễu tiếp điểm `< 250 ms` và chỉ phát đúng 1 tín hiệu khi ổn định `≥ 250 ms`.
3. **`SIM-03` / `FM-02` – 2-Tier Deduplication:**
   - Tier-1: Trùng `(gateway_id, source_event_id)` → `DEDUP_SUPPRESSED_TIER1`.
   - Tier-2: Lặp lại sự kiện cùng ngữ nghĩa trong cửa sổ `30 s` → `DEDUP_SUPPRESSED_TIER2`, `deliveries_created = 0`, không spam push.
4. **`SIM-04` / `FM-01A` – Heartbeat & Watchdog (`90 s`):**
   - `POST /api/v1/gateway/heartbeat` giữ trạng thái `ONLINE`.
   - Quá ngưỡng `90 s` không có heartbeat → `WatchdogService` chuyển `OFFLINE`, tạo Ops alert `GATEWAY_OFFLINE`, và **tuyệt đối không** phát `FIRE_ALARM`.
   - Heartbeat kế tiếp khôi phục `ONLINE` và ghi nhận `GATEWAY_RECOVERED`.
5. **`SIM-05` / `FM-01B` – Hard Stale Replay Cutoff (`> 300 s`):**
   - Sự kiện có `occurred_at` cũ hơn `300 s` bị gắn `STALE_REPLAY` + Ops alert, **0** push gửi tới cư dân.
6. **`SIM-06` / `FM-03` – `UNKNOWN_EVENT` Safety Guard:**
   - Mã kênh/tín hiệu chưa ánh xạ (`CH99` / `UNMAPPED_VENDOR_SIGNAL`) luôn phân loại là `UNKNOWN_EVENT` (`ROUTED_TO_OPS_REVIEW`), không bao giờ thành `FIRE_ALARM`, **0** push gửi tới cư dân.
7. **`SIM-07` – Security, Anti-Replay, Instant Kill-Switch & RBAC Contract Freeze #4:**
   - Sai chữ ký HMAC → `401`; sai `X-Gateway-Cert-Fp` → `403` (`GATEWAY_CERT_MISMATCH`); replay `sequence_no` → `409` (`SEQUENCE_REPLAY_REJECTED`).
   - `OPERATOR` gọi Kill-Switch hoặc Maintenance Mode → `403` (`FORBIDDEN`).
   - `BUILDING_ADMIN` thiếu `X-MFA-Token` → `403` (`MFA_REQUIRED`).
   - `BUILDING_ADMIN` + MFA kích hoạt Kill-Switch → chặn ngay sự kiện tiếp theo của Gateway (`403 GATEWAY_REVOKED`).
8. **`SIM-08` – Maintenance Mode, `TEST_DRILL`, Out-of-Order `RESET_SILENCE` & `ALL_CLEAR`:**
   - Maintenance Mode `> 4h` (`241 phút`) bị từ chối (`409`); TTL hợp lệ `2h` (`120 phút`) chuyển `FIRE_ALARM` thành `TEST_DRILL` và chặn push tới `END_USER`.
   - `OPERATOR` + MFA kích hoạt `TEST_DRILL` thành công.
   - `RESET_SILENCE` có `sequence_no`/timestamp cũ hơn bị bỏ qua (`OUT_OF_ORDER_IGNORED`), không làm tắt `ACTIVE_FIRE`.
   - `RESET_SILENCE` hợp lệ chuyển sang `SILENCED` (không tự `ALL_CLEAR`); `OPERATOR` + MFA xác nhận `ALL_CLEAR` chuyển sang `RESOLVED_ALL_CLEAR`.
9. **`FM-04` / `FM-06` – Bulkhead Isolation, DLQ & Permanent Token Invalidation:**
   - Lỗi tạm thời FCM (`503`) không làm nghẽn hàng đợi APNs; hết 3 lần retry chuyển vào `fcmDlq` trong khi `apnsDlq` rỗng.
   - Token lỗi vĩnh viễn (`410 Gone` / `UNREGISTERED`) chuyển ngay sang `FAILED_PERMANENT` ở lần thử đầu tiên (0 retry) và vô hiệu hóa token (`INVALID`).

---

## 3. Hướng dẫn Chạy Bộ Kiểm thử (Windows PowerShell)

```powershell
cd "D:\AI-DEVELOPMENT\Projects-AI\Fire Alram\src\backend"
npm install
npm test
```

Kiểm tra kiểu TypeScript:

```powershell
cd "D:\AI-DEVELOPMENT\Projects-AI\Fire Alram\src\backend"
npm run typecheck
```

---

## 4. Hạng mục Kiểm thử cho Sprint Tiếp theo (Gate 2)
- Kiểm thử tích hợp với **PostgreSQL 16 thật** (`STORAGE_MODE=postgres`, migrations `001`/`002`, seed `001_trial_seed.sql`).
- Kiểm thử **`FM-05`** trên tối thiểu **5 thiết bị di động vật lý** (iOS + Pixel, Samsung, Xiaomi, Oppo).
- Kiểm thử **`FM-07`** đa tòa nhà/đa zone và **Load/Stress/Soak Test** (1.000–5.000 thiết bị mô phỏng trên AWS Staging `ap-southeast-1`).
