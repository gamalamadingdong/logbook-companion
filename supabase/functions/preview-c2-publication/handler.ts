import {
  completedWorkoutFromRow,
  mapCompletedWorkoutToConcept2,
  type PublicationWorkoutRow,
} from '../_shared/concept2/publication.ts';

type PreviewWorkout = PublicationWorkoutRow & { c2_published_at: string | null };

type Dependencies = {
  authenticate: (token: string) => Promise<string | null>;
  loadWorkout: (token: string, userId: string, workoutId: string) => Promise<PreviewWorkout | null>;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: object) {
  return Response.json(body, { status, headers: { ...corsHeaders, 'Cache-Control': 'no-store' } });
}

export function createPreviewHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...corsHeaders, Allow: 'POST, OPTIONS' } });
    }
    const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return json(401, { error: 'Sign in to preview a Concept2 result.' });

    try {
      const user = await deps.authenticate(token);
      if (!user) return json(401, { error: 'Sign in to preview a Concept2 result.' });

      const body = await request.json().catch(() => null);
      if (typeof body?.workout_id !== 'string' || !uuid.test(body.workout_id) ||
          typeof body.timezone !== 'string' || body.timezone.length > 100 ||
          (body.weight_class !== 'H' && body.weight_class !== 'L') ||
          !['private', 'partners', 'logged_in', 'everyone'].includes(body.privacy)) {
        return json(400, { error: 'Choose a workout, time zone, weight class and privacy setting.' });
      }
      try {
        new Intl.DateTimeFormat('en', { timeZone: body.timezone });
      } catch {
        return json(400, { error: 'Choose a valid time zone.' });
      }

      const workout = await deps.loadWorkout(token, user, body.workout_id);
      if (!workout || workout.user_id !== user) {
        return json(404, { error: 'Workout unavailable.' });
      }
      if (workout.external_id !== null || workout.c2_published_at !== null) {
        return json(409, { error: 'This workout already has a Concept2 result or publication record.' });
      }

      const raw = workout.raw_data as Record<string, unknown> | null;
      if (raw?.source === 'concept2_development_fixture' ||
          raw?.entry_surface === 'concept2_development_test' ||
          Date.parse(workout.completed_at) > Date.now()) {
        return json(422, { error: 'Choose a completed RowErg workout.' });
      }

      try {
        const payload = mapCompletedWorkoutToConcept2(completedWorkoutFromRow(workout), {
          timezone: body.timezone,
          weightClass: body.weight_class,
          privacy: body.privacy,
        });
        return json(200, { workout_id: workout.id, payload });
      } catch {
        return json(422, { error: 'This workout lacks the measured data required for a Concept2 result.' });
      }
    } catch {
      return json(503, { error: 'Could not preview the workout. Try again.' });
    }
  };
}
