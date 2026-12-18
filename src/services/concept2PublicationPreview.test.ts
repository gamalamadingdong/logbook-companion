import { describe, expect, it, vi } from 'vitest';
import { createPreviewHandler } from '../../supabase/functions/preview-c2-publication/handler';

const workout = {
  id: '44444444-5555-4666-8777-888888888888',
  user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  source: 'manual',
  workout_type: 'row',
  completed_at: '2026-09-18T12:30:00.000Z',
  distance_meters: 2000,
  duration_seconds: 480,
  rest_distance_meters: null,
  manual_rwn: '2000m',
  external_id: null,
  c2_published_at: null,
  template_id: null,
  raw_data: { source: 'training_block_manual_entry', mode: 'row' },
};

function previewRequest(
  overrides: Record<string, unknown> = {},
  authorization = 'Bearer session',
) {
  return new Request('https://example.test/preview-c2-publication', {
    method: 'POST',
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workout_id: workout.id, timezone: 'America/New_York',
      privacy: 'private', weight_class: 'L', ...overrides,
    }),
  });
}

describe('Concept2 production publication preview', () => {
  it.each(['https://logbook.readyall.org', 'capacitor://localhost'])(
    'accepts preflight from %s without reading athlete data', async (origin) => {
      const deps = { authenticate: vi.fn(), loadWorkout: vi.fn() };
      const response = await createPreviewHandler(deps)(new Request(previewRequest().url, {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'authorization, apikey, content-type, x-client-info',
        },
      }));
      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST');
      for (const header of ['authorization', 'apikey', 'content-type', 'x-client-info']) {
        expect(response.headers.get('Access-Control-Allow-Headers')).toContain(header);
      }
      expect(deps.authenticate).not.toHaveBeenCalled();
      expect(deps.loadWorkout).not.toHaveBeenCalled();
    },
  );

  it('maps the signed-in athlete’s measured workout and ignores caller-supplied measurements', async () => {
    const authenticate = vi.fn().mockResolvedValue(workout.user_id);
    const loadWorkout = vi.fn().mockResolvedValue(workout);
    const preview = createPreviewHandler({ authenticate, loadWorkout });
    const response = await preview(previewRequest({ distance: 3, time: 1, user_id: 'other' }));

    expect(authenticate).toHaveBeenCalledWith('session');
    expect(loadWorkout).toHaveBeenCalledWith('session', workout.user_id, workout.id);
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toMatchObject({
      workout_id: workout.id,
      payload: {
        type: 'rower', distance: 2000, time: 4800, date: '2026-09-18 08:30:00',
        weight_class: 'L', privacy: 'private', comments: `Logbook Companion workout ID: ${workout.id}`,
      },
    });
  });

  it('requires authentication before loading a workout', async () => {
    const authenticate = vi.fn().mockResolvedValue(null);
    const loadWorkout = vi.fn();
    const preview = createPreviewHandler({ authenticate, loadWorkout });

    const missing = await preview(previewRequest({}, ''));
    expect(missing.status).toBe(401);
    expect(missing.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await preview(previewRequest())).status).toBe(401);
    expect(loadWorkout).not.toHaveBeenCalled();
  });

  it.each([
    ['unavailable', null, 404],
    ['another owner’s', { ...workout, user_id: 'other' }, 404],
    ['already linked', { ...workout, external_id: '123' }, 409],
    ['already published', { ...workout, c2_published_at: workout.completed_at }, 409],
    ['development test', { ...workout, raw_data: {
      ...workout.raw_data, entry_surface: 'concept2_development_test',
    } }, 422],
    ['development fixture', { ...workout, raw_data: { source: 'concept2_development_fixture' } }, 422],
    ['future', { ...workout, completed_at: '2100-01-01T00:00:00Z' }, 422],
    ['incomplete', { ...workout, duration_seconds: null }, 422],
  ])('declines an %s workout', async (_name, row, status) => {
    const preview = createPreviewHandler({
      authenticate: vi.fn().mockResolvedValue(workout.user_id),
      loadWorkout: vi.fn().mockResolvedValue(row),
    });
    expect((await preview(previewRequest())).status).toBe(status);
  });

  it('checks time zone and publication options before querying the workout', async () => {
    const loadWorkout = vi.fn();
    const preview = createPreviewHandler({
      authenticate: vi.fn().mockResolvedValue(workout.user_id), loadWorkout,
    });
    expect((await preview(previewRequest({ timezone: 'Invalid/Zone' }))).status).toBe(400);
    expect((await preview(previewRequest({ weight_class: 'unknown' }))).status).toBe(400);
    expect((await preview(previewRequest({ privacy: 'public' }))).status).toBe(400);
    expect(loadWorkout).not.toHaveBeenCalled();
  });
});
