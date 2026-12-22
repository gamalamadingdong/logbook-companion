import { LoadRecovery, loadFailure } from '../components/LoadRecovery';
import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, X, SplitSquareHorizontal, Calendar, Zap, Gauge, Trophy, Search, Heart, Activity, GitCompare } from 'lucide-react';
import { EmptyState } from '../components/ui';
import { workoutService } from '../services/workoutService';
import { useAuth } from '../hooks/useAuth';
import { demoComparison, findDemoWorkout, searchDemoWorkouts } from '../data/demoWorkouts';
import { formatPace, formatTime } from '../utils/prDetection';
import { parseLocalDate } from '../utils/dateUtils';
import { DualWorkoutChart } from '../components/analytics/DualWorkoutChart';
import type { C2Stroke } from '../api/concept2.types';

// Type Definitions
interface WorkoutData {
    id?: string | number;
    db_id?: string;
    workout_name?: string;
    distance_meters?: number;
    distance?: number;
    duration_seconds?: number;
    time?: number;
    watts?: number;
    formatted_pace?: string;
    date?: string;
    completed_at?: string;
    workout?: {
        intervals?: any[];
    };
}

interface SimilarWorkouts {
    target: WorkoutData;
    pr?: WorkoutData | null;
    previous?: WorkoutData | null;
    history?: WorkoutData[];
}

interface SearchResult {
    id?: string | number;
    db_id?: string;
    name: string;
    date: string;
    distance: number;
    time_formatted: string;
}

interface IntervalComparisonRow {
    index: number;
    label: string;
    workoutA: {
        value: string;
        time: string;
        split: string;
        watts: string;
        rate: string;
        hr: string;
    } | null;
    workoutB: {
        value: string;
        time: string;
        split: string;
        watts: string;
        rate: string;
        hr: string;
    } | null;
    splitDelta: string;
}

export const METRIC_HEADINGS = {
    watts: 'Power Overlay',
    pace: 'Pace Overlay',
    rate: 'Stroke Rate',
    hr: 'Heart Rate',
} as const;

const formatSecondsDelta = (deltaSeconds: number | null) => {
    if (deltaSeconds === null || Number.isNaN(deltaSeconds)) return '-';
    if (Math.abs(deltaSeconds) < 0.05) return 'Even';
    const prefix = deltaSeconds > 0 ? '+' : '-';
    return `${prefix}${Math.abs(deltaSeconds).toFixed(1)}s`;
};

const formatIntervalValue = (interval: any) => {
    if (!interval) return '-';
    if (interval.type === 'distance') return `${interval.distance}m`;
    if (interval.type === 'time') return formatTime((interval.time || 0) / 10);
    if (interval.distance) return `${interval.distance}m`;
    return formatTime((interval.time || 0) / 10);
};

const formatIntervalTime = (interval: any) => {
    if (!interval?.time) return '-';
    return formatTime(interval.time / 10);
};

const getIntervalSplitSeconds = (interval: any) => {
    if (!interval?.time || !interval?.distance) return null;
    return ((interval.time / 10) / interval.distance) * 500;
};

const formatIntervalMetric = (value?: number | null, suffix = '') => {
    if (value === undefined || value === null || Number.isNaN(value)) return '-';
    return suffix ? `${Math.round(value)}${suffix}` : `${Math.round(value)}`;
};

const buildIntervalSummary = (interval: any) => {
    if (!interval) return null;

    const splitSeconds = getIntervalSplitSeconds(interval);

    return {
        value: formatIntervalValue(interval),
        time: formatIntervalTime(interval),
        split: splitSeconds !== null ? formatPace(splitSeconds) : '-',
        watts: formatIntervalMetric(interval.watts, 'w'),
        rate: formatIntervalMetric(interval.stroke_rate, ' spm'),
        hr: interval.heart_rate?.average ? `${Math.round(interval.heart_rate.average)} bpm` : '-',
        splitSeconds,
    };
};

interface StatBoxProps {
    label: string;
    value: string | number;
    unit: string;
    icon: React.ComponentType<{ size: number }>;
    color: string;
}

interface WorkoutSummaryCardProps {
    workout: WorkoutData | null;
    title: string;
    onClear?: () => void;
}

// Helper Components
const colorTextClasses: Record<string, string> = {
    blue: 'text-blue-500',
    emerald: 'text-emerald-500',
    indigo: 'text-indigo-500',
    amber: 'text-amber-500',
    red: 'text-red-500',
};

const StatBox = ({ label, value, unit, icon: Icon, color }: StatBoxProps) => (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col items-center justify-center gap-2">
        <div className={`${colorTextClasses[color] || 'text-neutral-500'} opacity-80`}>
            <Icon size={16} />
        </div>
        <div className="text-2xl font-bold font-mono text-white">{value}<span className="text-xs text-neutral-500 font-sans ml-1">{unit}</span></div>
        <div className="text-xs text-neutral-500 uppercase tracking-wider">{label}</div>
    </div>
);

export const WorkoutSummaryCard = ({ workout, title, onClear }: WorkoutSummaryCardProps) => {
    // Basic stats extraction
    const stats = useMemo(() => {
        if (!workout) return null;

        const dist = workout.distance_meters || workout.distance || 0;
        const time = workout.duration_seconds || (typeof workout.time === 'number' ? workout.time / 10 : 0);
        const paceSeconds = dist > 0 ? (time / dist) * 500 : 0;
        const pace = workout.formatted_pace || (paceSeconds > 0 ? formatPace(paceSeconds) : '—');
        const watts = workout.watts || (time > 0 && dist > 0 ? Math.round(2.8 / Math.pow((time / dist) * 500 / 500, 3)) : 0);
        const date = workout.date || workout.completed_at ? parseLocalDate(workout.date || workout.completed_at || '').toLocaleDateString() : 'Unknown';

        return { dist, time, pace, watts, date };
    }, [workout]);

    if (!workout || !stats) return null;

    return (
        <div className="group relative rounded-2xl border border-neutral-800 bg-neutral-900/50 p-4 sm:p-6">
            <div className="flex justify-between items-start mb-6">
                <div>
                    <div className="text-xs font-bold text-neutral-500 uppercase tracking-widest mb-1">{title}</div>
                    <div className="text-2xl font-bold text-white">{workout.workout_name || `${(stats.dist / 1000).toFixed(1)}k Row`}</div>
                    <div className="flex flex-wrap items-center gap-2 text-neutral-400 text-sm mt-1">
                        <Calendar size={12} />
                        {stats.date}
                        {stats.dist > 0 && <span>· {stats.dist} m</span>}
                        {stats.time > 0 && <span>· {formatTime(stats.time)}</span>}
                    </div>
                </div>
                {onClear && (
                    <button
                        onClick={onClear}
                        className="flex min-h-11 min-w-11 items-center justify-center p-2 text-neutral-600 transition-colors hover:text-red-500"
                        title="Remove comparison workout"
                        aria-label="Remove comparison workout"
                    >
                        <X size={16} />
                    </button>
                )}
            </div>

            <div className="grid grid-cols-2 gap-4">
                <StatBox label="Avg Split" value={stats.pace} unit="/500m" icon={Gauge} color="blue" />
                <StatBox label="Avg Watts" value={stats.watts || '-'} unit="w" icon={Zap} color="emerald" />
            </div>
        </div>
    );
};

export const WorkoutComparison: React.FC = () => {
    const { aId, bId } = useParams();
    const { isGuest } = useAuth();
    const [failure, setFailure] = useState<ReturnType<typeof loadFailure>>();
    const [retry, setRetry] = useState(0);
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);

    // Workout A Data
    const [workoutA, setWorkoutA] = useState<WorkoutData | null>(null);
    const [statsA, setStatsA] = useState<C2Stroke[]>([]);

    // Workout B Data
    const [workoutB, setWorkoutB] = useState<WorkoutData | null>(null);
    const [statsB, setStatsB] = useState<C2Stroke[]>([]);

    // Smart Picker Data
    const [similar, setSimilar] = useState<SimilarWorkouts | null>(null);

    // Search State
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [searchFailure, setSearchFailure] = useState<ReturnType<typeof loadFailure>>();
    const [searchRetry, setSearchRetry] = useState(0);

    // Chart State
    const [chartMetric, setChartMetric] = useState<'watts' | 'pace' | 'rate' | 'hr'>('watts');

    const intervalComparison = useMemo<IntervalComparisonRow[]>(() => {
        const intervalsA = workoutA?.workout?.intervals ?? [];
        const intervalsB = workoutB?.workout?.intervals ?? [];
        const count = Math.max(intervalsA.length, intervalsB.length);

        return Array.from({ length: count }, (_, index) => {
            const intervalA = intervalsA[index];
            const intervalB = intervalsB[index];
            const summaryA = buildIntervalSummary(intervalA);
            const summaryB = buildIntervalSummary(intervalB);
            const splitDelta = summaryA?.splitSeconds !== undefined && summaryA?.splitSeconds !== null && summaryB?.splitSeconds !== undefined && summaryB?.splitSeconds !== null
                ? formatSecondsDelta(summaryB.splitSeconds - summaryA.splitSeconds)
                : '-';

            return {
                index: index + 1,
                label: intervalA ? formatIntervalValue(intervalA) : intervalB ? formatIntervalValue(intervalB) : `Interval ${index + 1}`,
                workoutA: summaryA ? {
                    value: summaryA.value,
                    time: summaryA.time,
                    split: summaryA.split,
                    watts: summaryA.watts,
                    rate: summaryA.rate,
                    hr: summaryA.hr,
                } : null,
                workoutB: summaryB ? {
                    value: summaryB.value,
                    time: summaryB.time,
                    split: summaryB.split,
                    watts: summaryB.watts,
                    rate: summaryB.rate,
                    hr: summaryB.hr,
                } : null,
                splitDelta,
            };
        });
    }, [workoutA, workoutB]);

    useEffect(() => {
        let cancelled = false;
        setSearchFailure(undefined);
        setSearchResults([]);
        setIsSearching(searchTerm.length > 2);
        if (searchTerm.length <= 2) return;
        const timer = setTimeout(async () => {
            try {
                const results = isGuest ? searchDemoWorkouts(searchTerm, aId) : await workoutService.searchWorkouts(searchTerm);
                if (!cancelled) setSearchResults(results);
            } catch (err) {
                if (!cancelled) setSearchFailure(loadFailure(err));
            } finally {
                if (!cancelled) setIsSearching(false);
            }
        }, 300);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [searchTerm, isGuest, aId, searchRetry]);

    useEffect(() => {
        if (!aId) return;
        let cancelled = false;
        const load = async () => {
            setLoading(true);
            setFailure(undefined);
            setWorkoutA(null);
            setWorkoutB(null);
            setStatsA([]);
            setStatsB([]);
            setSimilar(null);
            try {
                const [data, strokesA] = isGuest
                    ? [demoComparison(aId), []] as const
                    : await Promise.all([workoutService.getSimilarWorkouts(aId), workoutService.getStrokes(aId)]);
                if (cancelled || !data) return;
                setWorkoutA(data.target);
                setStatsA([...strokesA]);
                setSimilar(data);
                if (bId) {
                    const [b, strokesB] = isGuest
                        ? [findDemoWorkout(bId), []] as const
                        : await Promise.all([workoutService.getWorkoutDetail(bId), workoutService.getStrokes(bId)]);
                    if (cancelled) return;
                    setWorkoutB(b);
                    setStatsB([...strokesB]);
                }
            } catch (err) {
                if (!cancelled) setFailure(loadFailure(err));
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void load();
        return () => { cancelled = true; };
    }, [aId, bId, isGuest, retry]);

    const handleSelectB = (id: string | number | undefined) => {
        if (!id) return;
        navigate(`/compare/${aId}/${id}`);
    };

    if (loading) return <div className="p-8 text-neutral-500">Loading comparison...</div>;

    if (!workoutA || (bId && !workoutB)) return (
        <LoadRecovery item={workoutA ? 'Comparison workout' : 'Workout'} comparisonId={workoutA ? aId : undefined}
            failure={failure} retry={() => setRetry(count => count + 1)} />
    );

    return (
        <div className="max-w-7xl mx-auto p-4 md:p-8 space-y-8">
            {/* Header */}
            <header className="flex items-center gap-4">
                <button
                    onClick={() => navigate(-1)}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 text-neutral-400 transition-colors hover:bg-neutral-800"
                    aria-label="Go back"
                >
                    <ArrowLeft size={20} />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                        <SplitSquareHorizontal className="text-blue-500" />
                        Workout Comparison
                    </h1>
                    <p className="text-neutral-500 text-sm">Head-to-Head Analysis</p>
                </div>
            </header>

            {/* Split View */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Left: Workout A (Fixed) */}
                <div className="space-y-6">
                    <WorkoutSummaryCard workout={workoutA} title="Base Workout" />
                </div>

                {/* Right: Workout B (Selector or Content) */}
                <div className="space-y-6">
                    {workoutB ? (
                        <>
                            <WorkoutSummaryCard workout={workoutB} title="Comparison" onClear={() => navigate(`/compare/${aId}`)} />
                        </>
                    ) : (
                        <div className="rounded-2xl border border-dashed border-neutral-800 bg-neutral-900/30 p-4 sm:p-8 h-full flex flex-col items-center justify-start gap-6">
                            <EmptyState
                                icon={<GitCompare className="w-8 h-8" />}
                                title="Choose another workout"
                                description="Search by name or choose a previous attempt."
                            />

                            {/* Search Bar */}
                            <div className="w-full relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" size={18} />
                                <input
                                    type="text"
                                    aria-label="Search workouts for comparison"
                                    placeholder="Search workouts…"
                                    className="w-full bg-neutral-900 border border-neutral-800 rounded-xl py-3 pl-10 pr-4 text-white placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                                {isSearching && (
                                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                        <div className="animate-spin h-4 w-4 border-2 border-neutral-600 border-t-transparent rounded-full"></div>
                                    </div>
                                )}
                            </div>

                            {/* Search Results */}
                            {searchTerm.length > 2 && (
                                <div className="w-full flex-1 overflow-y-auto min-h-[200px] -mt-2">
                                        {searchFailure ? (
                                            <LoadRecovery item="Workout search" failure={searchFailure} retry={() => setSearchRetry(count => count + 1)} />
                                        ) : searchResults.length === 0 && !isSearching ? (
                                            <div className="py-8 text-center text-content-secondary">No workouts found. Try a different name.</div>
                                    ) : (
                                        <div className="space-y-2">
                                            {searchResults.map((res) => (
                                                <button
                                                    key={res.id || res.db_id}
                                                    onClick={() => handleSelectB(res.id || res.db_id)}
                                                    className="w-full flex flex-wrap items-center justify-between gap-2 p-3 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg transition-colors text-left"
                                                >
                                                    <div className="flex flex-col">
                                                        <span className="text-white font-medium text-sm">{res.name}</span>
                                                        <span className="text-xs text-neutral-500">{parseLocalDate(res.date).toLocaleDateString()}</span>
                                                    </div>
                                                    <div className="flex items-center gap-4">
                                                        <span className="text-xs font-mono text-neutral-400">{res.distance}m</span>
                                                        <span className="text-xs font-mono text-neutral-400">{res.time_formatted}</span>
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Smart Suggestions (Hide if searching) */}
                            {searchTerm.length <= 2 && (
                                <>
                                    <div className="w-full space-y-4">
                                        {similar?.pr && (
                                            <button
                                                onClick={() => handleSelectB(similar.pr?.id || similar.pr?.db_id)}
                                                className="w-full flex items-center justify-between p-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all group"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="p-2 bg-amber-500/10 text-amber-500 rounded-lg group-hover:scale-110 transition-transform">
                                                        <Trophy size={18} />
                                                    </div>
                                                    <div className="text-left">
                                                        <div className="text-sm font-bold text-white">Personal Best</div>
                                                        <div className="text-xs text-neutral-500">
                                                            {similar.pr.date ? parseLocalDate(similar.pr.date).toLocaleDateString() : 'Unknown'} • {similar.pr.watts}w
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-emerald-400 text-sm font-mono font-bold">
                                                    Select
                                                </div>
                                            </button>
                                        )}

                                        {similar?.previous && (
                                            <button
                                                onClick={() => handleSelectB(similar.previous?.id || similar.previous?.db_id)}
                                                className="w-full flex items-center justify-between p-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all group"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="p-2 bg-blue-500/10 text-blue-500 rounded-lg group-hover:scale-110 transition-transform">
                                                        <Calendar size={18} />
                                                    </div>
                                                    <div className="text-left">
                                                        <div className="text-sm font-bold text-white">Previous Attempt</div>
                                                        <div className="text-xs text-neutral-500">
                                                            {similar.previous.date ? parseLocalDate(similar.previous.date).toLocaleDateString() : 'Unknown'} • {similar.previous.watts}w
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-emerald-400 text-sm font-mono font-bold">
                                                    Select
                                                </div>
                                            </button>
                                        )}
                                    </div>

                                    <div className="w-full border-t border-neutral-800 pt-4">
                                        <p className="text-xs text-neutral-600 text-center uppercase tracking-widest mb-2">History Match</p>
                                        <div className="space-y-2 max-h-[300px] overflow-y-auto pr-2">
                                            {similar?.history?.slice(0, 10).map((h: WorkoutData) => (
                                                <button
                                                    key={h.id || h.db_id}
                                                    onClick={() => handleSelectB(h.id || h.db_id)}
                                                    className="w-full flex items-center justify-between p-3 hover:bg-neutral-800 rounded-lg transition-colors text-left"
                                                >
                                                    <span className="text-sm text-neutral-300">
                                                        {h.date || h.completed_at ? parseLocalDate(h.date || h.completed_at || '').toLocaleDateString() : 'Unknown'}
                                                    </span>
                                                    <span className="text-sm font-mono text-neutral-500">{h.watts}w</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>




            {/* Comparison Charts Area - Only if B is selected */}
            {
                workoutB && (
                    <>
                        {statsA.length === 0 && statsB.length === 0 ? (
                            <p className="text-sm text-content-secondary">No stroke samples available for these workouts.</p>
                        ) : (
                    <div className="flex h-[360px] flex-col rounded-2xl border border-neutral-800 bg-neutral-900/50 p-4 sm:h-[500px] sm:p-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                            <h3 className="text-lg font-bold text-white flex items-center gap-2">
                                {chartMetric === 'hr' ? <Heart size={18} className="text-red-500" /> :
                                    chartMetric === 'rate' ? <Activity size={18} className="text-blue-400" /> :
                                        <Zap size={18} className="text-yellow-400" />}
                                {METRIC_HEADINGS[chartMetric]}
                            </h3>

                            {/* Metric Toggle */}
                            <div className="bg-neutral-900 rounded-lg p-1 border border-neutral-800 flex">
                                {(['watts', 'pace', 'hr', 'rate'] as const).map(m => (
                                    <button
                                        key={m}
                                        onClick={() => setChartMetric(m)}
                                        className={`min-h-11 px-3 py-1.5 text-xs font-bold uppercase rounded-md transition-all ${chartMetric === m
                                            ? 'bg-neutral-800 text-white shadow-sm'
                                            : 'text-neutral-500 hover:text-neutral-300'
                                            }`}
                                    >
                                        {m}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex-1 w-full min-h-0">
                            <DualWorkoutChart
                                workoutA={workoutA}
                                strokesA={statsA}
                                workoutB={workoutB}
                                strokesB={statsB}
                                metric={chartMetric}
                            />
                        </div>
                    </div>
                        )}

                    <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50 p-4 sm:p-6">
                        <div className="flex items-center justify-between gap-4 mb-4">
                            <div>
                                <h3 className="text-lg font-bold text-white">Interval Compare</h3>
                                <p className="text-sm text-neutral-500">Rep-by-rep comparison of the recorded interval data for both workouts.</p>
                            </div>
                            <div className="text-xs text-neutral-500 uppercase tracking-widest">{intervalComparison.length} rows</div>
                        </div>

                        {intervalComparison.length > 0 ? (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[980px] text-left">
                                    <thead>
                                        <tr className="border-b border-neutral-800 text-xs uppercase tracking-wider text-neutral-500">
                                            <th className="pb-3 pr-4">Rep</th>
                                            <th className="pb-3 pr-4">Target</th>
                                            <th className="pb-3 pr-4">A Time</th>
                                            <th className="pb-3 pr-4">A Split</th>
                                            <th className="pb-3 pr-4">A Watts</th>
                                            <th className="pb-3 pr-4">A Rate</th>
                                            <th className="pb-3 pr-4">A HR</th>
                                            <th className="pb-3 pr-4">B Time</th>
                                            <th className="pb-3 pr-4">B Split</th>
                                            <th className="pb-3 pr-4">B Watts</th>
                                            <th className="pb-3 pr-4">B Rate</th>
                                            <th className="pb-3 pr-4">B HR</th>
                                            <th className="pb-3 text-right">Split Delta</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-neutral-800/60">
                                        {intervalComparison.map((row) => (
                                            <tr key={row.index} className="text-sm">
                                                <td className="py-3 pr-4 text-white font-medium">{row.index}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.label}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.workoutA?.time ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-emerald-400">{row.workoutA?.split ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.workoutA?.watts ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.workoutA?.rate ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.workoutA?.hr ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.workoutB?.time ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-sky-400">{row.workoutB?.split ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.workoutB?.watts ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.workoutB?.rate ?? '-'}</td>
                                                <td className="py-3 pr-4 font-mono text-neutral-300">{row.workoutB?.hr ?? '-'}</td>
                                                <td className="py-3 text-right font-mono text-white">{row.splitDelta}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-950/50 p-6 text-sm text-neutral-500">
                                These workouts do not expose interval arrays in the stored Concept2 payload, so there is no rep-by-rep table to compare yet.
                            </div>
                        )}
                    </div>
                    </>
                )
            }
        </div >
    );
    // End of component
};
export default WorkoutComparison;
