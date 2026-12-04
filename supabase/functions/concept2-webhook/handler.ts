import { timingSafeEqual } from 'node:crypto';
import { concept2Id, isRecord, type Concept2WebhookResult } from '../_shared/concept2-webhook.ts';

const MAX_BODY_BYTES = 32 * 1024;
const SECRET_FORMAT = /^[a-f0-9]{64}$/;

interface Dependencies {
  secret: string;
  handleResult: (result: Concept2WebhookResult) => Promise<void>;
  onError?: () => void;
}

export function createConcept2WebhookHandler({ secret, handleResult, onError }: Dependencies) {
  const encoder = new TextEncoder();
  const expected = encoder.encode(secret);

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    if (!SECRET_FORMAT.test(secret)) return new Response(null, { status: 503 });

    // Concept2 documents a URL field and does not document signing headers.
    const provided = new URL(request.url).pathname.split('/').at(-1) ?? '';
    if (!SECRET_FORMAT.test(provided) || !timingSafeEqual(expected, encoder.encode(provided))) {
      return new Response(null, { status: 401 });
    }

    const reader = request.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });

    let body: unknown;
    try {
      const decoder = new TextDecoder();
      let size = 0;
      let json = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY_BYTES) {
          void reader.cancel().catch(() => {});
          return new Response(null, { status: 413 });
        }
        json += decoder.decode(value, { stream: true });
      }
      body = JSON.parse(json + decoder.decode());
    } catch {
      return new Response(null, { status: 400 });
    } finally {
      reader.releaseLock();
    }

    if (!isRecord(body) || !isRecord(body.data)) return new Response(null, { status: 400 });
    const event = body.data;
    if (event.type === 'result-deleted') {
      return new Response(null, { status: concept2Id(event.result_id) ? 204 : 400 });
    }
    if ((event.type !== 'result-added' && event.type !== 'result-updated') || !isRecord(event.result)) {
      return new Response(null, { status: 400 });
    }

    const resultId = concept2Id(event.result.id);
    const accountId = concept2Id(event.result.user_id);
    if (!resultId || !accountId) return new Response(null, { status: 400 });

    try {
      await handleResult({ resultId, accountId });
      return new Response(null, { status: 204 });
    } catch {
      onError?.();
      return new Response(null, { status: 503 });
    }
  };
}
