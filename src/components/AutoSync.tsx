import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../hooks/useAuth';
import {
    Concept2SyncContext, EMPTY_CONCEPT2_SYNC_STATUS, type Concept2SyncStatus,
} from '../hooks/useConcept2SyncStatus';
import {
    getC2SyncJob, getLatestC2SyncJob, hasC2SyncConnection, startC2SyncJob,
    type C2SyncJob, type StartC2SyncJobOptions,
} from '../services/c2SyncJobService';
import { resolveConcept2SyncQueryParams } from '../utils/concept2SyncRange';

const MINUTE = 60_000;
const AUTO_INTERVAL = 15 * MINUTE;
const RETRY_INTERVAL = 5 * MINUTE;
const STALLED_AFTER = 15 * MINUTE;
const POLL_INTERVAL = 5000;

const isActive = (job: C2SyncJob | null) => job?.status === 'queued' || job?.status === 'running';
const hasStalled = (job: C2SyncJob | null) => !!job && isActive(job)
    && Date.now() - Date.parse(job.updated_at) >= STALLED_AFTER;

function readCounter(job: C2SyncJob | null, key: string) {
    const counters = job?.metadata.counters;
    const value = counters && typeof counters === 'object' ? (counters as Record<string, unknown>)[key] : null;
    return typeof value === 'number' ? value : 0;
}

type SyncSnapshot = { userId: string; state: Concept2SyncStatus };

export function AutoSync({ children }: { children?: ReactNode }) {
    const { user, profile, profileLoading, tokensReady, isGuest } = useAuth();
    const userId = isGuest ? null : user?.id;
    const [snapshot, setSnapshot] = useState<SyncSnapshot | null>(null);
    const state = snapshot && snapshot.userId === userId ? snapshot.state : EMPTY_CONCEPT2_SYNC_STATUS;

    return (
        <Concept2SyncContext.Provider value={state}>
            {userId && (
                <SyncSession
                    key={userId}
                    userId={userId}
                    ready={tokensReady && !profileLoading}
                    autoEnabled={profile?.preferences?.auto_sync !== false}
                    publish={setSnapshot}
                />
            )}
            {children}
        </Concept2SyncContext.Provider>
    );
}

function SyncSession({ userId, ready, autoEnabled, publish }: {
    userId: string;
    ready: boolean;
    autoEnabled: boolean;
    publish: (snapshot: SyncSnapshot) => void;
}) {
    const [job, setJob] = useState<C2SyncJob | null>(null);
    const [connected, setConnected] = useState<boolean | null>(null);
    const [checking, setChecking] = useState(false);
    const [starting, setStarting] = useState(false);
    const [pendingJobId, setPendingJobId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [workoutRevision, setWorkoutRevision] = useState(0);
    const lastJob = useRef<C2SyncJob | null>(null);
    const pending = useRef<{ id: string; createdAt: number } | null>(null);
    const nextAutoCheck = useRef(0);
    const request = useRef<AbortController | null>(null);

    const rememberJob = useCallback((next: C2SyncJob | null) => {
        const previous = lastJob.current;
        lastJob.current = next;
        setJob(next);
        if (next && !isActive(next) && (previous?.id !== next.id || isActive(previous)) &&
            readCounter(next, 'workouts_processed') > 0) {
            setWorkoutRevision(revision => revision + 1);
        }
    }, []);

    const checkSync = useCallback(async (manualOptions?: StartC2SyncJobOptions) => {
        if (request.current || !ready) return;
        if (!manualOptions && (document.visibilityState === 'hidden' || !navigator.onLine)) return;

        const operation = new AbortController();
        request.current = operation;
        setChecking(true);
        try {
            const trackedId = pending.current?.id ?? (isActive(lastJob.current) && !hasStalled(lastJob.current) ? lastJob.current?.id : undefined);
            if (!trackedId) {
                const linked = await hasC2SyncConnection(userId);
                if (operation.signal.aborted) return;
                setConnected(linked);
                if (!linked) {
                    rememberJob(null);
                    setError(null);
                    return;
                }
            }
            const latest = trackedId ? await getC2SyncJob(trackedId) : await getLatestC2SyncJob(userId);
            if (operation.signal.aborted || (latest && latest.user_id !== userId)) return;
            pending.current = null;
            setPendingJobId(null);
            rememberJob(latest);
            setError(null);
            if (isActive(latest) && !hasStalled(latest)) return;
            if (trackedId && !manualOptions && !isActive(latest)) return;

            const now = Date.now();
            if (!manualOptions && (!autoEnabled || now < nextAutoCheck.current ||
                document.visibilityState === 'hidden' || !navigator.onLine)) return;

            let options = manualOptions;
            if (!options) {
                const lastAuto = latest?.metadata.automatic === true ? latest
                    : latest ? await getLatestC2SyncJob(userId, { automaticOnly: true }) : null;
                if (operation.signal.aborted || document.visibilityState === 'hidden' || !navigator.onLine) return;

                if (lastAuto) {
                    const lastAutoAge = now - Date.parse(lastAuto.finished_at ?? lastAuto.created_at);
                    const cooldown = lastAuto.status === 'succeeded' ? AUTO_INTERVAL : RETRY_INTERVAL;
                    if (lastAutoAge < cooldown) return;
                }

                const cursor = lastAuto?.status === 'succeeded' && readCounter(lastAuto, 'workouts_failed') === 0
                    ? lastAuto.created_at : null;
                const { from } = resolveConcept2SyncQueryParams({ range: 'sinceLastSync' }, new Date(now), cursor);
                options = {
                    requestedFrom: !cursor && lastAuto?.requested_from ? lastAuto.requested_from : from,
                    metadata: { automatic: true },
                };
            }
            setStarting(true);
            nextAutoCheck.current = now + RETRY_INTERVAL;
            const receipt = await startC2SyncJob(userId, options);
            if (operation.signal.aborted) return;

            pending.current = { id: receipt.job_id, createdAt: now };
            setPendingJobId(receipt.job_id);
            const started = await getC2SyncJob(receipt.job_id);
            if (operation.signal.aborted || started.user_id !== userId) return;
            pending.current = null;
            setPendingJobId(null);
            rememberJob(started);
        } catch (err) {
            if (operation.signal.aborted) return;
            if (pending.current && Date.now() - pending.current.createdAt >= STALLED_AFTER) {
                pending.current = null;
                setPendingJobId(null);
            }
            console.error('Could not check Concept2 sync', err);
            setError('Could not check Concept2 sync. Try again from Sync Data.');
        } finally {
            if (!operation.signal.aborted) {
                request.current = null;
                setChecking(false);
                setStarting(false);
            }
        }
    }, [autoEnabled, ready, rememberJob, userId]);

    useEffect(() => () => {
        request.current?.abort();
        request.current = null;
    }, []);

    useEffect(() => {
        const wake = () => { void checkSync(); };
        wake();
        document.addEventListener('visibilitychange', wake);
        window.addEventListener('focus', wake);
        window.addEventListener('pageshow', wake);
        window.addEventListener('online', wake);
        window.addEventListener('concept2-token-updated', wake);
        return () => {
            document.removeEventListener('visibilitychange', wake);
            window.removeEventListener('focus', wake);
            window.removeEventListener('pageshow', wake);
            window.removeEventListener('online', wake);
            window.removeEventListener('concept2-token-updated', wake);
        };
    }, [checkSync]);

    const stalled = hasStalled(job);
    const inProgress = starting || !!pendingJobId || (isActive(job) && !stalled);
    const trackedJobId = pendingJobId ?? (inProgress ? job?.id : undefined);
    useEffect(() => {
        if (!trackedJobId) return;
        const timer = window.setInterval(() => { void checkSync(); }, POLL_INTERVAL);
        return () => window.clearInterval(timer);
    }, [checkSync, trackedJobId]);

    const saved = readCounter(job, 'workouts_processed');
    const failed = readCounter(job, 'workouts_failed');
    const status = stalled && !inProgress ? 'Concept2 sync stalled.'
        : error ? 'Could not check Concept2 sync.'
        : inProgress ? 'Syncing Concept2 workouts…'
        : job?.status === 'succeeded' && failed ? 'Some Concept2 workouts could not sync.'
        : job?.status === 'succeeded' && saved ? `${saved} Concept2 ${saved === 1 ? 'workout' : 'workouts'} synced.`
        : job?.status === 'succeeded' ? 'Last Concept2 sync found no new workouts.'
        : job?.status === 'failed' ? 'Concept2 sync failed.'
        : job?.status === 'canceled' ? 'Concept2 sync canceled.' : null;

    useEffect(() => {
        publish({
            userId,
            state: { job, connected, status, error, inProgress, stalled, checking, starting, workoutRevision, startSync: checkSync },
        });
    }, [publish, userId, job, connected, status, error, inProgress, stalled, checking, starting, workoutRevision, checkSync]);

    return null;
}
