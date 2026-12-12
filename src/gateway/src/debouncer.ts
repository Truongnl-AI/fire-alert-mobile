export interface DebouncedSignal {
  channelId: string;
  signalCode: string;
  state: 'ACTIVE' | 'INACTIVE';
  stableAtIso: string;
}

/**
 * Physical 250ms dry-contact debounce engine.
 * Rejects transient contact bounce / electrical chatter shorter than debounceMs.
 */
export class DryContactDebouncer {
  private pendingTimers = new Map<string, NodeJS.Timeout>();
  private lastStableState = new Map<string, 'ACTIVE' | 'INACTIVE'>();
  public bounceFilteredCount = 0;

  constructor(
    private readonly debounceMs = 250,
    private readonly onStableSignal: (signal: DebouncedSignal) => void,
  ) {}

  public feedRawTransition(
    channelId: string,
    signalCode: string,
    state: 'ACTIVE' | 'INACTIVE',
  ): void {
    const existing = this.pendingTimers.get(channelId);
    if (existing) {
      clearTimeout(existing);
      this.pendingTimers.delete(channelId);
      this.bounceFilteredCount += 1;
    }

    if (this.lastStableState.get(channelId) === state) {
      return;
    }

    const timer = setTimeout(() => {
      this.pendingTimers.delete(channelId);
      this.lastStableState.set(channelId, state);
      this.onStableSignal({
        channelId,
        signalCode,
        state,
        stableAtIso: new Date().toISOString(),
      });
    }, this.debounceMs);

    this.pendingTimers.set(channelId, timer);
  }

  public reset(): void {
    for (const timer of this.pendingTimers.values()) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    this.lastStableState.clear();
  }
}
