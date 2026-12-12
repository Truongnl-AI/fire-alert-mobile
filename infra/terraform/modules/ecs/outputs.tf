output "cluster_name" {
  description = "ECS Cluster name"
  value       = aws_ecs_cluster.this.name
}

output "alb_dns_name" {
  description = "Public ALB DNS name"
  value       = aws_lb.this.dns_name
}

output "ecs_security_group_id" {
  description = "ECS App Security Group ID (passed to RDS module)"
  value       = aws_security_group.ecs_app.id
}

output "log_group_name" {
  description = "CloudWatch Log Group name for ECS"
  value       = aws_cloudwatch_log_group.ecs.name
}
