import { supabase } from './supabase';

const summary = 'id, completed_at, training_zone, distance_meters, rest_distance_meters, duration_minutes, duration_seconds, watts, workout_type, zone_distribution, workout_name, avg_split_500m, source, canonical_name, manual_rwn, template_id';

export type HistoryPart = 'recent' | 'olderSummary' | 'olderDetail';

// The first six months need stroke and interval data. Older workouts only
// need summary fields for training block matching until a wider range or PR is requested.
export async function loadHistoryPart(userId: string, cutoff: string, part: HistoryPart, signal: AbortSignal) {
    const detailed = part !== 'olderSummary';
    const pageSize = detailed ? 200 : 1000;
    const page = (offset: number) => {
        const table = supabase.from('workout_logs');
        const query = (detailed ? table.select(`${summary}, raw_data` as const) : table.select(summary))
            .eq('user_id', userId);
        return (part === 'recent' ? query.gte('completed_at', cutoff) : query.lt('completed_at', cutoff))
            .order('completed_at', { ascending: true }).order('id', { ascending: true })
            .range(offset, offset + pageSize - 1).abortSignal(signal);
    };
    type Row = NonNullable<Awaited<ReturnType<typeof page>>['data']>[number];
    const rows: Row[] = [];
    for (;;) {
        signal.throwIfAborted();
        const { data, error } = await page(rows.length);
        if (error) throw error;
        rows.push(...data);
        if (data.length < pageSize) break;
    }
    return rows.map(row => {
        const raw = 'raw_data' in row ? row.raw_data : null;
        const intervals = (raw as { workout?: { intervals?: { time: number; distance: number }[] } } | null)?.workout?.intervals;
        if (!Array.isArray(intervals)) return row;
        return { ...row, intervals: intervals.filter(i => i.time > 0 && i.distance > 0).map(i => ({
            split_seconds: 500 * (i.time / 10) / i.distance,
            distance_meters: i.distance,
        })) };
    });
}
