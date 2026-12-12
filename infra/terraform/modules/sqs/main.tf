# ==============================================================================
# FAM Module: Bulkhead SQS Queues + DLQs (APNs / FCM / Fallback SMS)
# ==============================================================================

locals {
  queue_keys = toset([
    "fam-push-apns",
    "fam-push-fcm",
    "fam-fallback-sms"
  ])
}

resource "aws_sqs_queue" "dlq" {
  for_each = local.queue_keys

  name                              = "${var.name_prefix}-${each.key}-dlq"
  message_retention_seconds         = var.dlq_retention_seconds
  kms_master_key_id                 = var.kms_key_arn
  kms_data_key_reuse_period_seconds = 300

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-${each.key}-dlq"
    Role = "dead-letter-queue"
  })
}

resource "aws_sqs_queue" "main" {
  for_each = local.queue_keys

  name                              = "${var.name_prefix}-${each.key}"
  visibility_timeout_seconds        = var.visibility_timeout_seconds
  message_retention_seconds         = var.main_retention_seconds
  receive_wait_time_seconds         = 20
  kms_master_key_id                 = var.kms_key_arn
  kms_data_key_reuse_period_seconds = 300

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq[each.key].arn
    maxReceiveCount     = var.max_receive_count
  })

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-${each.key}"
    Role = "push-bulkhead-queue"
  })
}

resource "aws_sqs_queue_redrive_allow_policy" "dlq" {
  for_each  = local.queue_keys
  queue_url = aws_sqs_queue.dlq[each.key].id

  redrive_allow_policy = jsonencode({
    redrivePermission = "byQueue"
    sourceQueueArns   = [aws_sqs_queue.main[each.key].arn]
  })
}
