// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Analytics } from './Analytics';

const mocks = vi.hoisted(() => ({
    from: vi.fn(), goals: vi.fn(), baseline: vi.fn(), fetchPRs: vi.fn(), buckets: vi.fn(),
}));
vi.mock('../services/supabase', () => ({ supabase: { from: mocks.from }, getUserGoals: mocks.goals }));
vi.mock(import('../utils/paceCalculator'), async original => ({ ...await original(), getUserBaseline2kWatts: mocks.baseline }));
vi.mock('../utils/prDetection', () => ({ fetchUserPRs: mocks.fetchPRs }));
vi.mock('../services/workoutService', () => ({ workoutService: { getAggregatedPowerBuckets: mocks.buckets } }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ profile: { user_id: 'owner' } }) }));
vi.mock('../hooks/useTrainingBlockMatchingContext', () => ({ useTrainingBlockMatchingContext: () => ({}) }));
vi.mock('../components/analytics/BaselineInput', () => ({ BaselineInput: () => null }));
vi.mock('../components/analytics/PRList', () => ({ PRList: ({ prs }: { prs: { workoutId: string }[] }) =>
    <output>{prs.map(pr => pr.workoutId).join(',')}</output> }));
vi.mock('../components/analytics/SteadyStateAnalysis', () => ({ SteadyStateAnalysis: () => null }));
vi.mock('../components/analytics/PowerProfileTab', () => ({ PowerProfileTab: () => null }));

const host = document.createElement('div');
let root: Root;
const pages: { raw: boolean; recent: boolean; offset: number }[] = [];
const weekly = { id: 'weekly', type: 'weekly_distance', target_value: 10000, is_active: true };
const recent = { id: 'today', completed_at: new Date().toISOString(), distance_meters: 2000, duration_seconds: 480 };
const older = Array.from({ length: 1001 }, (_, i) => ({
    ...recent, id: 'old-' + i, completed_at: '2015-01-01T00:00:00Z', duration_seconds: i === 1000 ? 420 : 500,
}));
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 300));
    vi.clearAllMocks();
    pages.length = 0;
    root = createRoot(host);
    mocks.goals.mockResolvedValue([weekly]);
    mocks.baseline.mockResolvedValue(202);
    mocks.buckets.mockResolvedValue({});
    mocks.from.mockImplementation((table: string) => ({
        select(columns: string) {
            expect(table).toBe('workout_logs');
            let isRecent = false;
            const query = {
                eq(key: string, id: string) { expect([key, id]).toEqual(['user_id', 'owner']); return query; },
                gte() { isRecent = true; return query; },
                lt() { return query; },
                order() { return query; },
                range(offset: number, end: number) {
                    return { abortSignal: async () => {
                        pages.push({ raw: columns.includes('raw_data'), recent: isRecent, offset });
                        return { data: (isRecent ? [recent] : older).slice(offset, end + 1), error: null };
                    } };
                },
            };
            return query;
        },
    }));
});
afterEach(() => {
    act(() => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});
async function click(label: string) {
    await act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!.click());
}
async function render() {
    await act(async () => root.render(<MemoryRouter><Analytics /></MemoryRouter>));
}

it('loads recent details and older summaries once, then reuses full history across record tab visits', async () => {
    await render();
    expect(host.textContent).toContain('Weekly Distance');
    expect(pages.filter(p => p.raw)).toEqual([{ raw: true, recent: true, offset: 0 }]);
    expect(pages.filter(p => !p.raw).map(p => p.offset)).toEqual([0, 1000]);
    await click('Records & Benchmarks');
    expect(host.querySelector('output')?.textContent).toContain('old-1000');
    await click('Overview');
    await click('Records & Benchmarks');
    expect(pages.filter(p => p.raw && !p.recent).map(p => p.offset)).toEqual([0, 200, 400, 600, 800, 1000]);
    expect(mocks.goals).toHaveBeenCalledOnce();
    expect(mocks.fetchPRs).not.toHaveBeenCalled();
    expect(mocks.buckets).toHaveBeenCalledOnce();
});

it('uses all-time results for benchmark goals without a second PR scan', async () => {
    mocks.goals.mockResolvedValue([weekly, { ...weekly, id: 'pb', type: 'benchmark_goal', metric_key: '2k', target_value: 300 }]);
    await render();
    expect(host.textContent).toContain('1:45');
    expect(mocks.fetchPRs).not.toHaveBeenCalled();
    expect(pages.filter(p => p.raw && !p.recent)).toHaveLength(6);
});

it('offers retry after a failed load instead of staying on the skeleton', async () => {
    mocks.goals.mockRejectedValueOnce(new Error('offline'));
    await render();
    expect(host.querySelector('[role=alert]')).toBeTruthy();
    await click('Try again');
    expect(host.textContent).toContain('Weekly Distance');
});

it('includes older workouts in all-time charts without repeating recent detail requests', async () => {
    await render();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="All time"]')!.click());
    expect(mocks.buckets.mock.calls.at(-1)?.[0]).toHaveLength(1002);
    expect(pages.filter(page => page.recent)).toHaveLength(1);
});
