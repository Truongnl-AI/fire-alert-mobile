output "vpc_id" {
  value = module.vpc.vpc_id
}

output "alb_dns_name" {
  value = module.ecs.alb_dns_name
}

output "rds_endpoint" {
  value = module.rds.db_connection_endpoint
}

output "rds_master_secret_arn" {
  value = module.rds.db_master_secret_arn
}

output "sqs_queue_urls" {
  value = module.sqs.queue_urls
}

output "admin_portal_cloudfront_domain" {
  value = module.admin_portal.cloudfront_domain_name
}

output "audit_worm_bucket_name" {
  value = aws_s3_bucket.audit_worm.bucket
}
