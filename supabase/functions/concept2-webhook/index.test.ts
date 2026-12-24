import { strict as assert } from 'node:assert';
import { createConcept2WebhookHandler } from './handler.ts';

const secret = 'a'.repeat(64);
const added = { data: { type: 'result-added', result: { id: 745, user_id: 23, distance: 9000 } } };

function request(body: unknown, key = secret, method = 'POST') {
  return new Request('https://example.test/functions/v1/concept2-webhook/' + key, {
    method,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}

Deno.test('rejects an incorrect or missing secret before dispatching', async () => {
  const deps = {
    handleResult: () => { throw new Error('unexpected dispatch'); },
  };
  assert.equal((await createConcept2WebhookHandler({ ...deps, secret })(request(added, 'wrong'))).status, 401);
  assert.equal((await createConcept2WebhookHandler({ ...deps, secret: '' })(request(added))).status, 503);
});

Deno.test('passes only the result and account IDs through for adds and edits', async () => {
  const calls: unknown[] = [];
  const handle = createConcept2WebhookHandler({
    secret,
    handleResult: (result) => { calls.push(result); return Promise.resolve(); },
  });
  assert.equal((await handle(request(added))).status, 204);
  assert.equal((await handle(request({ data: { ...added.data, type: 'result-updated' } }))).status, 204);
  assert.deepEqual(calls, [{ resultId: 745, accountId: 23 }, { resultId: 745, accountId: 23 }]);
});

Deno.test('accepts the flat production payload for adds, edits and deletes', async () => {
  const calls: unknown[] = [];
  const handle = createConcept2WebhookHandler({
    secret,
    async handleResult(result) { calls.push(result); },
  });

  assert.equal((await handle(request(added.data))).status, 204);
  assert.equal((await handle(request({ ...added.data, type: 'result-updated' }))).status, 204);
  assert.equal((await handle(request({ type: 'result-deleted', result_id: 745 }))).status, 204);
  assert.deepEqual(calls, [{ resultId: 745, accountId: 23 }, { resultId: 745, accountId: 23 }]);
});

Deno.test('acknowledges deletes without dispatch and rejects malformed events', async () => {
  const handle = createConcept2WebhookHandler({
    secret,
    handleResult: () => { throw new Error('unexpected dispatch'); },
  });
  assert.equal((await handle(request({ data: { type: 'result-deleted', result_id: 745 } }))).status, 204);
  assert.equal((await handle(request({ data: { type: 'result-deleted' } }))).status, 400);
  assert.equal((await handle(request({ data: { type: 'result-added', result: { id: 0, user_id: 23 } } }))).status, 400);
  assert.equal((await handle(request({ type: 'result-added', result: { id: 745, user_id: '23' } }))).status, 400);
  assert.equal((await handle(request({ ...added.data, data: null }))).status, 400);
  assert.equal((await handle(request({}))).status, 400);
  assert.equal((await handle(request(added, secret, 'GET'))).status, 405);
  assert.equal((await handle(request('x'.repeat(33_000)))).status, 413);
});

Deno.test('returns a retryable failure when the import does not complete', async () => {
  const handle = createConcept2WebhookHandler({
    secret,
    handleResult: () => Promise.reject(new Error('private worker details')),
    onError: () => {},
  });
  const response = await handle(request(added));
  assert.equal(response.status, 503);
  assert.equal(await response.text(), '');
});

Deno.test('reports payload validation failures without logging payload values or failed authentication', async () => {
  const rejections: unknown[] = [];
  const handle = createConcept2WebhookHandler({
    secret,
    handleResult: () => { throw new Error('unexpected dispatch'); },
    onInvalidPayload: (details) => rejections.push(details),
  });
  const invalid = { data: { type: 'result-added', result: { id: '745', user_id: 23, comments: 'private' } } };
  assert.equal((await handle(request(invalid, 'wrong'))).status, 401);
  assert.deepEqual(rejections, []);
  assert.equal((await handle(request(invalid))).status, 400);
  assert.deepEqual(rejections, [{
    reason: 'invalid_result_identity',
    bodyType: 'object',
    dataType: 'object',
    rootHasEventType: false,
    eventType: 'result-added',
    resultType: 'object',
    resultIdType: 'string',
    accountIdType: 'number',
    deletedIdType: 'undefined',
  }]);
});
