import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.90.1';
import { isRecord } from '../_shared/concept2-webhook.ts';
import { createConcept2WebhookHandler } from './handler.ts';

const secret = Deno.env.get('CONCEPT2_WEBHOOK_SECRET') ?? '';
const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

Deno.serve(createConcept2WebhookHandler({
  secret,
  async handleResult({ resultId, accountId }) {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: connection, error: lookupError } = await supabase
      .from('user_integrations')
      .select('user_id')
      .eq('concept2_user_id', String(accountId))
      .not('concept2_token', 'is', null)
      .maybeSingle();
    if (lookupError) throw new Error('Concept2 webhook connection lookup failed.');
    if (!connection) return;

    const { data: profile, error: profileError } = await supabase
      .from('user_profiles')
      .select('preferences')
      .eq('user_id', connection.user_id)
      .maybeSingle();
    if (profileError) throw new Error('Concept2 webhook preferences could not be loaded.');
    if (isRecord(profile?.preferences) && profile.preferences.auto_sync === false) return;

    const { data: job, error: jobError } = await supabase
      .from('c2_sync_jobs')
      .insert({
        user_id: connection.user_id,
        source: 'concept2',
        metadata: {
          trigger: 'concept2-webhook',
          webhook_result_id: resultId,
          webhook_account_id: accountId,
        },
      })
      .select('id')
      .single();
    if (jobError) throw new Error('Concept2 webhook job could not be queued.');

    const response = await fetch(new URL('/functions/v1/run-c2-sync-batch', supabaseUrl), {
      method: 'POST',
      headers: { Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: job.id }),
    });
    const result = await response.json();
    if (!response.ok || result.status !== 'succeeded') {
      console.error('[concept2-webhook] Sync did not complete', { jobId: job.id, status: response.status });
      throw new Error('Concept2 webhook job did not complete.');
    }
  },
  onInvalidPayload: (details) => console.warn('[concept2-webhook] Invalid payload', details),
  onError: () => console.error('[concept2-webhook] Delivery failed'),
}));
