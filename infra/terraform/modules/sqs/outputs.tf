output "queue_urls" {
  description = "Map of main SQS queue URLs (fam-push-apns, fam-push-fcm, fam-fallback-sms)"
  value       = { for k, q in aws_sqs_queue.main : k => q.url }
}

output "queue_arns" {
  description = "Map of main SQS queue ARNs"
  value       = { for k, q in aws_sqs_queue.main : k => q.arn }
}

output "dlq_names" {
  description = "Map of DLQ names (used for CloudWatch DLQ > 0 Alarms)"
  value       = { for k, q in aws_sqs_queue.dlq : k => q.name }
}

output "dlq_arns" {
  description = "Map of DLQ ARNs"
  value       = { for k, q in aws_sqs_queue.dlq : k => q.arn }
}
