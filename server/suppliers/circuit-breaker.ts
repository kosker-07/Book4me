// S4-002 (#319): IN1 supplier circuit breaker. Per-process in-memory state, no migration.
export type BreakerState = "closed" | "open" | "half-open";

export class CircuitOpenError extends Error {
  retryAfterMs: number;
  constructor(retryAfterMs: number) {
    super("supplier circuit open");
    this.name = "CircuitOpenError";
    this.retryAfterMs = retryAfterMs;
  }
}

export type BreakerOptions = {
  failureThreshold?: number;
  openMs?: number;
  now?: () => number;
};

export type Breaker = {
  run<T>(fn: () => Promise<T>): Promise<T>;
  state(): BreakerState;
  reset(): void;
};

export const createBreaker = ({ failureThreshold = 5, openMs = 60_000, now = Date.now }: BreakerOptions = {}): Breaker => {
  let failures = 0;
  let openedAt: number | null = null;
  let probing = false;

  const cooldownLeft = () => (openedAt === null ? 0 : Math.max(0, openMs - (now() - openedAt)));

  const state = (): BreakerState => {
    if (openedAt === null) return "closed";
    return cooldownLeft() > 0 ? "open" : "half-open";
  };

  const onFailure = () => {
    failures += 1;
    if (failures >= failureThreshold) {
      openedAt = now();
      probing = false;
    }
  };

  const onSuccess = () => {
    failures = 0;
    openedAt = null;
    probing = false;
  };

  const reset = () => {
    failures = 0;
    openedAt = null;
    probing = false;
  };

  const run = async <T>(fn: () => Promise<T>): Promise<T> => {
    const current = state();
    if (current === "open") throw new CircuitOpenError(cooldownLeft());
    if (current === "half-open") {
      if (probing) throw new CircuitOpenError(0);
      probing = true;
      try {
        const value = await fn();
        onSuccess();
        return value;
      } catch (error) {
        openedAt = now();
        probing = false;
        throw error;
      }
    }
    try {
      const value = await fn();
      onSuccess();
      return value;
    } catch (error) {
      onFailure();
      throw error;
    }
  };

  return { run, state, reset };
};
