import { describe, expect, it, vi } from 'vitest';
import { DEMO_WORKOUTS } from './demoData';
import { demoComparison, demoHistory, findDemoWorkout, searchDemoWorkouts } from './demoWorkouts';

vi.mock('../services/supabase', () => ({ supabase: {} }));

describe('demo training log', () => {
    it.each(DEMO_WORKOUTS)('keeps $id consistent across the log, detail and history', row => {
        const detail = findDemoWorkout(row.external_id)!;
        expect(detail).toEqual(findDemoWorkout(row.id));
        expect(detail).toMatchObject({
            db_id: row.id, id: row.external_id, date: row.completed_at,
            workout_name: row.canonical_name, distance: row.distance_meters,
            time: row.duration_seconds * 10, watts: row.watts,
        });
        expect(Number.isFinite(Date.parse(detail.date))).toBe(true);
        expect(demoHistory(row.canonical_name)).toContainEqual(expect.objectContaining({
            id: row.external_id, time: row.duration_seconds, distance: row.distance_meters, date: row.completed_at,
        }));
        const intervals = detail.workout?.intervals ?? [];
        if (intervals.length) {
            expect(intervals.reduce((sum, interval) => sum + interval.time, 0)).toBe(detail.time);
            expect(intervals.reduce((sum, interval) => sum + interval.distance, 0)).toBe(detail.distance);
        }
    });

    it('uses seconds in history and tenths in the 10k comparison', () => {
        const comparison = demoComparison('demo_2')!;
        expect(comparison.target).toMatchObject({ distance: 10000, time: 24000 });
        expect(comparison.previous).toMatchObject({ id: 'c2_demo_7', time: 2400, avg_split: 120 });
        expect(comparison.history).toHaveLength(1);
        expect(searchDemoWorkouts('10k', 'demo_2')).toEqual([expect.objectContaining({ id: 'c2_demo_7', time_formatted: '40:00' })]);
        expect(demoComparison('not-an-id')).toBeNull();
    });
});
