import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createPreviewHandler } from '../preview-c2-publication/handler.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const json = (body: object, status = 200) => Response.json(body, { status, headers: cors });
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const endpoint = 'https://log.concept2.com/api/users/me/results';
type Payload = { type: string; distance: number; time: number; date: string; comments: string };

function providerRequest(token: string, id?: number, payload?: Payload) {
  return fetch(id ? `${endpoint}/${id}` : endpoint, {
    method: payload ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.c2logbook.v1+json',
      'Content-Type': 'application/json',
    },
    body: payload ? JSON.stringify(payload) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  });
}

async function matchingResult(response: Response, payload: Payload, accountId: string, requirePrivate = true) {
  const body = await response.json();
  const result = body?.data ?? body;
  if (!Number.isSafeInteger(result?.id) || result.id <= 0 ||
      result.type !== payload.type || result.distance !== payload.distance ||
      result.time !== payload.time || result.date !== payload.date ||
      String(result.user_id) !== accountId || result.comments !== payload.comments ||
      (requirePrivate && result.privacy !== 'private')) return null;
  return Number(result.id);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return json({ error: 'Sign in to continue.' }, 401);

  try {
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return json({ error: 'Sign in to continue.' }, 401);
    if (user.id !== Deno.env.get('CONCEPT2_PRODUCTION_PILOT_USER_ID')) return json({ available: false });
    const body = await request.json().catch(() => null);
    if (typeof body?.workout_id !== 'string' || !uuid.test(body.workout_id)) {
      return json({ error: 'Choose a saved workout.' }, 400);
    }
    const id: string = body.workout_id;
    const { data: publication, error: statusError } = await admin.from('c2_production_publications')
      .select('status,result_id,account_id,payload').eq('user_id', user.id).eq('workout_id', id).maybeSingle();
    if (statusError) throw statusError;
    const { data: connection, error: connectionError } = await admin.from('user_integrations')
      .select('concept2_user_id,concept2_token,concept2_expires_at').eq('user_id', user.id).maybeSingle();
    if (connectionError) throw connectionError;
    const connected = !!connection?.concept2_token && !!connection?.concept2_user_id;
    const current = connected && Date.parse(connection?.concept2_expires_at ?? '') > Date.now() + 30_000;
    const status = {
      available: true, connected, current,
      status: publication?.status ?? null, result_id: publication?.result_id ?? null,
    };
    if (body.action === 'status') return json(status);

    const readBack = async (resultId: number, payload: Payload, accessToken: string, accountId: string) => {
      const response = await providerRequest(accessToken, resultId);
      if (!response.ok || await matchingResult(response, payload, accountId) !== resultId) {
        return json({ status: 'outcome_unknown', result_id: resultId });
      }
      const { data: linked, error } = await admin.rpc('finish_c2_production_publication', {
        p_user_id: user.id, p_workout_id: id, p_result_id: resultId,
      });
      if (error || !linked) return json({ status: 'outcome_unknown', result_id: resultId });
      return json({ status: 'published', result_id: resultId });
    };

    if (body.action === 'read_back') {
      if (publication?.status === 'published') return json(status);
      if (!current || !publication?.result_id || connection?.concept2_user_id !== publication.account_id) {
        return json({ error: 'Refresh the original Concept2 connection before checking this result.' }, 409);
      }
      return await readBack(publication.result_id, publication.payload, connection.concept2_token, publication.account_id);
    }

    if (body.action !== 'preview' && body.action !== 'publish') return json({ error: 'Unknown action.' }, 400);
    if (publication && publication.status !== 'rejected') return json(status, 409);
    const { data: workout, error: workoutError } = await admin.from('workout_logs')
      .select('id,user_id,source,workout_type,completed_at,distance_meters,duration_seconds,rest_distance_meters,manual_rwn,external_id,template_id,raw_data,c2_published_at,updated_at')
      .eq('user_id', user.id).eq('id', id).maybeSingle();
    if (workoutError) throw workoutError;
    if (!workout || workout.raw_data?.source !== 'general_manual_entry') return json({ error: 'Saved RowErg workout unavailable.' }, 404);

    const { data: development, error: developmentError } = await admin.from('c2_development_publications')
      .select('workout_id').eq('workout_id', id).eq('user_id', user.id)
      .in('status', ['published', 'outcome_unknown']).limit(1).maybeSingle();
    if (developmentError) throw developmentError;
    if (development) return json({ error: 'Choose a workout without a previous Concept2 development publication.' }, 409);

    const preview = createPreviewHandler({
      authenticate: async () => user.id,
      loadWorkout: async () => workout,
    });
    const response = await preview(new Request(request.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer verified' },
      body: JSON.stringify({ ...body, privacy: 'private' }),
    }));
    if (!response.ok) return response;
    const { payload } = await response.json();
    if (body.action === 'preview') return json({ payload, version: workout.updated_at });
    if (!current) return json({ error: 'Refresh your production Concept2 connection on the web Sync page.' }, 409);
    if (body.confirmed_completed !== true || body.version !== workout.updated_at) {
      return json({ error: 'Preview the current workout and confirm it before publishing.' }, 409);
    }

    const { data: claim, error: claimError } = await admin.rpc('claim_c2_production_publication', {
      p_user_id: user.id, p_workout_id: id, p_updated_at: workout.updated_at, p_payload: payload,
      p_account_id: connection?.concept2_user_id,
    });
    if (claimError) throw claimError;
    if (!claim) return json({ error: 'The workout or connection changed. Reload before checking its publication status.' }, 409);

    const sent = await providerRequest(claim.access_token, undefined, payload);
    if ([401, 403, 422].includes(sent.status)) {
      const { error } = await admin.from('c2_production_publications').update({ status: 'rejected' })
        .eq('workout_id', id).eq('user_id', user.id).eq('attempt_id', claim.attempt_id);
      if (error) throw error;
      return json({ status: 'rejected' });
    }
    const resultId = sent.status === 201 ? await matchingResult(sent, payload, claim.account_id, false) : null;
    if (!resultId) return json({ status: 'outcome_unknown' });
    const { error: receiptError } = await admin.from('c2_production_publications').update({ result_id: resultId })
      .eq('workout_id', id).eq('user_id', user.id).eq('attempt_id', claim.attempt_id);
    if (receiptError) throw receiptError;
    return await readBack(resultId, payload, claim.access_token, claim.account_id);
  } catch {
    return json({ error: 'Could not complete the Concept2 request. Reload and check its status before continuing.' }, 503);
  }
});
