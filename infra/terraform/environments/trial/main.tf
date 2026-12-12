# ==============================================================================
# FAM Environment: TRIAL (AWS ap-southeast-1 - Cost-Optimized Single-AZ, No Redis)
# WARNING: Offline IaC code only. Do NOT run terraform apply without Gate approval.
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
  name_prefix = "fam-trial"
  common_tags = {
    Project     = "FAM"
    Environment = "trial"
    ManagedBy   = "Terraform"
    Owner       = "UADF-AWS"
    CostCenter  = "FAM-Trial"
  }
}

resource "aws_kms_key" "fam" {
  description             = "FAM Trial CMK for RDS, SQS, Secrets Manager, and CloudWatch Logs"
  deletion_window_in_days = 7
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
  vpc_cidr                 = "10.10.0.0/16"
  azs                      = ["ap-southeast-1a", "ap-southeast-1b"]
  public_subnet_cidrs      = ["10.10.1.0/24", "10.10.2.0/24"]
  private_app_subnet_cidrs = ["10.10.11.0/24"] # Single-AZ for trial cost optimization
  private_db_subnet_cidrs  = ["10.10.21.0/24", "10.10.22.0/24"]
  nat_gateway_count        = 1
  tags                     = local.common_tags
}

module "sqs" {
  source = "../../modules/sqs"

  name_prefix       = "trial"
  kms_key_arn       = aws_kms_key.fam.arn
  max_receive_count = 4
  tags              = local.common_tags
}

module "ecs" {
  source = "../../modules/ecs"

  name_prefix             = local.name_prefix
  environment             = "trial"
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
  task_cpu                = 512
  task_memory             = 1024
  desired_count           = 1
  log_retention_days      = 14
  alb_deletion_protection = false
  tags                    = local.common_tags
}

module "rds" {
  source = "../../modules/rds"

  name_prefix                = local.name_prefix
  vpc_id                     = module.vpc.vpc_id
  private_db_subnet_ids      = module.vpc.private_db_subnet_ids
  allowed_security_group_ids = [module.ecs.ecs_security_group_id]
  kms_key_arn                = aws_kms_key.fam.arn
  instance_class             = "db.t4g.micro"
  allocated_storage          = 20
  max_allocated_storage      = 50
  multi_az                   = false
  backup_retention_period    = 7
  deletion_protection        = false
  skip_final_snapshot        = true
  enable_rds_proxy           = false
  tags                       = local.common_tags
}

module "admin_portal" {
  source = "../../modules/admin-portal"

  name_prefix         = local.name_prefix
  bucket_name         = var.admin_portal_bucket_name
  acm_certificate_arn = var.cloudfront_acm_certificate_arn
  tags                = local.common_tags
}
