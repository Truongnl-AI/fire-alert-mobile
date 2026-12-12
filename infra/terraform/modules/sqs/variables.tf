variable "name_prefix" {
  description = "Prefix for queue names (e.g. trial or prod)"
  type        = string
}

variable "kms_key_arn" {
  description = "KMS CMK ARN used for SQS server-side encryption"
  type        = string
}

variable "max_receive_count" {
  description = "Number of receives before routing to DLQ"
  type        = number
  default     = 4
}

variable "visibility_timeout_seconds" {
  description = "SQS visibility timeout in seconds"
  type        = number
  default     = 30
}

variable "main_retention_seconds" {
  description = "Message retention for main queues in seconds (default 4 days)"
  type        = number
  default     = 345600
}

variable "dlq_retention_seconds" {
  description = "Message retention for DLQs in seconds (default 14 days)"
  type        = number
  default     = 1209600
}

variable "tags" {
  description = "Common tags applied to all resources"
  type        = map(string)
  default     = {}
}
