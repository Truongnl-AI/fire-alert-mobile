variable "aws_region" {
  description = "AWS region (approved baseline: ap-southeast-1)"
  type        = string
  default     = "ap-southeast-1"
}

variable "container_image" {
  description = "Immutable ECR image URI for fam-api"
  type        = string
  default     = "public.ecr.aws/docker/library/node:20-alpine"
}

variable "admin_portal_bucket_name" {
  description = "Globally unique S3 bucket name for trial Admin Portal SPA"
  type        = string
  default     = "fam-trial-admin-portal-placeholder"
}

variable "alb_acm_certificate_arn" {
  description = "Optional ACM certificate ARN in ap-southeast-1 for ALB HTTPS listener"
  type        = string
  default     = null
}

variable "cloudfront_acm_certificate_arn" {
  description = "Optional ACM certificate ARN in us-east-1 for CloudFront custom domain"
  type        = string
  default     = null
}
