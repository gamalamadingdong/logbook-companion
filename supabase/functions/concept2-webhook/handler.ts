import { timingSafeEqual } from 'node:crypto';
import { concept2Id, isRecord, type Concept2WebhookResult } from '../_shared/concept2-webhook.ts';

const MAX_BODY_BYTES = 32 * 1024;
const SECRET_FORMAT = /^[a-f0-9]{64}$/;

type RejectionReason = 'missing_body' | 'invalid_json' | 'invalid_envelope' |
  'invalid_event' | 'invalid_result_identity' | 'invalid_deleted_identity';

function describeRejection(reason: RejectionReason, body: unknown) {
  const root = isRecord(body) ? body : undefined;
  const event = isRecord(root?.data) ? root.data : root;
  const result = isRecord(event?.result) ? event.result : undefined;
  const eventType = event?.type;
  return {
    reason,
    bodyType: typeof body,
    dataType: typeof root?.data,
    rootHasEventType: typeof root?.type === 'string',
    eventType: eventType === 'result-added' || eventType === 'result-updated' || eventType === 'result-deleted'
      ? eventType
      : typeof eventType,
    resultType: typeof event?.result,
    resultIdType: typeof result?.id,
    accountIdType: typeof result?.user_id,
    deletedIdType: typeof event?.result_id,
  };
}

interface Dependencies {
  secret: string;
  handleResult: (result: Concept2WebhookResult) => Promise<void>;
  onError?: () => void;
  onInvalidPayload?: (details: ReturnType<typeof describeRejection>) => void;
}

export function createConcept2WebhookHandler({ secret, handleResult, onError, onInvalidPayload }: Dependencies) {
  const encoder = new TextEncoder();
  const expected = encoder.encode(secret);

  function rejectPayload(reason: RejectionReason, body?: unknown) {
    onInvalidPayload?.(describeRejection(reason, body));
    return new Response(null, { status: 400 });
  }

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    if (!SECRET_FORMAT.test(secret)) return new Response(null, { status: 503 });

    // Concept2 documents a URL field and does not document signing headers.
    const provided = new URL(request.url).pathname.split('/').at(-1) ?? '';
    if (!SECRET_FORMAT.test(provided) || !timingSafeEqual(expected, encoder.encode(provided))) {
      return new Response(null, { status: 401 });
    }

    const reader = request.body?.getReader();
    if (!reader) return rejectPayload('missing_body');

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
      return rejectPayload('invalid_json');
    } finally {
      reader.releaseLock();
    }

    if (!isRecord(body)) return rejectPayload('invalid_envelope', body);
    // Production sends flat events. Concept2 also documents a data wrapper.
    const event = body.data === undefined && typeof body.type === 'string' ? body : body.data;
    if (!isRecord(event)) return rejectPayload('invalid_envelope', body);

    if (event.type === 'result-deleted') {
      return concept2Id(event.result_id) ? new Response(null, { status: 204 }) : rejectPayload('invalid_deleted_identity', body);
    }
    if ((event.type !== 'result-added' && event.type !== 'result-updated') || !isRecord(event.result)) {
      return rejectPayload('invalid_event', body);
    }

    const resultId = concept2Id(event.result.id);
    const accountId = concept2Id(event.result.user_id);
    if (!resultId || !accountId) return rejectPayload('invalid_result_identity', body);

    try {
      await handleResult({ resultId, accountId });
      return new Response(null, { status: 204 });
    } catch {
      onError?.();
      return new Response(null, { status: 503 });
    }
  };
}
