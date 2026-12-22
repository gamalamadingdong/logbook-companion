import { connectConcept2 } from '../services/concept2Auth';
import { legacyConcept2Enabled } from '../services/concept2Environment';
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLogState } from '../hooks/useLogState';
import { useAuth } from '../hooks/useAuth';
import { RecentWorkouts } from '../components/RecentWorkouts';
import { GoalProgressWidget } from '../components/analytics/GoalProgressWidget';
import { TrainingSuggestionsWidget } from '../components/analytics/TrainingSuggestionsWidget';
import { Waves, Link as LinkIcon, AlertCircle, RefreshCw, CalendarCheck, Plus } from 'lucide-react';
import { WeekAtAGlanceWidget } from '../components/analytics/WeekAtAGlanceWidget';
import { TrainingStreakWidget } from '../components/analytics/TrainingStreakWidget';
import { WeeklyVolumeSparkline } from '../components/analytics/WeeklyVolumeSparkline';
import { splitToWatts } from '../utils/zones';
import { useDashboardData } from '../hooks/useDashboardData';
import { useConcept2SyncStatus } from '../hooks/useConcept2SyncStatus';
import { GUEST_PROFILE } from '../data/demoData';
import { SectionError } from '../components/SectionError';
import { OnboardingWizard } from '../components/OnboardingWizard';
import { useTrainingBlockMatchingContext } from '../hooks/useTrainingBlockMatchingContext';
import { buildRowing12WeekPlan, ROWING_12_WEEK_TEMPLATE } from '../data/rowingTrainingBlockTemplate';
import { summarizeWeekProgress } from '../utils/trainingBlockCalculations';
import { toTrainingBlockActualLogEvent } from '../utils/trainingBlockMatching';
import {
    formatTrainingBlockWeekRange,
    getNearestTrainingBlockDay,
    getTrainingBlockWeekDaysForDate,
} from '../utils/trainingBlockStatus';
import type { TrainingBlockActualLogEvent, TrainingBlockPlan } from '../types/trainingBlock.types';
import {
    getTrainingBlockEnrollments,
    getTrainingBlockPlanFromDatabase,
    type TrainingBlockEnrollmentRow,
} from '../services/trainingBlockService';

const DashboardSkeleton: React.FC = () => (
    <div className="min-h-screen bg-neutral-900 p-4 text-white sm:p-8" aria-busy="true" role="status">
        <span className="sr-only">Loading dashboard…</span>
        <div className="max-w-6xl mx-auto space-y-8 mt-6 animate-pulse">
            <div className="grid grid-cols-2 gap-3 sm:gap-6">
                <div className="bg-neutral-800/50 p-6 rounded-2xl border border-neutral-700/50 space-y-3">
                    <div className="h-3 w-20 max-w-full bg-neutral-700 rounded"></div>
                    <div className="h-8 w-48 max-w-full bg-neutral-700 rounded"></div>
                    <div className="h-3 w-32 max-w-full bg-neutral-800 rounded"></div>
                </div>
                <div className="bg-neutral-800/50 p-6 rounded-2xl border border-neutral-700/50 space-y-3">
                    <div className="h-3 w-24 max-w-full bg-neutral-700 rounded"></div>
                    <div className="h-10 w-40 max-w-full bg-neutral-700 rounded"></div>
                </div>
            </div>
            <div className="bg-neutral-800/50 p-6 rounded-2xl border border-neutral-700/50 h-56"></div>
            <div className="bg-neutral-900/40 border border-neutral-800 rounded-2xl p-6 space-y-4">
                <div className="h-5 w-40 max-w-full bg-neutral-800 rounded"></div>
                <div className="h-32 bg-neutral-800 rounded"></div>
            </div>
        </div>
    </div>
);

export const Dashboard: React.FC = () => {
    const { user, profile: userProfile, logout, isGuest } = useAuth();
    const [page, setPage] = useLogState('page', 0);
    const { connected } = useConcept2SyncStatus();
    const {
        statsHistory,
        recentWorkouts,
        userGoals,
        totalMeters,
        loading,
        workoutsLoading,
        errors,
        hasErrors,
        retry,
        fetchRecentWorkouts
    } = useDashboardData(page);

    // Onboarding wizard state
    const needsOnboarding = !isGuest && userProfile?.preferences?.onboarding_complete !== true;
    const [onboardingDismissed, setOnboardingDismissed] = useState(false);
    const showOnboarding = needsOnboarding && !onboardingDismissed && !loading;

    // Derived state for C2 connection splash
    // Only show if NOT connected AND NO local data (meters = 0) AND not loading AND NOT Guest
    const showConnectSplash = !loading && connected === false && totalMeters === 0 && recentWorkouts.length === 0 && !isGuest && !showOnboarding;

    // Pagination Wrapper
    const LIMIT = 10; // Must match hook internal limit if exposed, or just rely on hook

    const handlePageChange = (newPage: number) => {
        setPage(newPage);
        fetchRecentWorkouts(newPage);
    };

    const handleConnect = () => {
        void connectConcept2();
    };

    // Derive Baseline Watts for Zones
    // 1. PR (Best 2k)
    // 2. Goal (Target 2k)
    // 3. Default (200W ~ 2:00/500m)
    const derivedBaselineWatts = useMemo(() => {
        // Priority 1: Actual 2k PR
        if (userProfile?.personal_records?.['2k']) {
            const timeSeconds = userProfile.personal_records['2k'];
            const pace = timeSeconds / 4; // 2000m / 500m = 4 segments
            return Math.round(splitToWatts(pace));
        }

        // Priority 2: Active Goal
        const wattGoal = userGoals.find(g => g.type === 'target_2k_watts' && g.is_active);
        if (wattGoal) {
            return wattGoal.target_value;
        }

        return 200;
    }, [userProfile, userGoals]);

    const [activeTrainingBlockEnrollment, setActiveTrainingBlockEnrollment] = useState<TrainingBlockEnrollmentRow | null>(null);
    const [trainingBlockPlan, setTrainingBlockPlan] = useState<TrainingBlockPlan | null>(null);
    const [trainingBlockLoading, setTrainingBlockLoading] = useState(true);
    const trainingBlockNow = useMemo(() => new Date(), []);

    useEffect(() => {
        let cancelled = false;

        const loadActiveTrainingBlock = async () => {
            setTrainingBlockLoading(true);

            if (!user?.id || isGuest) {
                setActiveTrainingBlockEnrollment(null);
                setTrainingBlockPlan(null);
                setTrainingBlockLoading(false);
                return;
            }

            try {
                const enrollments = await getTrainingBlockEnrollments(user.id);
                const activeEnrollment = enrollments.find((entry) => entry.is_active) ?? null;

                if (!activeEnrollment) {
                    if (!cancelled) {
                        setActiveTrainingBlockEnrollment(null);
                        setTrainingBlockPlan(null);
                    }
                    return;
                }

                const persistedPlan = await getTrainingBlockPlanFromDatabase(
                    activeEnrollment.template_key,
                    activeEnrollment.start_date,
                ).catch((error) => {
                    console.error('Failed to load active training block plan for dashboard; falling back to static template', error);
                    return null;
                });
                const resolvedPlan = persistedPlan ?? buildRowing12WeekPlan(activeEnrollment.start_date);

                if (!cancelled) {
                    setActiveTrainingBlockEnrollment(activeEnrollment);
                    setTrainingBlockPlan(resolvedPlan);
                }
            } catch (error) {
                console.error('Failed to load active training block for dashboard', error);
                if (!cancelled) {
                    setActiveTrainingBlockEnrollment(null);
                    setTrainingBlockPlan(null);
                }
            } finally {
                if (!cancelled) {
                    setTrainingBlockLoading(false);
                }
            }
        };

        void loadActiveTrainingBlock();

        return () => {
            cancelled = true;
        };
    }, [user?.id, isGuest]);

    const effectiveTrainingBlockPlan = trainingBlockPlan ?? ROWING_12_WEEK_TEMPLATE;
    const isTrainingBlockActive = Boolean(activeTrainingBlockEnrollment);
    const { matchingContext: trainingBlockMatchingContext } = useTrainingBlockMatchingContext(effectiveTrainingBlockPlan);
    const trainingBlockDay = useMemo(() => trainingBlockPlan ? getNearestTrainingBlockDay(trainingBlockPlan, trainingBlockNow) : null, [trainingBlockPlan, trainingBlockNow]);
    const trainingBlockWeekDays = useMemo(() => trainingBlockPlan ? getTrainingBlockWeekDaysForDate(trainingBlockPlan, trainingBlockNow) : [], [trainingBlockPlan, trainingBlockNow]);

    const trainingBlockWeekSummary = useMemo(() => {
        if (!trainingBlockDay || !trainingBlockPlan) return null;
        const events: TrainingBlockActualLogEvent[] = statsHistory.map((workout) => toTrainingBlockActualLogEvent({
            workout_id: String(workout.id),
            date: workout.completed_at,
            source: workout.source,
            distance_meters: workout.distance_meters ?? null,
            duration_seconds: workout.duration_seconds,
            duration_minutes: workout.duration_minutes ?? null,
            workout_name: workout.workout_name ?? workout.canonical_name ?? null,
            canonical_name: workout.canonical_name ?? null,
            manual_rwn: workout.manual_rwn ?? null,
            template_id: workout.template_id ?? null,
            workout_type: workout.workout_type ?? null,
        }));
        return summarizeWeekProgress(trainingBlockPlan, events, 'slot', trainingBlockMatchingContext)
            .find((week) => week.week_number === trainingBlockDay.week_number) ?? null;
    }, [statsHistory, trainingBlockDay, trainingBlockMatchingContext, trainingBlockPlan]);

    const trainingBlockDailyRecommendation = useMemo(() => {
        if (!activeTrainingBlockEnrollment || !trainingBlockPlan) return null;
        const today = getNearestTrainingBlockDay(trainingBlockPlan, trainingBlockNow);
        if (!today) return null;
        if (today.date < activeTrainingBlockEnrollment.start_date || today.date > activeTrainingBlockEnrollment.end_date) return null;
        const sessions = today.sessions.filter((session) => session.source !== 'rest');
        if (sessions.length === 0) return null;
        return {
            day: today,
            sessions,
            templateName: activeTrainingBlockEnrollment.template_key,
        };
    }, [activeTrainingBlockEnrollment, trainingBlockPlan, trainingBlockNow]);

    const trainingBlockCoverage = trainingBlockWeekSummary
        ? Math.min(100, Math.round(trainingBlockWeekSummary.target_coverage_ratio * 100))
        : 0;

    if (loading) {
        return <DashboardSkeleton />;
    }

    const recommendations = user && userProfile?.preferences?.show_recommended_workouts !== false && (
          <TrainingSuggestionsWidget
              recentWorkouts={recentWorkouts}
              userGoals={userGoals}
              userProfile={userProfile}
              trainingBlockRecommendation={trainingBlockDailyRecommendation}
              suppressGenericRecommendation={trainingBlockLoading}
          />
    );

    if (showConnectSplash && !isTrainingBlockActive) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-950 p-4 text-white sm:p-8">
                <div className="max-w-md text-center space-y-8">
                    <div className="flex justify-center">
                        <div className="p-4 bg-emerald-500/10 rounded-2xl text-emerald-500">
                            <Waves size={48} />
                        </div>
                    </div>

                    <h1 className="text-3xl font-bold">Welcome, {user?.email?.split('@')[0]}!</h1>
                    <p className="text-neutral-400">
                        Start by logging a workout or connecting your Concept2 Logbook.
                    </p>

                    <button
                        onClick={handleConnect}
                        className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-4 px-8 rounded-xl transition-all shadow-lg shadow-emerald-900/20 flex items-center justify-center gap-2"
                    >
                        <LinkIcon size={20} />
                        Connect Concept2 Logbook
                    </button>

                    <Link to="/completed-workout/new" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface-card px-4 text-sm font-medium text-content-primary hover:bg-surface-elevated">
                        <Plus size={18} aria-hidden="true" /> Log a workout
                    </Link>

                    <Link to="/library" className="inline-flex min-h-11 items-center justify-center underline">Browse workouts</Link>
                        <Link to="/goals" className="inline-flex min-h-11 items-center underline">Set training goals</Link>
                        <button onClick={() => logout()} className="text-neutral-500 hover:text-white text-sm">
                        Sign Out
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-neutral-900 p-4 text-white sm:p-8">
            <div className="max-w-6xl mx-auto">
                <section className="space-y-4 sm:space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h1 className="text-2xl font-semibold text-content-primary">{isGuest ? 'Demo training log' : 'Your training log'}</h1>
                        {!isGuest && <Link to="/completed-workout/new" className="action-primary inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold">
                            <Plus size={18} aria-hidden="true" /> Log a workout
                        </Link>}
                    </div>
                    {trainingBlockDailyRecommendation && recommendations}
                    {!trainingBlockLoading && !isTrainingBlockActive && (
                        <nav aria-label="Start training" className="flex flex-wrap gap-x-4 text-sm font-medium text-content-primary">
                            <Link className="inline-flex min-h-11 items-center underline underline-offset-4" to="/library">Browse workouts</Link>
                            <Link className="inline-flex min-h-11 items-center underline underline-offset-4" to="/pm5">Connect PM5</Link>
                            <Link className="inline-flex min-h-11 items-center underline underline-offset-4" to="/training-block">Training block</Link>
                            {!isGuest && <Link className="inline-flex min-h-11 items-center underline underline-offset-4" to="/goals">Training goals</Link>}
                        </nav>
                    )}
                    {isTrainingBlockActive && (
                        <div className="bg-neutral-800/50 border border-neutral-700/50 rounded-2xl p-5">
                            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 text-neutral-400 text-sm mb-2">
                                        <CalendarCheck size={18} className={isTrainingBlockActive ? 'text-emerald-400' : 'text-neutral-500'} />
                                        <span>Training block</span>
                                        <span className={`text-xs px-2 py-0.5 rounded-full border ${isTrainingBlockActive ? 'border-emerald-500/30 text-emerald-300 bg-emerald-950/20' : 'border-neutral-700 text-neutral-400 bg-neutral-900/60'}`}>
                                            {isTrainingBlockActive ? 'Active' : 'Preview'}
                                        </span>
                                    </div>
                                    {trainingBlockLoading ? (
                                        <p className="text-sm text-neutral-400">Loading active training block...</p>
                                    ) : trainingBlockDay ? (
                                        <div>
                                            <p className="text-xl font-semibold text-white">
                                                Week {trainingBlockDay.week_number} · {formatTrainingBlockWeekRange(trainingBlockWeekDays)}
                                            </p>
                                            <p className="text-sm text-neutral-400 mt-1">
                                                {trainingBlockWeekSummary
                                                    ? `${trainingBlockCoverage}% coverage · ${trainingBlockWeekSummary.key_session_credits.earned}/${trainingBlockWeekSummary.key_session_credits.possible} key sessions`
                                                    : 'No current week summary yet'}
                                            </p>
                                        </div>
                                    ) : (
                                        <p className="text-sm text-neutral-400">No active training block.</p>
                                    )}
                                </div>
                                <Link
                                    to="/training-block"
                                    className="inline-flex items-center justify-center px-4 py-2 rounded-lg border border-neutral-700 text-sm text-neutral-200 hover:border-neutral-500 hover:text-white transition-colors"
                                >
                                    Open block
                                </Link>
                            </div>
                        </div>
                    )}
                    {/* Disconnected Alert (Partial State) */}
                    {!legacyConcept2Enabled && !isGuest && (
                        <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 p-4 mb-4">
                            <p>Staging: development imports are separate from the saved production history shown below.</p>
                            <Link to="/sync" className="inline-block py-3 text-emerald-300 underline">Check development connection and imports</Link>
                        </div>
                    )}
                    {legacyConcept2Enabled && connected === false && !showConnectSplash && !isGuest && (
                        <div className="flex flex-col gap-4 rounded-2xl border border-red-900/30 bg-red-900/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-3 text-red-200">
                                <AlertCircle size={24} className="text-red-500 shrink-0" />
                                <div>
                                    <h3 className="font-semibold">Concept2 Connection Lost</h3>
                                    <p className="text-sm text-red-200/70">Reconnect to sync new workouts.</p>
                                </div>
                            </div>
                            <button
                                onClick={handleConnect}
                                className="min-h-11 w-full whitespace-nowrap rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-red-500 sm:w-auto"
                            >
                                Reconnect
                            </button>
                        </div>
                    )}

                    {hasErrors && (
                        <div className="flex flex-col gap-3 rounded-2xl border border-red-900/30 bg-red-900/10 p-4 text-red-200 sm:flex-row sm:items-center">
                            <AlertCircle size={20} className="text-red-500 shrink-0" />
                            <span className="text-sm flex-1">Some sections couldn't load. Check below for details.</span>
                            <button
                                onClick={retry}
                                className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-red-900/20 px-3 py-2 text-xs font-medium text-red-400 transition-colors hover:bg-red-900/30 hover:text-red-300 sm:w-auto"
                            >
                                <RefreshCw size={12} />
                                Retry All
                            </button>
                        </div>
                    )}

                    {/* Top Stats Row */}
                    <div className="grid grid-cols-2 gap-3 sm:gap-6">
                        <div className="flex min-w-0 flex-col justify-center rounded-2xl border border-neutral-700/50 bg-neutral-800/50 p-4 sm:p-6">
                            <div className="text-neutral-400 text-sm mb-1">Hello,</div>
                            <div className="truncate text-xl font-bold text-white sm:text-3xl">{userProfile?.display_name || user?.email?.split('@')[0]}</div>
                            <div className="text-sm text-neutral-500 mt-1">
                                {isGuest ? `Concept2: ${GUEST_PROFILE.display_name}`
                                    : connected === true ? 'Concept2 connected'
                                    : connected === false ? 'Concept2 disconnected' : null}
                            </div>
                        </div>

                        <div className="flex min-w-0 flex-col justify-center rounded-2xl border border-neutral-700/50 bg-neutral-800/50 p-4 sm:p-6">
                            <div className="text-neutral-400 text-sm mb-1">Lifetime Meters</div>
                            {errors.meters ? (
                                <SectionError message={errors.meters} onRetry={retry} compact />
                            ) : (
                                <div className="text-2xl font-bold text-emerald-400 sm:text-4xl">
                                    {totalMeters.toLocaleString()} <span className="text-sm font-normal text-neutral-500 sm:text-lg">m</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Streak & Volume Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <TrainingStreakWidget workouts={statsHistory} />
                        <WeeklyVolumeSparkline workouts={statsHistory} />
                    </div>



                    {/* Week at a Glance */}
                    <div className="mb-8">
                        {errors.history ? (
                            <div className="bg-neutral-800/50 p-6 rounded-2xl border border-neutral-700/50">
                                <div className="text-neutral-400 text-sm mb-3">Week at a Glance</div>
                                <SectionError message={errors.history} onRetry={retry} />
                            </div>
                        ) : (
                            <WeekAtAGlanceWidget workouts={statsHistory} baselineWatts={derivedBaselineWatts} />
                        )}
                    </div>

                    {user && (
                        <>
                            {errors.goals ? (
                                <div className="bg-neutral-800/50 p-6 rounded-2xl border border-neutral-700/50">
                                    <div className="text-neutral-400 text-sm mb-3">Goal Progress</div>
                                    <SectionError message={errors.goals} onRetry={retry} />
                                </div>
                            ) : (
                                <GoalProgressWidget
                                    userId={user.id}
                                    workouts={statsHistory}
                                    initialGoals={userGoals}
                                    initialPRs={isGuest ? [
                                        { label: '2k', pace: 105, date: '', distance: 2000, workoutId: 'mock1', time: 420, shortLabel: '2k', source: 'distance', watts: 302 },
                                        { label: '5k', pace: 114, date: '', distance: 5000, workoutId: 'mock2', time: 1140, shortLabel: '5k', source: 'distance', watts: 237 }
                                    ] : undefined}
                                />
                            )}
                            {!trainingBlockDailyRecommendation && recommendations}
                        </>
                    )}


                    {/* Recent Workouts List (Paginated) */}
                    {errors.workouts ? (
                        <div className="bg-neutral-900/40 border border-neutral-800 rounded-2xl p-6">
                            <div className="text-neutral-400 text-sm mb-3">Recent Workouts</div>
                            <SectionError message={errors.workouts} onRetry={() => fetchRecentWorkouts(page)} />
                        </div>
                    ) : (
                        <RecentWorkouts
                            userId={user?.id}
                            workouts={recentWorkouts}
                            currentPage={page}
                            isLoading={workoutsLoading}
                            hasMore={recentWorkouts.length === LIMIT}
                            onPageChange={handlePageChange}
                        />
                    )}
                </section>
            </div>

            {showOnboarding && (
                <OnboardingWizard
                    open={true}
                    onComplete={() => setOnboardingDismissed(true)}
                />
            )}
        </div>
    );
};
