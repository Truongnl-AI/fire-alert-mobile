output "bucket_name" {
  description = "Admin Portal S3 bucket name"
  value       = aws_s3_bucket.portal.bucket
}

output "cloudfront_distribution_id" {
  description = "CloudFront Distribution ID (for CI/CD invalidation)"
  value       = aws_cloudfront_distribution.portal.id
}

output "cloudfront_domain_name" {
  description = "CloudFront Domain Name for Admin Portal"
  value       = aws_cloudfront_distribution.portal.domain_name
}
