variable "name_prefix" {
  description = "Resource name prefix (e.g. fam-trial or fam-prod)"
  type        = string
}

variable "environment" {
  description = "Environment name (trial or prod)"
  type        = string
}

variable "vpc_id" {
  description = "VPC ID"
  type        = string
}

variable "vpc_cidr" {
  description = "VPC CIDR block for least-privilege Postgres egress"
  type        = string
}

variable "public_subnet_ids" {
  description = "Public subnet IDs for ALB"
  type        = list(string)
}

variable "private_app_subnet_ids" {
  description = "Private app subnet IDs for ECS Fargate tasks"
  type        = list(string)
}

variable "kms_key_arn" {
  description = "KMS CMK ARN for CloudWatch Logs and SQS decryption"
  type        = string
}

variable "sqs_queue_arns" {
  description = "List of SQS queue ARNs the ECS task role is allowed to access"
  type        = list(string)
}

variable "dlq_names" {
  description = "Map of DLQ names to attach CloudWatch DLQ > 0 alarms"
  type        = map(string)
}

variable "acm_certificate_arn" {
  description = "ACM TLS certificate ARN for ALB HTTPS 443 listener (optional in offline plan)"
  type        = string
  default     = null
}

variable "alarm_sns_topic_arn" {
  description = "Optional SNS Ops Topic ARN for CloudWatch Alarm notifications"
  type        = string
  default     = null
}

variable "container_image" {
  description = "Immutable ECR image URI for fam-api (placeholder allowed for offline validation)"
  type        = string
  default     = "public.ecr.aws/docker/library/node:20-alpine"
}

variable "container_port" {
  description = "Container HTTP port"
  type        = number
  default     = 8080
}

variable "task_cpu" {
  description = "Fargate task CPU units (512 = 0.5 vCPU, 1024 = 1 vCPU)"
  type        = number
  default     = 512
}

variable "task_memory" {
  description = "Fargate task memory in MiB"
  type        = number
  default     = 1024
}

variable "desired_count" {
  description = "Desired number of ECS Fargate tasks (1 for trial, >=2 for prod)"
  type        = number
  default     = 1
}

variable "log_retention_days" {
  description = "CloudWatch Logs retention in days (14 for trial, 90 for prod)"
  type        = number
  default     = 14
}

variable "alb_deletion_protection" {
  description = "Enable ALB deletion protection (false for trial, true for prod)"
  type        = bool
  default     = false
}

variable "tags" {
  description = "Common tags applied to all resources"
  type        = map(string)
  default     = {}
}
