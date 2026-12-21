import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { connectConcept2 } from '../services/concept2Auth';
import { requireProductionConcept2 } from '../services/concept2Environment';
import { supabase } from '../services/supabase';
import { Button, Card } from './ui';

type Props = {
    userId: string;
    connected: boolean;
    busy: boolean;
    needsReconnect: boolean;
    finishedAt?: string | null;
};

type Connection = { concept2_user_id: string | number | null; concept2_connection_revision: string };

export function Concept2Connection({ userId, connected, busy, needsReconnect, finishedAt }: Props) {
    const [account, setAccount] = useState<Connection | null>(null);
    const [confirming, setConfirming] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        let active = true;
        setAccount(null);
        setConfirming(false);
        setError('');
        if (!connected) return;
        async function load() {
            const { data, error } = await supabase.from('user_integrations')
                .select('concept2_user_id, concept2_connection_revision')
                .eq('user_id', userId).not('concept2_token', 'is', null).maybeSingle();
            if (!active) return;
            if (error || !data) setError('Could not verify your saved connection. Check again before disconnecting.');
            else setAccount(data);
        }
        void load();
        return () => { active = false; };
    }, [connected, userId, retry, finishedAt]);

    async function disconnect() {
        if (!account || saving || busy) return;
        setSaving(true);
        setError('');
        try {
            requireProductionConcept2();
            const session = await supabase.auth.getSession();
            if (session.data.session?.user.id !== userId) throw new Error();
            const { data, error } = await supabase.from('user_integrations').update({
                concept2_token: null, concept2_refresh_token: null,
                concept2_expires_at: null, concept2_user_id: null,
            }).eq('user_id', userId).eq('concept2_connection_revision', account.concept2_connection_revision)
                .select('user_id').maybeSingle();
            if (error || !data) throw new Error();
            if ((await supabase.auth.getSession()).data.session?.user.id !== userId) return;
            localStorage.removeItem('concept2_token');
            localStorage.removeItem('concept2_refresh_token');
            localStorage.removeItem('concept2_expires_at');
            setConfirming(false);
            setAccount(null);
            window.dispatchEvent(new CustomEvent('concept2-token-updated'));
            toast.success('Concept2 disconnected. Your workouts are still saved.');
        } catch {
            setError('Could not confirm disconnection. Check the current connection and try again.');
        } finally {
            setSaving(false);
        }
    }

    return <Card className="space-y-3" role="region" aria-label="Concept2 connection">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-content-primary">Concept2 connection</h2>
            <span role="status" className="rounded-full bg-surface-secondary px-3 py-1 text-sm text-content-secondary">
                {needsReconnect ? 'Reauthorization needed' : connected ? 'Connected' : 'Disconnected'}
            </span>
        </div>
        <div className="space-y-1 text-sm text-content-secondary">
            {account?.concept2_user_id && <p>Logbook account #{account.concept2_user_id}</p>}
            {connected && finishedAt && <p>Last successful sync · {new Date(finishedAt).toLocaleString()}</p>}
            <p>{connected
                ? 'Publishing permission is unverified. Reauthorize to request workout read and write access without disconnecting first.'
                : 'Connect your Concept2 Logbook to import workouts and request publishing access.'}</p>
        </div>
        {confirming ? <div className="space-y-3 rounded-lg border border-border p-3">
            <p id="disconnect-warning" className="text-sm text-content-primary">Disconnect Concept2? Sync will stop across your devices. Imported workouts will stay in ReadyAll Training.</p>
            <div className="flex flex-col gap-2 sm:flex-row">
                <Button autoFocus className="min-h-11" variant="secondary" disabled={saving}
                    onClick={() => { setConfirming(false); setError(''); }}>Cancel</Button>
                <Button className="min-h-11" variant="danger" aria-describedby="disconnect-warning"
                    disabled={busy} loading={saving} onClick={disconnect}>Confirm disconnect</Button>
            </div>
        </div> : <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="min-h-11" disabled={busy || saving} onClick={() => void connectConcept2()}>
                {connected ? 'Reauthorize Concept2' : 'Connect Concept2'}
            </Button>
            {connected && <Button className="min-h-11" variant="secondary" disabled={busy || saving || !account}
                onClick={() => setConfirming(true)}>Disconnect</Button>}
        </div>}
        {error && <div role="alert" className="text-sm text-content-secondary">{error}
            <Button className="min-h-11" variant="ghost" onClick={() => setRetry(value => value + 1)}>Check again</Button>
        </div>}
    </Card>;
}
