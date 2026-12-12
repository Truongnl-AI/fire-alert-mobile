# ==============================================================================
# FAM Environment: PROD (AWS ap-southeast-1 - Multi-AZ HA + RDS Proxy + WORM)
# WARNING: Offline IaC code only. Requires Manual Approval Gate before apply.
# ==============================================================================

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = local.common_tags
  }
}

data "aws_caller_identity" "current" {}

locals {
  name_prefix = "fam-prod"
  common_tags = {
    Project     = "FAM"
    Environment = "prod"
    ManagedBy   = "Terraform"
    Owner       = "UADF-AWS"
    CostCenter  = "FAM-Core"
  }
}

resource "aws_kms_key" "fam" {
  description             = "FAM Prod CMK for RDS, SQS, Secrets Manager, S3 WORM, and CloudWatch Logs"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "EnableRootAccountPermissions"
        Effect    = "Allow"
        Principal = { AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root" }
        Action    = "kms:*"
        Resource  = "*"
      },
      {
        Sid       = "AllowCloudWatchLogsUseOfKey"
        Effect    = "Allow"
        Principal = { Service = "logs.${var.aws_region}.amazonaws.com" }
        Action    = ["kms:Encrypt*", "kms:Decrypt*", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:Describe*"]
        Resource  = "*"
      }
    ]
  })
}

resource "aws_kms_alias" "fam" {
  name          = "alias/${local.name_prefix}-cmk"
  target_key_id = aws_kms_key.fam.key_id
}

resource "aws_sns_topic" "ops_alerts" {
  name              = "${local.name_prefix}-ops-alerts"
  kms_master_key_id = aws_kms_key.fam.arn
}

module "vpc" {
  source = "../../modules/vpc"

  name_prefix              = local.name_prefix
  vpc_cidr                 = "10.0.0.0/16"
  azs                      = ["ap-southeast-1a", "ap-southeast-1b"]
  public_subnet_cidrs      = ["10.0.1.0/24", "10.0.2.0/24"]
  private_app_subnet_cidrs = ["10.0.11.0/24", "10.0.12.0/24"] # Multi-AZ HA
  private_db_subnet_cidrs  = ["10.0.21.0/24", "10.0.22.0/24"]
  nat_gateway_count        = 2 # Dual-AZ NAT HA
  tags                     = local.common_tags
}

module "sqs" {
  source = "../../modules/sqs"

  name_prefix       = "prod"
  kms_key_arn       = aws_kms_key.fam.arn
  max_receive_count = 4
  tags              = local.common_tags
}

module "ecs" {
  source = "../../modules/ecs"

  name_prefix             = local.name_prefix
  environment             = "prod"
  vpc_id                  = module.vpc.vpc_id
  vpc_cidr                = module.vpc.vpc_cidr
  public_subnet_ids       = module.vpc.public_subnet_ids
  private_app_subnet_ids  = module.vpc.private_app_subnet_ids
  kms_key_arn             = aws_kms_key.fam.arn
  sqs_queue_arns          = values(module.sqs.queue_arns)
  dlq_names               = module.sqs.dlq_names
  acm_certificate_arn     = var.alb_acm_certificate_arn
  alarm_sns_topic_arn     = aws_sns_topic.ops_alerts.arn
  container_image         = var.container_image
  task_cpu                = 1024
  task_memory             = 2048
  desired_count           = 2
  log_retention_days      = 90
  alb_deletion_protection = true
  tags                    = local.common_tags
}

module "rds" {
  source = "../../modules/rds"

  name_prefix                = local.name_prefix
  vpc_id                     = module.vpc.vpc_id
  private_db_subnet_ids      = module.vpc.private_db_subnet_ids
  allowed_security_group_ids = [module.ecs.ecs_security_group_id]
  kms_key_arn                = aws_kms_key.fam.arn
  instance_class             = "db.t4g.medium"
  allocated_storage          = 50
  max_allocated_storage      = 200
  multi_az                   = true
  backup_retention_period    = 35
  deletion_protection        = true
  skip_final_snapshot        = false
  enable_rds_proxy           = true
  tags                       = local.common_tags
}

module "admin_portal" {
  source = "../../modules/admin-portal"

  name_prefix         = local.name_prefix
  bucket_name         = var.admin_portal_bucket_name
  acm_certificate_arn = var.cloudfront_acm_certificate_arn
  tags                = local.common_tags
}

# --- Prod Tamper-Evident Audit Archive (S3 Object Lock WORM - TDR-008) ---
resource "aws_s3_bucket" "audit_worm" {
  bucket              = var.audit_worm_bucket_name
  object_lock_enabled = true

  tags = merge(local.common_tags, {
    Name = var.audit_worm_bucket_name
    Role = "audit-log-worm"
  })
}

resource "aws_s3_bucket_public_access_block" "audit_worm" {
  bucket = aws_s3_bucket.audit_worm.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "audit_worm" {
  bucket = aws_s3_bucket.audit_worm.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "audit_worm" {
  bucket = aws_s3_bucket.audit_worm.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.fam.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_object_lock_configuration" "audit_worm" {
  bucket = aws_s3_bucket.audit_worm.id

  rule {
    default_retention {
      mode = "GOVERNANCE"
      days = var.audit_worm_retention_days
    }
  }

  depends_on = [aws_s3_bucket_versioning.audit_worm]
}
