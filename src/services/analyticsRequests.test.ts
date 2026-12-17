import { expect, it, vi } from 'vitest';
import { fetchUserPRs } from '../utils/prDetection';
import { workoutService } from './workoutService';

const from = vi.hoisted(() => vi.fn());
vi.mock('./supabase', () => ({ supabase: { from } }));

it('stops fetching history when the dashboard benchmark request is cancelled', async () => {
    const controller = new AbortController();
    const abortSignal = vi.fn(async (signal: AbortSignal) => {
        expect(signal).toBe(controller.signal);
        controller.abort();
        return { data: Array(200).fill({}), error: null };
    });
    const query = { select: () => query, eq: () => query, order: () => query, range: () => query, abortSignal };
    from.mockReturnValue(query);
    expect(await fetchUserPRs('owner', controller.signal)).toEqual([]);
    expect(abortSignal).toHaveBeenCalledOnce();
});

it('merges seconds by watt across bounded ID requests without losing workouts', async () => {
    const ids = Array.from({ length: 1002 }, (_, i) => String(i));
    const batches: string[][] = [];
    from.mockReturnValue({ select: () => ({
        in: async (_key: string, batch: string[]) => {
            batches.push(batch);
            return { data: batch.map(() => ({ buckets: { 200: 3, 205: 1 } })), error: null };
        },
    }) });
    expect(await workoutService.getAggregatedPowerBuckets(ids)).toEqual({ 200: 3006, 205: 1002 });
    expect(batches.flat()).toEqual(ids);
    expect(batches.every(batch => batch.length <= 100)).toBe(true);
});
