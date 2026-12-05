import { strict as assert } from 'node:assert';
import {
  concept2Id,
  getWebhookResult,
  requireOwnedResult,
} from './concept2-webhook.ts';

Deno.test('uses numeric safe IDs and only treats server-tagged jobs as webhooks', () => {
  assert.equal(concept2Id(745), 745);
  for (const id of [0, -1, 1.5, '745', Number.MAX_SAFE_INTEGER + 1]) assert.equal(concept2Id(id), null);
  const metadata = { webhook_result_id: 745, webhook_account_id: 23 };
  assert.equal(getWebhookResult({ ...metadata, trigger: 'start-c2-sync' }), null);
  assert.deepEqual(getWebhookResult({ ...metadata, trigger: 'concept2-webhook' }), { resultId: 745, accountId: 23 });
  assert.throws(() => getWebhookResult({ trigger: 'concept2-webhook' }));
});

Deno.test('requires the fetched result to match both the ID and the connected Concept2 account', () => {
  const target = { resultId: 745, accountId: 23 };
  const result = { id: 745, user_id: 23, time: 1000 };
  assert.equal(requireOwnedResult(result, target), result);
  assert.throws(() => requireOwnedResult({ ...result, user_id: 24 }, target));
  assert.throws(() => requireOwnedResult({ ...result, id: 746 }, target));
  assert.throws(() => requireOwnedResult({ id: 745 }, target));
});
