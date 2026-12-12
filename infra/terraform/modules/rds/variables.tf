variable "name_prefix" {
  description = "Resource name prefix (e.g. fam-trial or fam-prod)"
  type        = string
}

variable "vpc_id" {
  description = "VPC ID"
  type        = string
}

variable "private_db_subnet_ids" {
  description = "Private isolated DB subnet IDs (minimum 2 AZs)"
  type        = list(string)
}

variable "allowed_security_group_ids" {
  description = "Security Group IDs allowed to connect to PostgreSQL port 5432"
  type        = list(string)
}

variable "kms_key_arn" {
  description = "KMS CMK ARN for RDS storage and Secrets Manager encryption"
  type        = string
}

variable "instance_class" {
  description = "RDS instance class (e.g. db.t4g.micro for trial, db.t4g.medium for prod)"
  type        = string
}

variable "allocated_storage" {
  description = "Initial allocated storage in GB"
  type        = number
  default     = 20
}

variable "max_allocated_storage" {
  description = "Maximum autoscaled storage in GB"
  type        = number
  default     = 100
}

variable "db_name" {
  description = "Initial database name"
  type        = string
  default     = "fam_db"
}

variable "master_username" {
  description = "Master database username (password managed automatically by Secrets Manager)"
  type        = string
  default     = "fam_admin"
}

variable "multi_az" {
  description = "Enable Multi-AZ deployment (false for trial, true for prod)"
  type        = bool
  default     = false
}

variable "backup_retention_period" {
  description = "Automated backup retention in days (7 for trial, 35 for prod)"
  type        = number
  default     = 7
}

variable "deletion_protection" {
  description = "Enable RDS deletion protection (false for trial, true for prod)"
  type        = bool
  default     = false
}

variable "skip_final_snapshot" {
  description = "Skip final snapshot on destroy (true for trial, false for prod)"
  type        = bool
  default     = true
}

variable "enable_rds_proxy" {
  description = "Enable Amazon RDS Proxy for HA connection pooling (true for prod)"
  type        = bool
  default     = false
}

variable "tags" {
  description = "Common tags applied to all resources"
  type        = map(string)
  default     = {}
}
