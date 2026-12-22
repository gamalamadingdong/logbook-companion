import { buildWorkoutDetailFromRow, formatWorkoutDurationSeconds } from '../services/workoutService';
import { DEMO_WORKOUTS } from './demoData';

// Repeated efforts share the original raw payload. Use the log row for each
// attempt's identity, date and totals, in Concept2 tenths only at the boundary.
function demoDetail(row: typeof DEMO_WORKOUTS[number]) {
    return buildWorkoutDetailFromRow({
        ...row,
        raw_data: {
            ...row.raw_data,
            id: row.external_id,
            date: row.completed_at,
            distance: row.distance_meters,
            time: row.duration_seconds * 10,
            time_formatted: formatWorkoutDurationSeconds(row.duration_seconds),
            watts: row.watts,
        },
    });
}

export function findDemoWorkout(id: string) {
    const row = DEMO_WORKOUTS.find(w => w.id === id || w.external_id === id);
    return row ? demoDetail(row) : null;
}

export function demoHistory(name: string) {
    return DEMO_WORKOUTS.map(demoDetail)
        .filter(detail => detail.workout_name === name)
        .map(detail => ({
            id: String(detail.id), db_id: detail.db_id, date: detail.date,
            time: detail.time / 10, distance: detail.distance,
            avg_split: detail.time * 50 / detail.distance, watts: detail.watts!,
        }));
}

export function demoComparison(id: string) {
    const target = findDemoWorkout(id);
    if (!target) return null;
    const history = demoHistory(target.workout_name ?? '').filter(row => row.id !== String(target.id));
    const best = [...history].sort((a, b) => b.watts - a.watts)[0];
    return {
        target,
        history,
        previous: history.find(row => row.date < target.date),
        pr: best && best.watts > (target.watts ?? 0) ? best : null,
    };
}

export function searchDemoWorkouts(query: string, exclude?: string) {
    return DEMO_WORKOUTS.filter(w => w.external_id !== exclude && w.id !== exclude &&
        [w.workout_name, w.canonical_name].some(name => name.toLowerCase().includes(query.trim().toLowerCase())))
        .map(demoDetail).map(detail => ({
            id: detail.id, date: detail.date, name: detail.workout_name ?? 'Workout',
            distance: detail.distance, time_formatted: formatWorkoutDurationSeconds(detail.time / 10),
        }));
}
