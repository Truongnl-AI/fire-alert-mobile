import crypto from 'node:crypto';

export interface QueueJob {
  outboxId: string;
  deliveryId: string;
  payload: Record<string, unknown>;
  attempts: number;
  nextRunAt: number;
  receiptHandle?: string;
}

export interface BulkheadQueueAdapter {
  enqueue(job: QueueJob): Promise<void>;
  receiveDueJobs(nowMs: number, maxMessages?: number): Promise<QueueJob[]>;
  ack(job: QueueJob): Promise<void>;
  requeueWithDelay(job: QueueJob, delaySeconds: number): Promise<void>;
  sendToDlq(job: QueueJob): Promise<void>;
  getDlqJobs(): QueueJob[];
}

/**
 * In-memory bulkhead queue implementation (default for QUEUE_MODE=memory / local & CI).
 */
export class InMemoryBulkheadQueueAdapter implements BulkheadQueueAdapter {
  private queue: QueueJob[] = [];
  public readonly dlq: QueueJob[] = [];

  async enqueue(job: QueueJob): Promise<void> {
    this.queue.push(job);
  }

  async receiveDueJobs(nowMs: number, maxMessages = 50): Promise<QueueJob[]> {
    const due: QueueJob[] = [];
    const deferred: QueueJob[] = [];

    while (this.queue.length > 0 && due.length < maxMessages) {
      const job = this.queue.shift()!;
      if (job.nextRunAt <= nowMs) {
        due.push(job);
      } else {
        deferred.push(job);
      }
    }
    this.queue.unshift(...deferred);
    return due;
  }

  async ack(_job: QueueJob): Promise<void> {
    // Already removed on receiveDueJobs
  }

  async requeueWithDelay(job: QueueJob, delaySeconds: number): Promise<void> {
    job.nextRunAt = Date.now() + delaySeconds * 1000;
    this.queue.push(job);
  }

  async sendToDlq(job: QueueJob): Promise<void> {
    this.dlq.push(job);
  }

  getDlqJobs(): QueueJob[] {
    return this.dlq;
  }
}

export interface AwsSqsConfig {
  region: string;
  queueUrl: string;
  dlqUrl?: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

/**
 * Production AWS SQS Bulkhead Queue Adapter using Node 20+ built-in `fetch` + AWS SigV4 signing.
 * Compatible with AWS SQS (`ap-southeast-1`) and LocalStack without requiring `@aws-sdk/client-sqs`.
 */
export class AwsSqsBulkheadQueueAdapter implements BulkheadQueueAdapter {
  private readonly dlqShadow: QueueJob[] = [];

  constructor(private readonly config: AwsSqsConfig) {}

  private async sqsCall<T>(
    targetAction: string,
    bodyObj: Record<string, unknown>,
    targetQueueUrl = this.config.queueUrl
  ): Promise<T> {
    const endpoint = new URL(targetQueueUrl);
    const service = 'sqs';
    const method = 'POST';
    const body = JSON.stringify(bodyObj);

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(body);
    const host = endpoint.host;

    const headers: Record<string, string> = {
      'content-type': 'application/x-amz-json-1.0',
      host,
      'x-amz-date': amzDate,
      'x-amz-target': `AmazonSQS.${targetAction}`,
    };
    if (this.config.sessionToken) {
      headers['x-amz-security-token'] = this.config.sessionToken;
    }

    const sortedKeys = Object.keys(headers).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('');
    const signedHeaders = sortedKeys.join(';');
    const canonicalRequest = [
      method,
      endpoint.pathname || '/',
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${this.config.region}/${service}/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const kDate = hmacSha256(`AWS4${this.config.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.config.region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = crypto
      .createHmac('sha256', kSigning)
      .update(stringToSign, 'utf8')
      .digest('hex');

    const authorization = `AWS4-HMAC-SHA256 Credential=${this.config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const res = await fetch(endpoint.toString(), {
      method,
      headers: {
        ...headers,
        Authorization: authorization,
      },
      body,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`SQS_${targetAction}_HTTP_${res.status}: ${errText.slice(0, 200)}`);
    }
    return (await res.json().catch(() => ({}))) as T;
  }

  async enqueue(job: QueueJob): Promise<void> {
    await this.sqsCall('SendMessage', {
      QueueUrl: this.config.queueUrl,
      MessageBody: JSON.stringify(job),
    });
  }

  async receiveDueJobs(_nowMs: number, maxMessages = 10): Promise<QueueJob[]> {
    const res = await this.sqsCall<{
      Messages?: Array<{ Body: string; ReceiptHandle: string }>;
    }>('ReceiveMessage', {
      QueueUrl: this.config.queueUrl,
      MaxNumberOfMessages: Math.min(maxMessages, 10),
      WaitTimeSeconds: 0,
    });

    const messages = res.Messages ?? [];
    const jobs: QueueJob[] = [];
    for (const msg of messages) {
      try {
        const parsed = JSON.parse(msg.Body) as QueueJob;
        parsed.receiptHandle = msg.ReceiptHandle;
        jobs.push(parsed);
      } catch {
        // Ignore malformed SQS message
      }
    }
    return jobs;
  }

  async ack(job: QueueJob): Promise<void> {
    if (!job.receiptHandle) return;
    await this.sqsCall('DeleteMessage', {
      QueueUrl: this.config.queueUrl,
      ReceiptHandle: job.receiptHandle,
    });
  }

  async requeueWithDelay(job: QueueJob, delaySeconds: number): Promise<void> {
    if (job.receiptHandle) {
      await this.ack(job);
    }
    const nextJob: QueueJob = {
      ...job,
      nextRunAt: Date.now() + delaySeconds * 1000,
      receiptHandle: undefined,
    };
    await this.sqsCall('SendMessage', {
      QueueUrl: this.config.queueUrl,
      MessageBody: JSON.stringify(nextJob),
      DelaySeconds: Math.min(Math.max(Math.round(delaySeconds), 0), 900),
    });
  }

  async sendToDlq(job: QueueJob): Promise<void> {
    if (job.receiptHandle) {
      await this.ack(job);
    }
    this.dlqShadow.push(job);
    if (this.config.dlqUrl) {
      await this.sqsCall(
        'SendMessage',
        {
          QueueUrl: this.config.dlqUrl,
          MessageBody: JSON.stringify({ ...job, receiptHandle: undefined }),
        },
        this.config.dlqUrl
      );
    }
  }

  getDlqJobs(): QueueJob[] {
    return this.dlqShadow;
  }
}
