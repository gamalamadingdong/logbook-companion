// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AutoSync } from './AutoSync';
import { useConcept2SyncStatus } from '../hooks/useConcept2SyncStatus';
import { useDashboardData } from '../hooks/useDashboardData';

const mocks = vi.hoisted(() => ({
    linked: vi.fn(), latest: vi.fn(), start: vi.fn(), job: vi.fn(), browserSync: vi.fn(), recent: vi.fn(),
    auth: { user: { id: 'athlete' } as { id: string } | null, tokensReady: true, profileLoading: false, isGuest: false,
        profile: { preferences: { auto_sync: true } } },
}));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => mocks.auth }));
vi.mock('../hooks/useConcept2Sync', () => ({
    useConcept2Sync: () => ({ startSync: mocks.browserSync, syncing: false }),
}));
vi.mock('../services/c2SyncJobService', () => ({
    hasC2SyncConnection: mocks.linked, getLatestC2SyncJob: mocks.latest,
    startC2SyncJob: mocks.start, getC2SyncJob: mocks.job,
}));
vi.mock('../services/workoutService', () => ({ workoutService: { getRecentWorkouts: mocks.recent } }));
vi.mock('../services/supabase', () => ({
    getUserGoals: async () => [],
    supabase: { from: () => ({ select: () => ({ eq: () => ({
        data: [], error: null, gte: async () => ({ data: [], error: null }),
    }) }) }) },
}));

let root: Root;
const running = { id: 'job-1', user_id: 'athlete', status: 'running', metadata: {},
    created_at: '2026-11-30T16:00:00Z', updated_at: '2026-11-30T16:00:00Z' };

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(running.created_at));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    localStorage.setItem('concept2_token', 'connected');
    mocks.auth.user = { id: 'athlete' };
    mocks.auth.profile.preferences.auto_sync = true;
    mocks.linked.mockResolvedValue(true);
    mocks.latest.mockResolvedValue(null);
    mocks.browserSync.mockResolvedValue(undefined);
    mocks.start.mockResolvedValue({ job_id: running.id, status: 'queued', created_at: running.created_at });
    mocks.job.mockResolvedValue(running);
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
});

afterEach(async () => {
    await act(async () => root.unmount());
    document.body.replaceChildren();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

it('starts a bounded server import on opening the app', async () => {
    await act(async () => root.render(<AutoSync />));
    expect(mocks.start).toHaveBeenCalledWith('athlete', expect.objectContaining({ requestedFrom: '2026-10-31' }));
    expect(mocks.browserSync).not.toHaveBeenCalled();
});

it('checks for an import when a suspended mobile tab becomes visible', async () => {
    localStorage.removeItem('concept2_token');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => root.render(<AutoSync />));
    expect(mocks.start).not.toHaveBeenCalled();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    expect(mocks.start).toHaveBeenCalledTimes(1);
});

it('follows a running job instead of starting another', async () => {
    mocks.latest.mockResolvedValue(running);
    await act(async () => root.render(<AutoSync />));
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.job).toHaveBeenCalledWith(running.id);
});

it('respects the automatic sync preference', async () => {
    mocks.auth.profile.preferences.auto_sync = false;
    await act(async () => root.render(<AutoSync />));
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.browserSync).not.toHaveBeenCalled();
});

it('leaves an unlinked account idle', async () => {
    mocks.linked.mockResolvedValue(false);
    await act(async () => root.render(<AutoSync />));
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.latest).not.toHaveBeenCalled();
});

it('shows progress and updates the dashboard after the server saves a workout', async () => {
    const completed = { ...running, status: 'succeeded', metadata: { counters: { workouts_processed: 1 } } };
    mocks.job.mockResolvedValueOnce(running).mockResolvedValue(completed);
    mocks.recent.mockResolvedValueOnce([]).mockResolvedValue([{ name: 'New morning row' }]);

    function DashboardView() {
        const { status } = useConcept2SyncStatus();
        const { recentWorkouts } = useDashboardData();
        return <><span role="status">{status}</span><div>{recentWorkouts.map(workout => workout.name).join(', ')}</div></>;
    }

    await act(async () => root.render(<AutoSync><DashboardView /></AutoSync>));
    expect(document.querySelector('[role="status"]')?.textContent).toContain('Syncing Concept2');
    expect(document.body.textContent).not.toContain('New morning row');
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(document.querySelector('[role="status"]')?.textContent).toContain('1 Concept2 workout synced');
    expect(document.body.textContent).toContain('New morning row');
    expect(mocks.recent).toHaveBeenCalledTimes(2);
});


it('keeps an auth callback mounted while the signed-in session is restored', async () => {
    const onMount = vi.fn();
    function Callback() {
        useEffect(() => { onMount(); }, []);
        return null;
    }
    mocks.auth.user = null;
    await act(async () => root.render(<AutoSync><Callback /></AutoSync>));
    mocks.auth.user = { id: 'athlete' };
    await act(async () => root.render(<AutoSync><Callback /></AutoSync>));
    expect(onMount).toHaveBeenCalledTimes(1);
});

it('starts a fresh import if an older job stopped making progress', async () => {
    mocks.latest.mockResolvedValue({ ...running, id: 'stalled-job',
        created_at: '2026-11-30T14:00:00Z', updated_at: '2026-11-30T15:44:00Z' });
    await act(async () => root.render(<AutoSync />));
    expect(mocks.start).toHaveBeenCalledTimes(1);
});

it('preserves the automatic import window after a manual import', async () => {
    mocks.latest
        .mockResolvedValueOnce({ ...running, status: 'succeeded' })
        .mockResolvedValueOnce({
            ...running, id: 'previous-auto', status: 'succeeded', created_at: '2026-10-10T16:00:00Z',
            metadata: { automatic: true },
        });
    await act(async () => root.render(<AutoSync />));
    expect(mocks.start).toHaveBeenCalledWith('athlete', expect.objectContaining({ requestedFrom: '2026-10-09' }));
});
