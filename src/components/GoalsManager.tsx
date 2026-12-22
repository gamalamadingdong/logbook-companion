import React, { useState, useEffect } from 'react';
import { supabase, getUserGoals, saveUserGoal, type UserGoal } from '../services/supabase';
import { calculateWatts, calculatePaceFromWatts, formatPace } from '../utils/prCalculator';
import { Target, Calendar, Trophy, Trash2, Plus, Save } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Link } from 'react-router-dom';
import { baselineSeconds } from '../utils/baselineTime';
import { toast } from 'sonner';

export function TrainingGoals() {
    const { user, isGuest } = useAuth();
    return (
        <section className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
            <Link to="/" className="inline-flex min-h-11 items-center underline">Back to training log</Link>
            <h1 className="text-2xl font-bold text-content-primary">Training goals</h1>
            {user && !isGuest ? <GoalsManager key={user.id} userId={user.id} /> : <p>Sign in to set training goals.</p>}
        </section>
    );
}

interface GoalsManagerProps {
    userId: string;
}

export const GoalsManager: React.FC<GoalsManagerProps> = ({ userId }) => {
    const [goals, setGoals] = useState<UserGoal[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isAdding, setIsAdding] = useState(false);

    // Form State
    const [newType, setNewType] = useState<UserGoal['type']>('weekly_distance');
    const [newMetricKey, setNewMetricKey] = useState<string>('2000m'); // e.g., '2000m', '30:00'
    const [newValue, setNewValue] = useState<string>(''); // Raw input
    const [splitInput, setSplitInput] = useState<string>(''); // MM:SS
    const [deadline, setDeadline] = useState<string>(''); // YYYY-MM-DD

    const goalTypeSelectId = 'goal-type';
    const benchmarkSelectId = 'benchmark-metric';
    const splitInputId = 'benchmark-split';
    const deadlineInputId = 'benchmark-deadline';
    const targetValueInputId = 'target-value';

    // Load goals on mount
    useEffect(() => {
        loadGoals();
    }, [userId]);

    const loadGoals = async () => {
        setLoading(true);
        try {
            const data = await getUserGoals(userId);
            setGoals(data || []);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (goalId: string) => {
        if (!confirm('Remove this goal?')) return;
        const { error } = await supabase
            .from('user_goals')
            .update({ is_active: false })
            .eq('id', goalId);

        if (error) toast.error('Could not remove this goal. Try again.');
        else loadGoals();
    };

    const handleSave = async () => {
        const benchmark = newType === 'benchmark_goal';
        const amount = benchmark ? baselineSeconds(splitInput) : Number(newValue);
        if (!Number.isFinite(amount) || amount <= 0 || (newType === 'weekly_sessions' && !Number.isInteger(amount))) {
            toast.error(benchmark ? 'Enter a 500m split like 1:45.0.' : 'Enter a positive target. Use whole numbers for sessions.');
            return;
        }
        const finalKey = benchmark ? newMetricKey : undefined;
        const finalValue = benchmark ? calculateWatts(amount) : newType === 'weekly_time' ? amount * 60 : amount;
        setSaving(true);
        try {
            await saveUserGoal({
                user_id: userId,
                type: newType,
                metric_key: finalKey || undefined,
                target_value: finalValue,
                deadline: deadline || undefined,
                is_active: true
            });
            setIsAdding(false);
            setNewValue('');
            setSplitInput('');
            setDeadline('');
            loadGoals();
        } catch (e) {
            console.error(e);
            toast.error('Failed to save goal.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="text-lg font-bold text-content-primary flex items-center gap-2">
                        <Trophy size={18} className="text-yellow-500" />
                        Active Goals
                    </h3>
                    <p className="text-neutral-400 text-sm">Track your weekly volume and performance targets.</p>
                </div>
                {!isAdding && (
                    <button
                        type="button"
                        onClick={() => setIsAdding(true)}
                        className="flex min-h-11 items-center gap-2 px-3 py-1.5 bg-emerald-500/10 text-emerald-400 rounded-lg hover:bg-emerald-500/20 transition-colors text-sm font-medium"
                    >
                        <Plus size={16} />
                        Add Goal
                    </button>
                )}
            </div>

            {isAdding && (
                <div className="bg-neutral-800/50 p-4 rounded-xl border border-neutral-700 animate-in fade-in slide-in-from-top-2 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor={goalTypeSelectId} className="block text-xs font-medium text-neutral-400 mb-1">Goal Type</label>
                            <select
                                id={goalTypeSelectId}
                                value={newType}
                                onChange={(e) => setNewType(e.target.value as UserGoal['type'])}
                                className="min-h-11 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-content-primary text-sm focus:ring-2 focus:ring-emerald-500/50 outline-none"
                            >
                                <option value="weekly_distance">Weekly Distance</option>
                                <option value="weekly_time">Weekly Time</option>
                                <option value="weekly_sessions">Weekly Sessions</option>
                                <option value="benchmark_goal">Benchmark Target</option>
                            </select>
                        </div>

                        {newType === 'benchmark_goal' ? (
                            <>
                                <div>
                                    <label htmlFor={benchmarkSelectId} className="block text-xs font-medium text-neutral-400 mb-1">Benchmark</label>
                                    <select
                                        id={benchmarkSelectId}
                                        value={newMetricKey}
                                        onChange={(e) => setNewMetricKey(e.target.value)}
                                        className="min-h-11 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-content-primary text-sm focus:ring-2 focus:ring-emerald-500/50 outline-none"
                                    >
                                        <option value="500m">500m</option>
                                        <option value="2000m">2000m</option>
                                        <option value="5000m">5000m</option>
                                        <option value="6000m">6000m</option>
                                        <option value="10000m">10k</option>
                                        <option value="30:00">30:00</option>
                                    </select>
                                </div>

                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <div>
                                        <label htmlFor={splitInputId} className="block text-xs font-medium text-neutral-400 mb-1">Target Split (MM:SS.t /500m)</label>
                                        <input
                                            id={splitInputId}
                                            type="text"
                                            placeholder="1:45.0"
                                            value={splitInput}
                                            onChange={(e) => setSplitInput(e.target.value)}
                                            className="min-h-11 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-content-primary text-sm focus:ring-2 focus:ring-emerald-500/50 outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor={deadlineInputId} className="block text-xs font-medium text-neutral-400 mb-1">Deadline (Optional)</label>
                                        <input
                                            id={deadlineInputId}
                                            type="date"
                                            value={deadline}
                                            onChange={(e) => setDeadline(e.target.value)}
                                            className="min-h-11 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-content-primary text-sm focus:ring-2 focus:ring-emerald-500/50 outline-none"
                                        />
                                    </div>
                                </div>
                            </>
                        ) : (
                            <div>
                                <label htmlFor={targetValueInputId} className="block text-xs font-medium text-neutral-400 mb-1">
                                    Target Value
                                    {newType === 'weekly_distance' && ' (Meters)'}
                                    {newType === 'weekly_time' && ' (Minutes)'}
                                    {newType === 'weekly_sessions' && ' (Count)'}
                                </label>
                                <input
                                    id={targetValueInputId}
                                    type="number"
                                    placeholder="0"
                                    value={newValue}
                                    onChange={(e) => setNewValue(e.target.value)}
                                    className="min-h-11 w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-content-primary text-sm focus:ring-2 focus:ring-emerald-500/50 outline-none"
                                />
                            </div>
                        )}
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            type="button"
                            onClick={() => setIsAdding(false)}
                            className="min-h-11 px-3 py-2 text-neutral-400 hover:text-content-primary text-sm transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            disabled={saving}
                            onClick={handleSave}
                            className="action-primary flex min-h-11 items-center gap-2 px-4 py-2 text-white rounded-lg text-sm font-medium transition-colors"
                        >
                            <Save size={16} />
                            Save Goal
                        </button>
                    </div>
                </div>
            )
            }

            <div className="space-y-3">
                {loading ? (
                    <div className="text-neutral-500 text-sm animate-pulse">Loading goals...</div>
                ) : goals.length === 0 ? (
                    <div className="text-neutral-500 text-sm italic">No active goals found. Set one to stay on track!</div>
                ) : (
                    goals.map(goal => (
                        <div key={goal.id} className="bg-neutral-900 border border-neutral-800 p-4 rounded-xl flex items-center justify-between group">
                            <div className="flex items-center gap-4">
                                <div className={`p-2 rounded-lg 
                                    ${goal.type === 'benchmark_goal' ? 'bg-purple-500/10 text-purple-400' : 'bg-blue-500/10 text-blue-400'}
                                `}>
                                    {goal.type === 'benchmark_goal' ? <Target size={20} /> : <Calendar size={20} />}
                                </div>
                                <div>
                                    <h4 className="font-medium text-content-primary">
                                        {goal.type === 'weekly_distance' && 'Weekly Distance'}
                                        {goal.type === 'weekly_time' && 'Weekly Time'}
                                        {goal.type === 'weekly_sessions' && 'Weekly Sessions'}
                                        {goal.type === 'benchmark_goal' && `Target ${goal.metric_key}`}
                                    </h4>
                                    <p className="text-neutral-400 text-sm">
                                        Target: {' '}
                                        <span className="text-content-primary font-mono">
                                            {goal.type === 'weekly_distance' && `${(goal.target_value / 1000).toFixed(1)}km`}
                                            {goal.type === 'weekly_time' && `${(goal.target_value / 60).toFixed(0)} mins`}

                                            {goal.type === 'weekly_sessions' && `${goal.target_value} sessions`}
                                            {goal.type === 'benchmark_goal' && (() => {
                                                const pace = calculatePaceFromWatts(goal.target_value);
                                                return `${formatPace(pace)}/500m (${Math.round(goal.target_value)}W)`;
                                            })()}
                                        </span>
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => handleDelete(goal.id)}
                                className="min-h-11 min-w-11 p-3 text-content-secondary hover:text-red-400 hover:bg-red-500/10 rounded-lg"
                                aria-label="Delete goal"
                                title="Delete goal"
                            >
                                <Trash2 size={16} />
                            </button>
                        </div>
                    ))
                )}
            </div>
        </div >
    );
};
