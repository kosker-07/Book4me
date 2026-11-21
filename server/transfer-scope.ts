// S1-203 a: pure Transfer scope gate. Both scope sources are normalised to lower case because
// agencies.contract_services (073) stores 'transfer' and dmc_contracts.services (079) stores
// 'Transfer'. A source that disagrees is TR1 QUESTION 11 (open); until it is decided a contract
// needs transfer in both, which is the case both sources agree on.
export interface TransferScopeInputs {
  contractServices?: unknown;
  dmcContractServices?: unknown;
}

const services = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string").map(v => v.trim().toLowerCase())
    : [];

export function hasTransferScope(inputs: TransferScopeInputs): boolean {
  return services(inputs.contractServices).includes("transfer")
    && services(inputs.dmcContractServices).includes("transfer");
}

/** Throws 403 TRANSFER_SCOPE_MISSING when either source lacks transfer. Returns true on pass. */
export function transferScope(inputs: TransferScopeInputs): true {
  if (!hasTransferScope(inputs)) throw Object.assign(new Error("TRANSFER_SCOPE_MISSING"), { status: 403 });
  return true;
}
