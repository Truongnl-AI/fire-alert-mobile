output "db_instance_endpoint" {
  description = "RDS PostgreSQL instance endpoint"
  value       = aws_db_instance.this.endpoint
}

output "db_connection_endpoint" {
  description = "Active DB endpoint (RDS Proxy endpoint if enabled, otherwise RDS instance endpoint)"
  value       = var.enable_rds_proxy ? aws_db_proxy.this[0].endpoint : aws_db_instance.this.address
}

output "db_master_secret_arn" {
  description = "Secrets Manager ARN storing the RDS-managed master credentials"
  value       = aws_db_instance.this.master_user_secret[0].secret_arn
}

output "rds_security_group_id" {
  description = "Security Group ID attached to RDS"
  value       = aws_security_group.rds.id
}
