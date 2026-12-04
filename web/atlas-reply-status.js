// Preserve the explicit server cause; a generic empty answer must not invite an unsafe retry or consent.
export function atlasUnavailableNotice(response, translate) {
  return response?.status === 'queued_no_provider' || response?.error === 'AI_NO_PROVIDER'
    ? translate('ai.assistant.noEligibleProvider')
    : null;
}
