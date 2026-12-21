import { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import { Card, CardHeader } from '../ui/Card';
import { Select } from '../ui/Input';
import { supabase } from '../../services/supabase';
import { formatCompletedDuration } from '../../utils/completedWorkoutEntry';

type Publication = {
  available: boolean;
  connected: boolean;
  current: boolean;
  status: 'published' | 'outcome_unknown' | 'rejected' | null;
  result_id: number | null;
};
type Preview = { version: string; payload: { date: string; distance: number; time: number } };

async function call<T>(workoutId: string, action: string, fields: object = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('publish-saved-workout-to-c2', {
    body: { workout_id: workoutId, action, ...fields },
  });
  if (error) {
    const response = error.context instanceof Response ? error.context : null;
    const body = await response?.json().catch(() => null);
    if (action === 'status' && response?.status === 404 && body?.code === 'NOT_FOUND') {
      return { available: false } as T;
    }
    throw new Error(body?.error ?? 'Could not check production Concept2.');
  }
  return data as T;
}

export function Concept2ProductionPublication({ workoutId, timezone, fallback, onLock }: {
  workoutId: string;
  timezone: string;
  fallback?: React.ReactNode;
  onLock: () => void;
}) {
  const [production, setProduction] = useState<Publication>();
  const [weightClass, setWeightClass] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    call<Publication>(workoutId, 'status')
      .then(status => {
        if (!active) return;
        setProduction(status);
        if (status.status === 'published' || status.status === 'outcome_unknown') onLock();
      })
      .catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [workoutId, onLock]);

  if (production?.available === false) return fallback ?? null;

  async function run(action: 'preview' | 'publish' | 'read_back') {
    setPending(true);
    setError('');
    try {
      const fields = { timezone, weight_class: weightClass };
      if (action === 'preview') {
        setConfirmed(false);
        setPreview(await call<Preview>(workoutId, action, fields));
      } else {
        if (action === 'publish') {
          if (!preview || !confirmed) return;
          await call(workoutId, action, { ...fields, confirmed_completed: true, version: preview.version });
        } else {
          await call(workoutId, action);
        }
        const status = await call<Publication>(workoutId, 'status');
        setProduction(status);
        if (status.status === 'published' || status.status === 'outcome_unknown') onLock();
        if (status.status === 'rejected') setError('Concept2 rejected this workout. Check the measurements and production connection.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not complete the Concept2 request.');
      if (action === 'publish') {
        // Reload the durable claim before permitting another confirmation.
        const status = await call<Publication>(workoutId, 'status').catch(() => undefined);
        setProduction(status);
        if (status?.status === 'published' || status?.status === 'outcome_unknown') onLock();
      }
    } finally {
      if (action !== 'preview') {
        setConfirmed(false);
        setPreview(undefined);
      }
      setPending(false);
    }
  }

  return <Card>
    <CardHeader title="Publish to Concept2" subtitle="Send this saved RowErg workout to your production Concept2 Logbook as a private result." />
    <div className="space-y-4 text-sm text-content-secondary">
      {!production ? (!error && <p role="status">Checking your Concept2 connection…</p>) :
        production.status === 'published' ? <p role="status">Verified in Concept2 as result {production.result_id}. This workout remains in your ReadyAll Training history.</p> :
        production.status === 'outcome_unknown' ? <>
          <p role="status">Publication needs verification. Do not submit this workout again.</p>
          {production.result_id && <Button variant="secondary" loading={pending} disabled={!production.current}
            onClick={() => void run('read_back')}>Verify result {production.result_id}</Button>}
        </> :
        !production.current ? <p>{production.connected ? 'Open the web Sync page to refresh your Concept2 connection.' : 'Connect your production Concept2 account on the web Sync page.'}</p> :
        <>
          <Select label="Concept2 weight class" value={weightClass} disabled={pending}
            onChange={event => { setWeightClass(event.target.value); setPreview(undefined); setConfirmed(false); }}>
            <option value="">Select weight class</option><option value="H">Heavyweight</option><option value="L">Lightweight</option>
          </Select>
          {preview ? <>
            <p>{preview.payload.distance.toLocaleString()} m · {formatCompletedDuration(preview.payload.time / 10)} work · {preview.payload.date} ({timezone}) · Private</p>
            <label className="flex min-h-11 items-start gap-3">
              <input type="checkbox" className="mt-1 size-5" checked={confirmed} disabled={pending} onChange={event => setConfirmed(event.target.checked)} />
              <span>I completed this workout and want to send these measurements to my Concept2 Logbook.</span>
            </label>
            <Button loading={pending} disabled={!confirmed} onClick={() => void run('publish')}>Publish private result</Button>
          </> : <Button loading={pending} disabled={!weightClass} onClick={() => void run('preview')}>Preview private result</Button>}
        </>}
      {error && <p role="alert" className="text-accent-danger">{error}</p>}
    </div>
  </Card>;
}
