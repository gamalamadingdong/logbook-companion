import { Link, useSearchParams } from 'react-router-dom';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { supabase, type UserProfile } from '../services/supabase';
import { PR_DISTANCES, BENCHMARK_PATTERNS } from '../utils/prCalculator';
import { calculateCanonicalName } from '../utils/workoutNaming';
import { getContinuousConcept2Name, normalizeCanonicalName } from '../utils/workoutCanonical';
import { resolveWorkoutDurationSeconds } from '../utils/trainingBlockMatching';
import { fetchUserPRs } from '../utils/prDetection';
import { Loader2, Database } from 'lucide-react';
import { baselineSeconds } from '../utils/baselineTime';
import { BaselineInput } from '../components/analytics/BaselineInput';
import { Button } from '../components/ui/Button';
import { DeleteAccountSection } from '../components/DeleteAccountSection';
import { PowerBackfill } from '../components/debug/PowerBackfill';
import { useTheme, type ThemePreference } from '../hooks/useTheme';
import { isMeasurementUnits, type MeasurementUnits } from '../utils/unitConversion';

const sections = {
    profile: 'Athlete profile',
    general: 'Preferences',
    benchmarks: 'Training preferences',
    connections: 'Connections',
    account: 'Account & data',
};
type Section = keyof typeof sections;

export const Preferences: React.FC = () => {
    const { profile, loading, isGuest } = useAuth();
    if (isGuest) return <div className="p-6">Sign in to manage settings. <Link className="underline" to="/">Back to demo</Link></div>;
    if (!profile) return <div className="p-6">{loading ? 'Loading profile…' : 'Profile unavailable.'} <Link className="underline" to="/">Back to log</Link></div>;
    return <SettingsForm key={profile.user_id} profile={profile} />;
};

function SettingsForm({ profile }: { profile: UserProfile }) {
    const { refreshProfile, isCoach } = useAuth();
    const { themePreference, setThemePreference } = useTheme();
    const [params, setParams] = useSearchParams();
    const activeTab = (Object.keys(sections) as Section[]).find(key => key === params.get('section')) ?? 'profile';
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
    const [formData, setFormData] = useState(() => ({
        display_name: profile.display_name ?? '',
        max_heart_rate: profile.max_heart_rate?.toString() ?? '',
        resting_heart_rate: profile.resting_heart_rate?.toString() ?? '',
        weight_lbs: profile.weight_lbs?.toString() ?? '',
        benchmark_preferences: profile.benchmark_preferences ?? {},
        preferences: profile.preferences ?? {},
    }));
    const { display_name, max_heart_rate, resting_heart_rate, weight_lbs, benchmark_preferences } = formData;
    const dirty = {
        profile: display_name !== (profile.display_name ?? '') ||
            max_heart_rate !== (profile.max_heart_rate?.toString() ?? '') ||
            resting_heart_rate !== (profile.resting_heart_rate?.toString() ?? '') ||
            weight_lbs !== (profile.weight_lbs?.toString() ?? ''),
        benchmarks: JSON.stringify(benchmark_preferences) !== JSON.stringify(profile.benchmark_preferences ?? {}),
    };

    // Dynamic Benchmarks
    const [extraBenchmarks, setExtraBenchmarks] = useState<{ key: string, label: string, type: 'Distance' | 'Interval' }[]>([]);
    const [loadingBenchmarks, setLoadingBenchmarks] = useState(false);

    const isThemePreference = (value: unknown): value is ThemePreference => (
        value === 'dark' || value === 'light' || value === 'system'
    );

    const currentUnits: MeasurementUnits = isMeasurementUnits(formData.preferences?.units)
        ? formData.preferences.units
        : 'imperial';

    useEffect(() => {
        if (!dirty.profile && !dirty.benchmarks) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = true;
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty.profile, dirty.benchmarks]);

    // Fetch unique user benchmarks when tab is activated
    useEffect(() => {
        if (activeTab !== 'benchmarks') return;
        let cancelled = false;
        setLoadingBenchmarks(true);
        fetchUserPRs(profile.user_id).then(prs => {
            if (cancelled) return;
            const standard = new Set([...PR_DISTANCES.map(d => d.label), ...BENCHMARK_PATTERNS]);
            const extra = new Map<string, typeof extraBenchmarks[number]>();
            for (const pr of prs) {
                if (!standard.has(pr.label)) {
                    extra.set(pr.label, { key: pr.label, label: pr.label, type: pr.isInterval ? 'Interval' : 'Distance' });
                }
            }
            setExtraBenchmarks([...extra.values()]);
        }).catch(() => {
            if (!cancelled) setMessage({ type: 'error', text: 'Could not load additional benchmarks. Reopen Training preferences to retry.' });
        }).finally(() => {
            if (!cancelled) setLoadingBenchmarks(false);
        });
        return () => { cancelled = true; };
    }, [activeTab, profile.user_id]);

    const handleSave = async () => {
        const training = activeTab === 'benchmarks';
        if (training && Object.values(benchmark_preferences).some(pref => pref.is_tracked !== false &&
            pref.working_baseline && !(baselineSeconds(pref.working_baseline) > 0))) {
            setMessage({ type: 'error', text: 'Enter a positive time like 7:00 or 1:45.0 for each baseline, or leave it empty.' });
            return;
        }
        if (!training && max_heart_rate && resting_heart_rate && Number(resting_heart_rate) >= Number(max_heart_rate)) {
            setMessage({ type: 'error', text: 'Resting heart rate must be below maximum heart rate.' });
            return;
        }
        setSaving(true);
        setMessage(null);

        try {
            const { error } = await supabase
                .from('user_profiles')
                .update(training ? { benchmark_preferences } : {
                    display_name,
                    max_heart_rate: max_heart_rate ? Number(max_heart_rate) : null,
                    resting_heart_rate: resting_heart_rate ? Number(resting_heart_rate) : null,
                    weight_lbs: weight_lbs ? Number(weight_lbs) : null,
                })
                .eq('user_id', profile.user_id);

            if (error) throw error;

            await refreshProfile();
            setMessage({ type: 'success', text: 'Changes saved.' });
        } catch (err: unknown) {
            console.error('[Preferences] Save failed:', err);
            const errorMessage = err instanceof Error ? err.message : 'Failed to save.';
            setMessage({ type: 'error', text: errorMessage });
        } finally {
            setSaving(false);
        }
    };

    const toggleBenchmark = (key: string) => {
        const currentPrefs = formData.benchmark_preferences || {};
        const currentSetting = currentPrefs[key] || { is_tracked: true }; // Default to tracked if undefined

        setFormData(prev => ({
            ...prev,
            benchmark_preferences: {
                ...prev.benchmark_preferences,
                [key]: {
                    ...currentSetting,
                    is_tracked: !currentSetting.is_tracked
                }
            }
        }));
    };

    const updateBaseline = (key: string, value: string) => {
        const currentPrefs = formData.benchmark_preferences || {};
        const currentSetting = currentPrefs[key] || { is_tracked: true };

        setFormData(prev => ({
            ...prev,
            benchmark_preferences: {
                ...prev.benchmark_preferences,
                [key]: {
                    ...currentSetting,
                    working_baseline: value
                }
            }
        }));
    };

    const savePreference = async (change: Record<string, unknown>) => {
        const preferences = { ...formData.preferences, ...change };
        setSaving(true);
        setMessage(null);
        try {
            const { error } = await supabase.from('user_profiles').update({ preferences }).eq('user_id', profile.user_id);
            if (error) throw error;
            setFormData(prev => ({ ...prev, preferences }));
            if (isThemePreference(change.theme)) setThemePreference(change.theme);
            await refreshProfile();
            setMessage({ type: 'success', text: 'Saved' });
        } catch {
            setMessage({ type: 'error', text: 'Could not save this preference. Try again.' });
        } finally {
            setSaving(false);
        }
    };

    const allBenchmarks = [
        ...PR_DISTANCES.map(d => ({ key: d.label, label: d.label, type: 'Distance' })),
        ...BENCHMARK_PATTERNS.map(p => ({ key: p, label: p, type: 'Interval' })),
        // Combine with dynamically found ones:
        ...extraBenchmarks
    ];

    const feedback = message && (
        <p role={message.type === 'error' ? 'alert' : 'status'} className="mt-3 text-sm text-content-primary">{message.text}</p>
    );

    return (
        <div className="mx-auto max-w-4xl space-y-4 p-4 sm:space-y-6 sm:p-6">
            <header className="sr-only md:not-sr-only">
                <h1 className="text-3xl font-bold text-content-primary">Settings</h1>
            </header>
            <nav aria-label="Settings" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {(Object.keys(sections) as Section[]).map(section => (
                    <button key={section} type="button" aria-pressed={activeTab === section} disabled={saving}
                        onClick={() => { setParams({ section }, { replace: true }); setMessage(null); }}
                        className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-medium ${activeTab === section
                            ? 'border-emerald-500 bg-emerald-500/10 text-content-primary' : 'border-border text-content-secondary'}`}>
                        <span>{sections[section]}</span>
                        {(section === 'profile' || section === 'benchmarks') && dirty[section] &&
                            <span className="block text-xs">Unsaved</span>}
                    </button>
                ))}
            </nav>
            {/* Content */}
            <form className="rounded-xl border border-border bg-surface-card p-4 sm:p-6"
                onChange={() => setMessage(null)}
                onSubmit={event => { event.preventDefault(); if (activeTab === 'profile' || activeTab === 'benchmarks') void handleSave(); }}>
                <fieldset disabled={saving} className="min-w-0">
                <legend className="mb-3 text-lg font-semibold text-content-primary">{sections[activeTab]}</legend>
                {activeTab === 'general' && (
                    <div className="space-y-6 max-w-lg">
                        <p className="text-sm text-content-secondary">Suggestions, theme and units save automatically.</p>
                        <div>
                            <h3 className="text-lg font-medium text-neutral-200 mb-4">Dashboard Features</h3>
                            <div className="flex flex-col gap-3 rounded-lg border border-neutral-800 bg-neutral-950 p-4 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <h4 className="font-medium text-neutral-200">Recommended Workouts</h4>
                                    <p className="text-sm text-neutral-500 mt-1">
                                        Show daily workout suggestions on the Dashboard.
                                    </p>
                                </div>
                                <label className="relative inline-flex min-h-11 min-w-11 items-center cursor-pointer">
                                    <input
                                        type="checkbox"
                                        className="sr-only peer"
                                        aria-label="Toggle recommended workouts"
                                        checked={formData.preferences?.show_recommended_workouts !== false}
                                        onChange={() => savePreference({ show_recommended_workouts: formData.preferences.show_recommended_workouts === false })}
                                    />
                                    <div className="w-11 h-6 bg-neutral-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                                </label>
                            </div>
                        </div>
                        <div>
                            <h3 className="text-lg font-medium text-neutral-200 mb-4">Appearance</h3>
                            <div className="flex flex-col gap-3 rounded-lg border border-neutral-800 bg-neutral-950 p-4 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <h4 className="font-medium text-neutral-200">Theme</h4>
                                    <p className="text-sm text-neutral-500 mt-1">
                                        Choose between light, dark, or system mode.
                                    </p>
                                </div>
                                <label className="text-sm text-neutral-400">
                                    <span className="sr-only">Theme preference</span>
                                    <select
                                        className="min-h-11 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-neutral-100 focus:border-emerald-500 focus:outline-none sm:w-auto"
                                        value={themePreference}
                                        onChange={(event) => {
                                            const value = event.target.value;
                                            if (isThemePreference(value)) {
                                                savePreference({ theme: value });
                                            }
                                        }}
                                    >
                                        <option value="dark">Dark</option>
                                        <option value="light">Light</option>
                                        <option value="system">System</option>
                                    </select>
                                </label>
                            </div>
                        </div>
                        <div>
                            <h3 className="text-lg font-medium text-neutral-200 mb-4">Units</h3>
                            <div className="flex flex-col gap-3 rounded-lg border border-neutral-800 bg-neutral-950 p-4 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <h4 className="font-medium text-neutral-200">Measurement Units</h4>
                                    <p className="text-sm text-neutral-500 mt-1">
                                        Choose how height and weight are displayed across the app.
                                    </p>
                                </div>
                                <label className="text-sm text-neutral-400">
                                    <span className="sr-only">Measurement units</span>
                                    <select
                                        className="min-h-11 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-neutral-100 focus:border-emerald-500 focus:outline-none sm:w-auto"
                                        value={currentUnits}
                                        onChange={(event) => {
                                            const value = event.target.value;
                                            if (isMeasurementUnits(value)) {
                                                savePreference({ units: value });
                                            }
                                        }}
                                    >
                                        <option value="imperial">Imperial (lb, ft/in)</option>
                                        <option value="metric">Metric (kg, cm)</option>
                                    </select>
                                </label>
                            </div>
                        </div>
                    </div>
                )}


                {activeTab === 'profile' && (
                    <div className="space-y-6 max-w-lg">
                        <div>
                            <label className="block text-sm font-medium text-neutral-400 mb-1">Display Name</label>
                            <input
                                type="text"
                                aria-label="Display Name"
                                className="min-h-11 w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                                value={formData.display_name || ''}
                                onChange={e => setFormData({ ...formData, display_name: e.target.value })}
                            />
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label className="block text-sm font-medium text-neutral-400 mb-1">Max Heart Rate (bpm)</label>
                                <input
                                    type="number" min="1"
                                    aria-label="Max Heart Rate"
                                    className="min-h-11 w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                                    value={formData.max_heart_rate || ''}
                                    onChange={e => setFormData({ ...formData, max_heart_rate: e.target.value })}
                                />
                                <p className="text-xs text-neutral-500 mt-1">Used for Zone calculations.</p>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-neutral-400 mb-1">Resting HR (bpm)</label>
                                <input
                                    type="number" min="1"
                                    aria-label="Resting Heart Rate"
                                    className="min-h-11 w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                                    value={formData.resting_heart_rate || ''}
                                    onChange={e => setFormData({ ...formData, resting_heart_rate: e.target.value })}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label className="block text-sm font-medium text-neutral-400 mb-1">Weight (lbs)</label>
                                <input
                                    type="number" min="1"
                                    aria-label="Weight in pounds"
                                    className="min-h-11 w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                                    value={formData.weight_lbs || ''}
                                    onChange={e => setFormData({ ...formData, weight_lbs: e.target.value })}
                                />
                            </div>

                        </div>
                    </div>
                )}
                {activeTab === 'connections' && (
                    <div>
                            <h3 className="font-medium text-neutral-200 mb-3">Concept2 Sync</h3>
                            <Link to="/sync" className="inline-flex min-h-11 items-center text-sm text-content-primary underline">Manage Concept2 connection</Link>
                        </div>
                )}

                {activeTab === 'benchmarks' && (
                    <div className="space-y-2">
                        <p className="text-sm text-content-secondary">
                            Choose which benchmarks appear in Analytics. Enter working times in minutes and seconds.
                            Your 2k time helps set training zones. Changing a baseline leaves personal records intact.
                        </p>
                        <Link className="inline-flex min-h-11 items-center text-sm underline" to="/analytics?tab=records">View records &amp; benchmarks</Link>

                        {loadingBenchmarks && (
                            <div className="text-sm text-neutral-500 italic mb-4">Scanning workout history for benchmarks...</div>
                        )}

                        <div className="overflow-x-auto rounded-lg border border-neutral-800">
                            <table className="w-full table-fixed text-sm text-left bg-neutral-950/50">
                                <thead className="bg-neutral-900 text-neutral-400 text-xs uppercase font-medium">
                                    <tr>
                                        <th className="w-14 py-2 text-center sm:w-20">Track</th>
                                        <th className="px-1 py-2 sm:px-4">Benchmark</th>
                                        <th className="px-1 py-2 sm:px-4">Working Baseline</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-neutral-800">
                                    {allBenchmarks.map((b) => {
                                        const pref = formData.benchmark_preferences?.[b.key] || { is_tracked: true }; // Default true

                                        const isTracked = pref.is_tracked !== false;

                                        return (
                                            <tr key={b.key} className="hover:bg-neutral-900/50 transition-colors">
                                                <td className="text-center">
                                                    <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                                                    <input
                                                        type="checkbox"
                                                        aria-label={`Track ${b.label} benchmark`}
                                                        checked={isTracked}
                                                        onChange={() => toggleBenchmark(b.key)}
                                                        className="w-5 h-5 rounded border-gray-600 bg-neutral-800 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-neutral-900"
                                                    />
                                                    </label>
                                                </td>
                                                <td className="px-1 py-2 sm:px-4">
                                                    <span className={`break-words font-medium ${isTracked ? 'text-neutral-200' : 'text-neutral-500'}`}>{b.label}</span>
                                                    <span className="block w-fit text-xs text-content-secondary border border-neutral-800 px-1 rounded">{b.type}</span>
                                                </td>
                                                <td className="px-1 py-2 sm:px-4">
                                                    {b.key === '2k' ? (
                                                        <BaselineInput value={pref.working_baseline ?? ''} disabled={!isTracked}
                                                            onChange={value => updateBaseline(b.key, value)} />
                                                    ) : (
                                                        <input type="text" aria-label={`${b.label} working baseline`} placeholder="7:00"
                                                            disabled={!isTracked} value={pref.working_baseline ?? ''}
                                                            onChange={event => updateBaseline(b.key, event.target.value)}
                                                            className="min-h-11 w-full rounded-lg border border-border bg-surface-card px-2 disabled:opacity-40" />
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                </fieldset>
                {(activeTab === 'profile' || activeTab === 'benchmarks') && (
                    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
                        <Button type="submit" className="min-h-11" disabled={saving || !dirty[activeTab]}>
                            {saving ? 'Saving…' : activeTab === 'profile' ? 'Save profile' : 'Save training preferences'}
                        </Button>
                        {dirty[activeTab] && <span className="text-sm text-content-secondary">Unsaved changes</span>}
                    </div>
                )}
                {activeTab !== 'account' && feedback}
            </form>
            {activeTab === 'account' && (
                <div className="space-y-6">
                    <details className="rounded-xl border border-border bg-surface-card p-4">
                        <summary className="min-h-11 cursor-pointer py-2 font-medium">Workout maintenance</summary>
                    <div className="bg-neutral-900/30 rounded-lg p-6 border border-neutral-800 flex flex-col md:flex-row items-center justify-between gap-4">
                        <div>
                            <h3 className="text-neutral-300 font-medium">Optimize Workout Names</h3>
                            <p className="text-neutral-500 text-sm mt-1">
                                Scans all workouts and generates standardized names (e.g. "5x1500m") for better history grouping.
                            </p>
                        </div>
                        <button
                            onClick={async () => {
                                if (!window.confirm("This will scan all workouts and update their names. Continue?")) return;
                                setSaving(true);
                                setMessage(null);
                                try {
                                    const { data: { user } } = await supabase.auth.getUser();
                                    if (!user) throw new Error("Not logged in");

                                    // 1. Fetch ALL logs
                                    const { data: allLogs, error } = await supabase
                                        .from('workout_logs')
                                        .select('id, raw_data, workout_name, canonical_name, manual_rwn, source, notes, workout_type, distance_meters, duration_seconds, duration_minutes, calories_burned, watts')
                                        .eq('user_id', user.id);

                                    if (error) throw error;

                                    let updated = 0;
                                    const updates = [];

                                    for (const log of allLogs || []) {
                                        if (log.manual_rwn?.trim()) continue;
                                        let newName = log.canonical_name;

                                        // Ensure raw_data is object
                                        let raw = log.raw_data;
                                        if (typeof raw === 'string') {
                                            try { raw = JSON.parse(raw); } catch { /* Ignore parse errors */ }
                                        }

                                        if (log.source === 'concept2') {
                                            newName = getContinuousConcept2Name({
                                                workout_type: raw?.workout_type || log.workout_name,
                                                distance: log.distance_meters,
                                                time: (resolveWorkoutDurationSeconds(log) ?? 0) * 10,
                                            }) || newName;
                                        }

                                        // 1. Try to calculate from intervals
                                        if (!newName && raw?.workout?.intervals) {
                                            newName = calculateCanonicalName(raw.workout.intervals);
                                        }

                                        // 2. Fallbacks if calc returned "Unknown" or no intervals found
                                        // Use workout_name because workout_type is usually 'rower'
                                        if (!newName || newName === 'Unknown') {
                                            const type = log.workout_name || '';

                                            if (['FixedDistanceSplits', 'FixedDistanceNoSplits', 'FixedDistanceInterval'].includes(type) || type === 'DistanceInterval') {
                                                newName = `${Math.round(log.distance_meters)}m`;
                                            } else if (['FixedTimeSplits', 'FixedTimeNoSplits', 'FixedTimeInterval'].includes(type) || type === 'TimeInterval') {
                                                const mins = Math.round(log.duration_minutes);
                                                newName = `${mins}:00`;
                                            } else if (['FixedCalorie', 'FixedCalorieSplits', 'FixedCalorieNoSplits', 'FixedCalorieInterval'].includes(type) || type === 'CalorieInterval') {
                                                newName = `${log.calories_burned} cal`;
                                            } else if (['FixedWattMinute', 'FixedWattMinuteInterval', 'FixedWattSplits', 'FixedWattNoSplits'].includes(type) || type === 'WattInterval' || type === 'WattsInterval') {
                                                newName = `${Math.round(log.watts || 0)}W`;
                                            } else if (type === 'JustRow' || type.includes('Just Row')) {
                                                newName = `${Math.floor(log.distance_meters)}m JustRow`;
                                            }
                                        }

                                        if (newName && newName !== log.canonical_name) {
                                            updates.push({
                                                id: log.id,
                                                user_id: user.id, // Required for RLS usually
                                                previous_name: log.canonical_name,
                                                canonical_name: newName,
                                                canonical_signature: normalizeCanonicalName(newName),
                                                notes: log.notes === `RWN: ${log.canonical_name}` ? `RWN: ${newName}` : log.notes,
                                                // Minimal update payload - but supabase upsert might need other required fields if not partial?
                                                // Actually 'update' is better for partial, but we want batch.
                                                // upsert requires primary key.
                                            });
                                            updated++;
                                        }
                                    }

                                    if (updates.length > 0) {
                                        // Process in chunks of 50 to be safe
                                        const chunkSize = 50;
                                        for (let i = 0; i < updates.length; i += chunkSize) {
                                            const chunk = updates.slice(i, i + chunkSize);
                                            // We have to use upsert for batch, but we need to be careful not to wipe other fields if they are required.
                                            // Ideally we use `update`. But `update` doesn't batch efficiently like upsert.
                                            // Let's loop update for safety or use upsert with all required fields?
                                            // Actually, let's just do parallel updates. It's client side, it's fine.

                                            const results = await Promise.all(chunk.map(u => {
                                                const query = supabase.from('workout_logs').update({
                                                    canonical_name: u.canonical_name,
                                                    canonical_signature: u.canonical_signature,
                                                    notes: u.notes,
                                                }).eq('id', u.id).eq('user_id', user.id);
                                                return u.previous_name === null
                                                    ? query.is('canonical_name', null)
                                                    : query.eq('canonical_name', u.previous_name);
                                            }));
                                            const failed = results.find(result => result.error);
                                            if (failed?.error) throw failed.error;
                                        }
                                    }

                                    setMessage({ type: 'success', text: `Optimization complete. Updated ${updated} workouts.` });
                                } catch (err: unknown) {
                                    console.error(err);
                                    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
                                    setMessage({ type: 'error', text: 'Optimization failed: ' + errorMessage });
                                } finally {
                                    setSaving(false);
                                }
                            }}
                            disabled={saving}
                            className="bg-neutral-800 hover:bg-neutral-700 text-white px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 text-sm whitespace-nowrap flex items-center gap-2"
                        >
                            {saving ? <Loader2 className="animate-spin" size={16} /> : <Database size={16} />}
                            {saving ? 'Processing...' : 'Run Optimization'}
                        </button>
                    </div>
                <div className="mt-8 pt-8 border-t border-neutral-800">
                    <div className="bg-neutral-900/30 rounded-lg p-6 border border-neutral-800">
                        <PowerBackfill />
                    </div>
                </div>
                    </details>
            <div className="mt-8 pt-8 border-t border-neutral-800">
                <div className="flex items-start gap-4 mb-6">
                    <div className="p-3 bg-rose-900/20 rounded-xl text-rose-500">
                        <Database size={24} />
                    </div>
                    <div>
                        <h2 className="text-lg font-semibold text-rose-400">Danger Zone</h2>
                        <p className="text-neutral-500 text-sm">Irreversible actions for your account data.</p>
                    </div>
                </div>

                <div className="bg-rose-950/10 rounded-lg border border-rose-900/20 divide-y divide-rose-900/20">
                    <div className="p-6 flex flex-col md:flex-row items-center justify-between gap-4">
                        <div>
                            <h3 className="text-neutral-300 font-medium">Delete All Workouts</h3>
                            <p className="text-neutral-500 text-sm mt-1">
                                Permanently removes all workout logs, including manual entries and synced workouts.
                            </p>
                        </div>
                        <button
                            onClick={async () => {
                                if (!window.confirm("Are you sure you want to DELETE ALL WORKOUTS? This cannot be undone.")) return;
                                if (window.prompt("Type DELETE to permanently delete every workout log.") !== 'DELETE') return;

                                setSaving(true);
                                setMessage(null);
                                try {
                                    if (!profile?.user_id) throw new Error("Not logged in");
                                    const { error } = await supabase
                                        .from('workout_logs')
                                        .delete()
                                        .eq('user_id', profile.user_id);

                                    if (error) throw error;
                                    setMessage({ type: 'success', text: 'All workouts deleted.' });
                                } catch (err: unknown) {
                                    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
                                    setMessage({ type: 'error', text: 'Deletion failed: ' + errorMessage });
                                } finally {
                                    setSaving(false);
                                }
                            }}
                            disabled={saving}
                            className="bg-rose-950 hover:bg-rose-900 text-rose-500 hover:text-rose-400 border border-rose-900/50 px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 text-sm whitespace-nowrap"
                        >
                            Delete Workouts
                        </button>
                    </div>

                </div>
            </div>

                    <DeleteAccountSection isCoach={isCoach} />
                    {feedback}
                </div>
            )}
        </div>
    );

};
