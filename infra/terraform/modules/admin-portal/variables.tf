variable "name_prefix" {
  description = "Resource name prefix (e.g. fam-trial or fam-prod)"
  type        = string
}

variable "bucket_name" {
  description = "Globally unique S3 bucket name for Admin Portal SPA"
  type        = string
}

variable "acm_certificate_arn" {
  description = "Optional ACM certificate ARN in us-east-1 for custom CloudFront domain"
  type        = string
  default     = null
}

variable "tags" {
  description = "Common tags applied to all resources"
  type        = map(string)
  default     = {}
}
