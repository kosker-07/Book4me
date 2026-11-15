// F7 — S1.7 support mode (S1-063).
// Security invariant: support context is operator-private and MUST NOT be serialized
// into DMC audit records, notifications, exports, or HTTP response bodies.
// Session creation, per-request operator audit, tenant scoping, and revocation
// are pending implementation and S1-063 integration tests.
export interface OperatorSupportContext {
  operatorId: string;
  targetAgencyId: string;
  sessionId: string;
}

/** Explicit allowlist: never spread operator support context into DMC-facing data. */
export function stripOperatorSupportContext<T extends Record<string, unknown>>(
  payload: T,
): Omit<T, "operatorSupport" | "supportSession" | "operatorId"> {
  const { operatorSupport: _operatorSupport, supportSession: _supportSession, operatorId: _operatorId, ...visible } = payload;
  return visible;
}
