// S1-219: a DMC sets the highest model tier it allows. A run above the cap fails closed — no model call and
// no silent downgrade — because a cheaper model would answer a different question than the one configured.
export const MODEL_TIERS: Record<string, number> = {
  "claude-haiku-5": 1,
  "claude-sonnet-5-5": 2,
  "claude-opus-5": 3,
  "deepseek-chat": 2,
  "deepseek-reasoner": 3,
};

export class ModelTierExceededError extends Error {
  readonly code = "AI_MODEL_TIER_EXCEEDED";
  constructor(readonly model: string, readonly tier: number, readonly maxTier: number) {
    super(`AI_MODEL_TIER_EXCEEDED: ${model} is tier ${tier}, cap is ${maxTier}`);
    this.name = "ModelTierExceededError";
  }
}

/** An unlisted model is treated as the top tier, so it can never slip under a configured cap. */
export function modelTier(model: string): number {
  return MODEL_TIERS[model] ?? Infinity;
}

/** No cap (null/undefined) means no gate; any configured cap must be a finite number. */
export function assertModelTier(model: string, maxTier: number | null | undefined): void {
  if (maxTier === null || maxTier === undefined) return;
  const tier = modelTier(model);
  if (!Number.isFinite(maxTier) || !(tier <= maxTier)) throw new ModelTierExceededError(model, tier, maxTier);
}
