export interface Concept2WebhookResult {
  resultId: number;
  accountId: number;
}

export function concept2Id(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function getWebhookResult(metadata: Record<string, unknown>): Concept2WebhookResult | null {
  if (metadata.trigger !== 'concept2-webhook') return null;

  const resultId = concept2Id(metadata.webhook_result_id);
  const accountId = concept2Id(metadata.webhook_account_id);
  if (!resultId || !accountId) throw new Error('Invalid Concept2 webhook job identity.');

  return { resultId, accountId };
}

export function requireOwnedResult(value: unknown, { resultId, accountId }: Concept2WebhookResult) {
  if (!isRecord(value) || value.id !== resultId || value.user_id !== accountId) {
    throw new Error('Concept2 returned a result with an unexpected identity.');
  }
  return value;
}
