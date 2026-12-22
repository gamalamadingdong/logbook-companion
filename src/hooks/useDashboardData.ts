import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase, getUserGoals, type UserGoal } from '../services/supabase';
import { useAuth } from './useAuth';
import { workoutService } from '../services/workoutService';
import { useConcept2SyncStatus } from './useConcept2SyncStatus';
import { DEMO_WORKOUTS } from '../data/demoData';
import { getTotalTrainingDistanceMeters } from '../utils/workoutDistance';

/** Per-section error tracking */
export interface DashboardErrors {
    meters: string | null;
    goals: string | null;
    history: string | null;
    workouts: string | null;
}

const NO_ERRORS: DashboardErrors = { meters: null, goals: null, history: null, workouts: null };

export const useDashboardData = (initialPage = 0) => {
    const { user, isGuest } = useAuth();
    const { workoutRevision } = useConcept2SyncStatus();
    const selectedPage = useRef(initialPage);
    const dashboardRequest = useRef(0);
    const workoutsRequest = useRef(0);

    // State
    const [statsHistory, setStatsHistory] = useState<any[]>([]);
    const [recentWorkouts, setRecentWorkouts] = useState<any[]>([]);
    const [userGoals, setUserGoals] = useState<UserGoal[]>([]);
    const [totalMeters, setTotalMeters] = useState(0);
    const [loading, setLoading] = useState(true);
    const [workoutsLoading, setWorkoutsLoading] = useState(false);
    const [errors, setErrors] = useState<DashboardErrors>(NO_ERRORS);

    const fetchRecentWorkoutsReal = useCallback(async (page: number) => {
        const request = ++workoutsRequest.current;
        setWorkoutsLoading(true);
        setErrors(prev => ({ ...prev, workouts: null }));
        try {
            const data = await workoutService.getRecentWorkouts(10, page);
            if (request === workoutsRequest.current) setRecentWorkouts(data);
        } catch (err) {
            if (request !== workoutsRequest.current) return;
            console.error('Failed to load recent workouts', err);
            setErrors(prev => ({ ...prev, workouts: 'Unable to load recent workouts.' }));
        } finally {
            if (request === workoutsRequest.current) setWorkoutsLoading(false);
        }
    }, []);

    const loadData = useCallback(async (background = false) => {
        const request = ++dashboardRequest.current;
        const isCurrent = () => request === dashboardRequest.current;
        if (!background) {
            setLoading(true);
            setErrors(NO_ERRORS);
        }

        if (isGuest) {
            // --- GUEST MODE ---
            await new Promise(r => setTimeout(r, 600)); // Network simulation
            if (!isCurrent()) return;

            // 1. History (All Demo Workouts)
            setStatsHistory(DEMO_WORKOUTS.map(w => ({
                id: w.id,
                completed_at: w.completed_at,
                distance_meters: w.distance_meters,
                duration_seconds: w.duration_seconds,
                duration_minutes: w.duration_minutes,
                watts: w.watts,
                avg_split_500m: w.duration_seconds ? ((w.duration_seconds / w.distance_meters) * 500) : 0
            })));

            // 2. Recent workouts on the selected page
            setRecentWorkouts(DEMO_WORKOUTS.slice(selectedPage.current * 5, selectedPage.current * 5 + 5).map(w => ({
                id: w.external_id,
                db_id: w.id,
                date: w.completed_at,
                distance: w.distance_meters,
                time: w.duration_seconds * 10, // deciseconds
                type: w.workout_type,
                name: w.canonical_name,
                watts: w.watts,
                stroke_rate: w.average_stroke_rate,
                raw_data: w.raw_data
            })));

            // 3. User Goals (Mock)
            setUserGoals([
                { id: 'g1', user_id: 'guest', type: 'weekly_distance', target_value: 50000, start_date: '', deadline: '', is_active: true },
                { id: 'g2', user_id: 'guest', type: 'target_2k_watts', target_value: 250, start_date: '', deadline: '', is_active: true }
            ]);

            // 4. Lifetime meters
            const total = DEMO_WORKOUTS.reduce((sum, w) => sum + w.distance_meters, 0);
            setTotalMeters(total);

            setLoading(false);
            return;
        }

        if (!user) {
            setLoading(false);
            return;
        }

        // --- REAL MODE ---
        // Each section fetches independently so one failure doesn't block others
        const sectionErrors: DashboardErrors = { ...NO_ERRORS };

        const workouts = fetchRecentWorkoutsReal(selectedPage.current);

        const loadMeters = async () => {
            try {
                const { data, error: metersErr } = await supabase
                    .from('workout_logs')
                    .select('distance_meters, rest_distance_meters')
                    .eq('user_id', user.id);

                if (metersErr) {
                    sectionErrors.meters = 'Unable to load lifetime meters.';
                } else if (data && isCurrent()) {
                    setTotalMeters(data.reduce((sum, log) => sum + getTotalTrainingDistanceMeters(log), 0));
                }
            } catch {
                sectionErrors.meters = 'Unable to load lifetime meters.';
            }
        };

        const loadGoals = async () => {
            try {
                const goals = await getUserGoals(user.id);
                if (goals && isCurrent()) setUserGoals(goals);
            } catch {
                sectionErrors.goals = 'Unable to load goals.';
            }
        };

        const loadHistory = async () => {
            try {
                const { data, error: histErr } = await supabase
                    .from('workout_logs')
                    .select('id, completed_at, distance_meters, rest_distance_meters, duration_seconds, duration_minutes, watts, avg_split_500m, source, workout_name, canonical_name, manual_rwn, workout_type, template_id')
                    .eq('user_id', user.id)
                    .gte('completed_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());

                if (histErr) {
                    sectionErrors.history = 'Unable to load weekly stats.';
                } else if (data && isCurrent()) {
                    setStatsHistory(data);
                }
            } catch {
                sectionErrors.history = 'Unable to load weekly stats.';
            }
        };

        await Promise.all([workouts, loadMeters(), loadGoals(), loadHistory()]);
        if (isCurrent()) {
            setErrors(prev => ({ ...sectionErrors, workouts: prev.workouts }));
            setLoading(false);
        }
    }, [user, isGuest, fetchRecentWorkoutsReal]);

    useEffect(() => {
        void loadData(workoutRevision > 0);
        return () => {
            dashboardRequest.current += 1;
            workoutsRequest.current += 1;
        };
    }, [loadData, workoutRevision]);

    // Pagination Helper
    const fetchRecentWorkouts = async (page: number) => {
        selectedPage.current = page;
        if (isGuest) {
            setWorkoutsLoading(true);
            await new Promise(r => setTimeout(r, 400));

            const start = page * 5;
            const end = start + 5;
            const slice = DEMO_WORKOUTS.slice(start, end).map(w => ({
                id: w.external_id,
                db_id: w.id,
                date: w.completed_at,
                distance: w.distance_meters,
                time: w.duration_seconds * 10,
                type: w.workout_type,
                name: w.canonical_name,
                watts: w.watts,
                stroke_rate: w.average_stroke_rate,
                raw_data: w.raw_data
            }));

            // Append or replace? Dashboard replaces.
            setRecentWorkouts(slice);
            setWorkoutsLoading(false);
        } else {
            await fetchRecentWorkoutsReal(page);
        }
    };

    /** Whether any section has an error */
    const hasErrors = Object.values(errors).some(Boolean);

    return {
        statsHistory,
        recentWorkouts,
        userGoals,
        totalMeters,
        loading,
        workoutsLoading,
        errors,
        hasErrors,
        retry: () => loadData(),
        fetchRecentWorkouts
    };
};
