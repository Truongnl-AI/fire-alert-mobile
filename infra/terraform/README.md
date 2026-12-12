# Hạ Tầng AWS Terraform IaC – Fire Alert Mobile System (`FAM`)

**Phiên bản Terraform yêu cầu:** `>= 1.6.0` | **Provider:** `hashicorp/aws ~> 5.0` | **Region chuẩn:** `ap-southeast-1` (Singapore)  
**Tham chiếu thiết kế:** [INFRASTRUCTURE_DESIGN.md](../../docs/design/INFRASTRUCTURE_DESIGN.md)

> [!IMPORTANT]
> **Trạng thái hiện tại (Offline IaC Only):**  
> Bộ mã Terraform này được xây dựng phục vụ kiểm tra tĩnh và sẵn sàng triển khai khi được phê duyệt. **Chưa có bất kỳ tài nguyên AWS nào được khởi tạo (`terraform apply` CHƯA được chạy).** Không chạy `terraform apply` nếu chưa có phê duyệt ngân sách, cấu hình remote state backend và Manual Approval Gate.

---

## 1. Cấu trúc thư mục

```text
infra/terraform/
├── modules/
│   ├── vpc/           # 3-tier VPC (Public / Private App / Private DB), NAT (1 trial / 2 prod), S3 Gateway Endpoint
│   ├── sqs/           # Bulkhead SQS + DLQ (fam-push-apns, fam-push-fcm, fam-fallback-sms), KMS, maxReceiveCount=4
│   ├── rds/           # PostgreSQL 16, KMS, rds.force_ssl=1, Secrets Manager managed password, optional Multi-AZ & RDS Proxy
│   ├── ecs/           # ECS Fargate cluster, ALB + TLS 1.3, Least-Privilege SGs, CloudWatch Logs + Alarms (DLQ > 0, ALB 5xx)
│   └── admin-portal/  # Private S3 + CloudFront OAC + SPA fallback (403/404 -> /index.html)
└── environments/
    ├── trial/         # Profile thử nghiệm tối ưu chi phí: Single-AZ, 1 NAT, backup 7 ngày, không RDS Proxy, không Redis
    └── prod/          # Profile Production HA: Multi-AZ, 2 NAT, backup 35 ngày, RDS Proxy, S3 Object Lock WORM audit bucket
```

---

## 2. So sánh nhanh 2 Profile (`trial` vs `prod`)

| Thuộc tính | `environments/trial` | `environments/prod` |
| :--- | :--- | :--- |
| **AWS Region** | `ap-southeast-1` | `ap-southeast-1` |
| **Private App Subnets / NAT** | Single-AZ (1 subnet, 1 NAT) | Multi-AZ (2 subnets, 2 NAT HA) |
| **ECS Fargate (`fam-api`)** | `1 task` (0.5 vCPU, 1 GB RAM) | `2 tasks` Multi-AZ (1 vCPU, 2 GB RAM) |
| **RDS PostgreSQL 16** | `db.t4g.micro`, Single-AZ, backup 7 ngày | `db.t4g.medium`, **Multi-AZ + RDS Proxy**, backup 35 ngày |
| **Redis** | **Không dùng** (theo Contract Freeze #3) | **Không dùng** (mở rộng sau nếu cần) |
| **Audit Archive WORM** | Không bật | **S3 Object Lock (`GOVERNANCE`, 365 ngày)** |
| **CloudWatch Logs Retention** | 14 ngày | 90 ngày |

---

## 3. Hướng dẫn kiểm tra tĩnh & chạy `plan` (Khi sẵn sàng)

### Bước 1: Kiểm tra định dạng và cú pháp (Offline, không cần AWS credentials)

```powershell
# Kiểm tra format chuẩn HCL
terraform -chdir=infra/terraform fmt -check -recursive

# Kiểm tra cấu hình môi trường trial (chỉ tải provider, không tạo tài nguyên)
cd infra/terraform/environments/trial
terraform init -backend=false
terraform validate

# Kiểm tra cấu hình môi trường prod
cd ..\prod
terraform init -backend=false
terraform validate
```

### Bước 2: Xem trước kế hoạch thay đổi (`terraform plan` – chỉ đọc, chưa tạo tài nguyên)

> Yêu cầu đã cấu hình AWS credentials (khuyến nghị AWS SSO hoặc OIDC Role, không dùng access key tĩnh) và thay thế các biến placeholder (`admin_portal_bucket_name`, `audit_worm_bucket_name`, `container_image`, `alb_acm_certificate_arn`) trong file `terraform.tfvars` (đã được `.gitignore` bỏ qua).

```powershell
cd infra/terraform/environments/trial
terraform init
terraform plan -out=trial.tfplan
```

### Bước 3: Lưu ý bắt buộc trước khi `apply`
1. Cấu hình `backend "s3"` tách riêng state file cho `trial` và `prod` kèm state locking.
2. Chạy kiểm tra bảo mật tĩnh (`tflint`, `checkov` hoặc `tfsec`) trên toàn bộ `infra/terraform/`.
3. Xác nhận lại chi phí bằng **AWS Pricing Calculator** và nhận **Manual Approval Gate** từ Technical Lead / Owner trước khi chạy `terraform apply`.
