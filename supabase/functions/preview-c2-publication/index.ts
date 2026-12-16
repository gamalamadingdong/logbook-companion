import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createPreviewHandler } from './handler.ts';

declare const Deno: {
  env: { get: (key: string) => string | undefined };
  serve: (handler: (request: Request) => Promise<Response>) => void;
};

const url = Deno.env.get('SUPABASE_URL');
const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
if (!url || !anonKey) throw new Error('Supabase preview configuration is unavailable.');

const callerClient = (token: string) => createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${token}` } },
});

Deno.serve(createPreviewHandler({
  async authenticate(token) {
    const { data, error } = await callerClient(token).auth.getUser(token);
    if (!error) return data.user?.id ?? null;
    if (error.status === 400 || error.status === 401 || error.status === 403) return null;
    throw error;
  },
  async loadWorkout(token, userId, workoutId) {
    const { data, error } = await callerClient(token).from('workout_logs')
      .select('id,user_id,source,workout_type,completed_at,distance_meters,duration_seconds,rest_distance_meters,manual_rwn,external_id,template_id,raw_data,c2_published_at')
      .eq('id', workoutId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
}));
