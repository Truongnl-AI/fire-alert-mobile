#!/usr/bin/env bash
# Fire Alert Mobile System (FAM) - LocalStack SQS Bulkhead Initialization
# Mounted at: /etc/localstack/init/ready.d/init-sqs.sh
# Creates isolated APNs, FCM, and Fallback SMS queues with DLQs (maxReceiveCount=4).

set -euo pipefail

REGION="${AWS_DEFAULT_REGION:-ap-southeast-1}"
MAX_RECEIVE_COUNT=4
VISIBILITY_TIMEOUT=30
MAIN_RETENTION_SEC=345600   # 4 days
DLQ_RETENTION_SEC=1209600   # 14 days

create_queue_pair() {
  local main_queue="$1"
  local dlq_queue="${main_queue}-dlq"

  echo "[FAM-SQS] Creating DLQ: ${dlq_queue} (region=${REGION})"
  local dlq_url
  dlq_url=$(awslocal sqs create-queue \
    --region "${REGION}" \
    --queue-name "${dlq_queue}" \
    --attributes "MessageRetentionPeriod=${DLQ_RETENTION_SEC}" \
    --query 'QueueUrl' \
    --output text)

  local dlq_arn
  dlq_arn=$(awslocal sqs get-queue-attributes \
    --region "${REGION}" \
    --queue-url "${dlq_url}" \
    --attribute-names QueueArn \
    --query 'Attributes.QueueArn' \
    --output text)

  local redrive_policy
  redrive_policy="{\"deadLetterTargetArn\":\"${dlq_arn}\",\"maxReceiveCount\":\"${MAX_RECEIVE_COUNT}\"}"

  echo "[FAM-SQS] Creating Main Queue: ${main_queue} -> DLQ=${dlq_queue} (maxReceiveCount=${MAX_RECEIVE_COUNT})"
  awslocal sqs create-queue \
    --region "${REGION}" \
    --queue-name "${main_queue}" \
    --attributes "{\"VisibilityTimeout\":\"${VISIBILITY_TIMEOUT}\",\"MessageRetentionPeriod\":\"${MAIN_RETENTION_SEC}\",\"RedrivePolicy\":\"$(printf '%s' "${redrive_policy}" | sed 's/"/\\"/g')\"}" \
    >/dev/null
}

create_queue_pair "fam-push-apns"
create_queue_pair "fam-push-fcm"
create_queue_pair "fam-fallback-sms"

echo "[FAM-SQS] Bulkhead SQS queues initialized:"
awslocal sqs list-queues --region "${REGION}"
