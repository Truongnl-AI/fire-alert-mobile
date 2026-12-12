# Database Migrations & Seeds – Fire Alert Mobile System (`FAM`)

Thư mục này chứa toàn bộ SQL migration và dữ liệu mẫu Trial/Dev cho **PostgreSQL 16** (AWS RDS `ap-southeast-1` / Local Docker), tuân thủ nghiêm ngặt `docs/design/DATABASE_DESIGN_AND_ERD.md` và **Contract Freeze #2**.

## 1. Cấu trúc thư mục

```text
src/backend/db/
├── migrations/
│   ├── 001_initial_schema.sql               # Extensions, Canonical ENUMs, 15 bảng, Constraints & Indexes
│   └── 002_partitions_and_immutability.sql  # Partitions 2026-12..2027-03 + DEFAULT, Append-Only Triggers, Role Revoke
├── seeds/
│   └── 001_trial_seed.sql                   # Dữ liệu mẫu idempotent cho Local/Trial (KHÔNG chạy trên Production)
└── README.md
```

## 2. Thứ tự thực thi (PostgreSQL 16)

Chạy tuần tự các file SQL bằng `psql` (yêu cầu kết nối tới database PostgreSQL 16 đã tạo sẵn):

```powershell
# Biến môi trường kết nối (ví dụ Local Docker)
$env:PGHOST = "localhost"
$env:PGPORT = "5432"
$env:PGDATABASE = "fam_trial"
$env:PGUSER = "postgres"

# Bước 1: Khởi tạo Schema (15 bảng, ENUMs, Idempotency & Hot-path Indexes)
psql -v ON_ERROR_STOP=1 -f "src/backend/db/migrations/001_initial_schema.sql"

# Bước 2: Khởi tạo Monthly Partitions (2026-12..2027-03 + DEFAULT) & Trigger bất biến
psql -v ON_ERROR_STOP=1 -f "src/backend/db/migrations/002_partitions_and_immutability.sql"

# Bước 3 (CHỈ Local/Trial/Staging): Nạp dữ liệu mẫu BLD-TRIAL-001 & GW-TRIAL-001
psql -v ON_ERROR_STOP=1 -f "src/backend/db/seeds/001_trial_seed.sql"
```

## 3. Kiểm tra nhanh sau khi Migration

```sql
-- Kiểm tra đủ 15 bảng lõi (không tính các bảng partition con)
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename NOT SIMILAR TO '%_(202[6-9]_[0-1][0-9]|default)'
ORDER BY tablename;

-- Kiểm tra các partition đã tạo cho 3 bảng phân vùng
SELECT inhparent::regclass AS parent_table, inhrelid::regclass AS partition_name
FROM pg_inherits
WHERE inhparent IN ('raw_integration_events'::regclass, 'delivery_records'::regclass, 'audit_logs'::regclass)
ORDER BY 1, 2;

-- Kiểm tra seed Trial
SELECT building_code, name FROM buildings WHERE building_code = 'BLD-TRIAL-001';
SELECT gateway_code, status, connectivity_status FROM gateways WHERE gateway_code = 'GW-TRIAL-001';
SELECT source_channel_code, mapped_event_type FROM gateway_channel_mappings ORDER BY source_channel_code;
SELECT email, role FROM users ORDER BY role;
SELECT platform, token_status FROM mobile_devices;
```

## 4. Bảo trì Partition hàng tháng

Sử dụng hàm `create_monthly_partitions(DATE)` đã tạo trong `002_partitions_and_immutability.sql` để tạo trước partition cho các tháng kế tiếp (khuyến nghị tạo trước 3 tháng qua cron job ngày 1 hàng tháng):

```sql
SELECT create_monthly_partitions(DATE '2027-04-01');
SELECT create_monthly_partitions(DATE '2027-05-01');
SELECT create_monthly_partitions(DATE '2027-06-01');
```

## 5. Lưu ý An toàn & Bảo mật

- **Tuyệt đối không chạy `001_trial_seed.sql` trên Production.**
- Các trường `password_hash`, `cert_fingerprint_sha256` và `push_token` trong `001_trial_seed.sql` đều là **placeholder/mock không có giá trị xác thực thật**. Ở môi trường dev/trial, cập nhật `password_hash` bằng script bootstrap nội bộ hoặc biến môi trường local.
- Mọi thao tác `UPDATE` / `DELETE` trên `raw_integration_events` và `audit_logs` đều bị chặn bởi trigger `BEFORE UPDATE OR DELETE` (`ERRCODE = '42501'`). Khi cần dọn dữ liệu quá hạn lưu nóng, sử dụng `ALTER TABLE ... DETACH PARTITION ... CONCURRENTLY` sau khi đã archive sang S3 Object Lock (WORM).
