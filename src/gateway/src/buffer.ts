import fs from 'node:fs';
import path from 'node:path';
import type { BufferedEvent, GatewayEventPayload } from './types.js';

export function computeEventPriority(rawSignalCode: string): number {
  if (rawSignalCode.includes('FIRE_ALARM')) return 100;
  if (rawSignalCode.includes('PRE_ALARM')) return 80;
  if (rawSignalCode.includes('FAULT') || rawSignalCode.includes('SUPERVISORY')) return 50;
  if (rawSignalCode.includes('RESET')) return 40;
  return 20;
}

/**
 * Local Store-and-Forward priority queue with optional JSON file durability.
 */
export class StoreAndForwardBuffer {
  private items: BufferedEvent[] = [];

  constructor(private readonly filePath?: string) {
    if (this.filePath && fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as BufferedEvent[];
        if (Array.isArray(parsed)) {
          this.items = parsed;
        }
      } catch {
        this.items = [];
      }
    }
  }

  public enqueue(payload: GatewayEventPayload): BufferedEvent {
    const entry: BufferedEvent = {
      priority: computeEventPriority(payload.raw_signal_code),
      payload,
      enqueuedAt: new Date().toISOString(),
      attempts: 0,
    };
    this.items.push(entry);
    this.sort();
    this.persist();
    return entry;
  }

  public peek(): BufferedEvent | undefined {
    return this.items[0];
  }

  public shift(): BufferedEvent | undefined {
    const item = this.items.shift();
    this.persist();
    return item;
  }

  public requeue(item: BufferedEvent): void {
    item.attempts += 1;
    item.payload.is_replayed = true;
    this.items.push(item);
    this.sort();
    this.persist();
  }

  public size(): number {
    return this.items.length;
  }

  public clear(): void {
    this.items = [];
    this.persist();
  }

  private sort(): void {
    this.items.sort(
      (a, b) => b.priority - a.priority || Date.parse(a.enqueuedAt) - Date.parse(b.enqueuedAt),
    );
  }

  private persist(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.items, null, 2), 'utf8');
  }
}
