import { strict as assert } from 'node:assert';
import { handleC2SyncBatch } from './index.ts';

Deno.test('the batch entry point imports one owned result and safely replays an edit', async () => {
  const originalFetch = globalThis.fetch;
  const supabaseUrl = 'https://db.example.test';
  const serviceKey = 'test-service-role';
  const originalUrl = Deno.env.get('SUPABASE_URL');
  const originalKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  Deno.env.set('SUPABASE_URL', supabaseUrl);
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', serviceKey);

  const owner = 'owner-id';
  const job = {
    id: 'job-id', user_id: owner, status: 'queued', attempt_count: 0,
    metadata: { trigger: 'concept2-webhook', webhook_result_id: 745, webhook_account_id: 23 },
  };
  const c2 = {
    id: 745, user_id: 23, date: '2026-12-04 08:00:00', distance: 500,
    time: 1000, type: 'rower', workout_type: 'FixedDistanceSplits',
  };
  const workouts: Array<Record<string, unknown>> = [];
  let detailRequests = 0;
  let workoutWrites = 0;
  let simulatedConcurrentEdit = false;
  let accountId: string | null = '23';
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === 'log.concept2.com') {
      assert.equal(request.headers.get('Authorization'), 'Bearer athlete-token');
      if (url.pathname === '/api/users/me/results/745') {
        detailRequests += 1;
        return Response.json({ data: c2 });
      }
      if (url.pathname === '/api/users/me/results/745/strokes') return Response.json({ data: [] });
      if (url.pathname === '/api/users/me') return Response.json({ data: { id: 23 } });
      if (url.pathname === '/api/users/me/results') return Response.json({ data: [] });
      throw new Error('Unexpected Concept2 request ' + url.pathname);
    }

    const table = url.pathname.split('/').at(-1);
    const { method } = request;
    const select = url.searchParams.get('select');
    if (table === 'c2_sync_jobs') {
      if (method === 'GET') return Response.json([job]);
      if (select) return Response.json({ ...job, status: 'running' });
      return new Response(null, { status: 204 });
    }
    if (table === 'user_integrations') {
      if (method === 'PATCH') {
        assert.equal(url.searchParams.get('user_id'), 'eq.' + owner);
        assert.equal(url.searchParams.get('concept2_connection_revision'), 'eq.fake-revision');
        assert.equal(url.searchParams.get('concept2_token'), null);
        const update = await request.json();
        accountId = update.concept2_user_id;
        return new Response(null, { status: 204 });
      }
      return Response.json({
        concept2_token: 'athlete-token', concept2_refresh_token: 'refresh-token',
        concept2_expires_at: '2099-01-01T00:00:00Z', concept2_user_id: accountId,
        concept2_connection_revision: 'fake-revision',
      });
    }
    if (table === 'workout_logs' && method === 'GET') {
      assert.equal(url.searchParams.get('user_id'), 'eq.' + owner);
      return Response.json(workouts);
    }
    if (url.pathname === '/rest/v1/rpc/apply_concept2_webhook_workout') {
      const args = await request.json();
      assert.equal(args.p_user_id, owner);
      assert.equal(args.p_account_id, '23');
      assert.equal(args.p_connection_revision, 'fake-revision');
      assert.equal(args.p_external_id, '745');
      const existing = workouts[0];
      if (!existing) {
        assert.equal(args.p_expected_id, null);
        workouts.push({ ...args.p_workout, id: 'workout-id', updated_at: '2026-12-04T08:01:00Z' });
      } else {
        assert.equal(args.p_expected_id, 'workout-id');
        assert.equal(args.p_expected_updated_at, existing.updated_at);
        if (!simulatedConcurrentEdit) {
          simulatedConcurrentEdit = true;
          Object.assign(existing, { notes: 'Notes saved during import', updated_at: '2026-12-04T08:02:00Z' });
          return Response.json(null);
        }
        existing.distance_meters = args.p_workout.distance_meters;
      }
      workoutWrites += 1;
      return Response.json({ id: 'workout-id', updated_at: workouts[0].updated_at });
    }
    if (table === 'workout_templates' || table === 'user_baseline_metrics') return Response.json([]);
    if (table === 'user_profiles' || table === 'c2_sync_job_items' || table === 'workout_power_distribution') {
      return new Response(null, { status: 204 });
    }
    throw new Error('Unexpected Supabase request ' + url.pathname);
  };

  function run() {
    return handleC2SyncBatch(new Request(supabaseUrl + '/functions/v1/run-c2-sync-batch', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + serviceKey },
      body: JSON.stringify({ job_id: job.id }),
    }));
  }

  try {
    const added = await (await run()).json();
    assert.equal(added.status, 'succeeded', JSON.stringify(added));
    assert.equal(workouts[0].distance_meters, 500);
    Object.assign(workouts[0], {
      notes: 'Private notes', manual_rwn: '1x500m', canonical_name: 'Manual name', template_id: 'linked-template',
    });
    c2.distance = 520;
    const edited = await (await run()).json();
    assert.equal(edited.status, 'succeeded', JSON.stringify(edited));
    assert.equal(workouts.length, 1);
    assert.equal(workouts[0].distance_meters, 520);
    assert.equal(workouts[0].notes, 'Notes saved during import');
    assert.equal(workouts[0].manual_rwn, '1x500m');
    assert.equal(workouts[0].canonical_name, 'Manual name');
    assert.equal(workouts[0].template_id, 'linked-template');
    assert.equal(detailRequests, 3);
    assert.equal(workoutWrites, 2);

    c2.user_id = 24;
    const mismatched = await run();
    assert.equal(mismatched.status, 500);
    assert.equal(workoutWrites, 2);

    // An existing linked account gains webhook routing from ordinary sync,
    // even when that sync finds no workouts.
    accountId = null;
    job.metadata.trigger = 'start-c2-sync';
    const ordinarySync = await (await run()).json();
    assert.equal(ordinarySync.status, 'succeeded', JSON.stringify(ordinarySync));
    assert.equal(accountId, '23');
    accountId = '22';
    assert.equal((await (await run()).json()).status, 'succeeded');
    assert.equal(accountId, '23');
    assert.equal(detailRequests, 4);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) Deno.env.delete('SUPABASE_URL');
    else Deno.env.set('SUPABASE_URL', originalUrl);
    if (originalKey === undefined) Deno.env.delete('SUPABASE_SERVICE_ROLE_KEY');
    else Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', originalKey);
  }
});
