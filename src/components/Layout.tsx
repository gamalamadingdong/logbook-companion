import { Capacitor } from '@capacitor/core';
import { connectConcept2 } from '../services/concept2Auth';
import React, { useState, useEffect, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCoachingContext } from '../hooks/useCoachingContext';
import { useAuth } from '../hooks/useAuth';
import { Blocks, Target, Bluetooth, Bug, LogOut, Home, TrendingUp, Database, Link as LinkIcon, Settings, MessageSquare, BookOpen, Users, Library, Search, RefreshCw } from 'lucide-react';
import { useConcept2SyncStatus } from '../hooks/useConcept2SyncStatus';
import { NotificationBell } from './NotificationBell';
import { FeedbackModal } from './FeedbackModal';
import { ReconnectPrompt } from './ReconnectPrompt';
import { CommandPalette } from './CommandPalette';
import { MobileBottomNavigation } from './MobileBottomNavigation';
import { AccountSheet, MobileNavigationDrawer } from './MobileNavigationDrawer';
import { TrainingBrand } from './TrainingBrand';
import { PM5ConnectionPill } from './PM5ConnectionPill';
import { Button } from './ui';
import { supabase } from '../services/supabase';
import { appDiagnosticsEnabled } from '../services/appDiagnostics';

interface LayoutProps {
    children: React.ReactNode;
}

/** Titles shown in the mobile header where the sidebar label reads differently. */
const mobileTitleOverrides: Record<string, string> = {
    '/pm5': 'Train',
    '/completed-workout/new': 'Log a workout',
    '/completed-workout': 'Workout',
    '/workout': 'Workout',
    '/history': 'History',
    '/compare': 'Compare',
    '/team/scores': 'My scores',
    '/team/settings': 'Team settings',
    '/team/notes': 'My notes',
    '/team/search': 'Team search',
    '/team-management/request-access': 'Coaching access',
    '/team-management/assignments': 'Team workouts',
    '/team-management/roster': 'Roster',
    '/team-management/schedule': 'Schedule',
};

export const Layout: React.FC<LayoutProps> = ({ children }) => {
    const { logout, profile, user, isAdmin, isCoach, isGuest } = useAuth();
    const location = useLocation();
    const sidebar = React.useRef<HTMLElement>(null);
    useEffect(() => {
        const nav = sidebar.current;
        const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
        if (!nav || !current) return;
        const reveal = () => {
            const bounds = nav.getBoundingClientRect();
            const link = current.getBoundingClientRect();
            if (link.top < bounds.top) nav.scrollTop += link.top - bounds.top;
            if (link.bottom > bounds.bottom) nav.scrollTop += link.bottom - bounds.bottom;
        };
        reveal();
        window.addEventListener('resize', reveal);
        return () => window.removeEventListener('resize', reveal);
    }, [location.pathname, isCoach, isAdmin]);
    const { hasTeam, isLoadingTeam } = useCoachingContext();
    const loginUrl = '/login?returnTo=' + encodeURIComponent(location.pathname + location.search + location.hash);
    const appleKeyboard = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
    const { status: syncStatus, inProgress: syncingConcept2, error: syncError } = useConcept2SyncStatus();
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [accountSheetOpen, setAccountSheetOpen] = useState(false);
    const [feedbackOpen, setFeedbackOpen] = useState(false);
    const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
    const [newFeedbackCount, setNewFeedbackCount] = useState(0);

    // Close mobile surfaces whenever the route changes, including hardware Back
    // and deep links, so a destination is never rendered beneath an open sheet.
    useEffect(() => {
        setMobileMenuOpen(false);
        setAccountSheetOpen(false);
        setCommandPaletteOpen(false);
    }, [location.pathname]);

    const openSearch = useCallback(() => {
        setMobileMenuOpen(false);
        setAccountSheetOpen(false);
        setCommandPaletteOpen(true);
    }, []);

    // Cmd+K / Ctrl+K to toggle command palette
    const handleKeyDown = useCallback((e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
            e.preventDefault();
            if (document.querySelector('[data-editor-dialog]')) return;
            setMobileMenuOpen(false);
            setAccountSheetOpen(false);
            setCommandPaletteOpen(prev => !prev);
        }
    }, []);

    useEffect(() => {
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [handleKeyDown]);

    // Fetch new feedback count for admin
    useEffect(() => {
        if (isAdmin) {
            const fetchNewFeedbackCount = async () => {
                const { count, error } = await supabase
                    .from('user_feedback')
                    .select('id', { count: 'exact' })
                    .limit(0)
                    .eq('status', 'new');

                if (!error && count !== null) {
                    setNewFeedbackCount(count);
                }
            };

            fetchNewFeedbackCount();

            // Poll every 30 seconds for new feedback
            const interval = setInterval(fetchNewFeedbackCount, 30000);
            return () => clearInterval(interval);
        }
    }, [isAdmin]);

    const links = [
        { path: '/', label: 'Home', icon: Home },
        ...(Capacitor.isNativePlatform() ? [{ path: '/pm5', label: 'Connect PM5', icon: Bluetooth }] : []),
        { path: '/library', label: 'Training library', icon: Library },
        { path: '/training-block', label: 'Training block', icon: Blocks },
        ...(user && !isGuest ? [{ path: '/goals', label: 'Training goals', icon: Target }] : []),
        { path: '/analytics', label: 'Analytics', icon: TrendingUp },
        { path: '/sync', label: 'Concept2 sync', icon: Database },
        ...(user && !isLoadingTeam && (hasTeam || !isCoach) ? [
            hasTeam ? { path: '/team', label: 'My team', icon: Users }
                : { path: '/join', label: 'Join a team', icon: Users },
        ] : []),
        ...(user ? [isCoach ? { path: '/team-management', label: 'Team management', icon: Users }
            : { path: '/team-management/request-access', label: 'Request coaching access', icon: Users }] : []),
        { path: '/preferences', label: 'Settings', icon: Settings },
        { path: '/docs', label: 'Documentation', icon: BookOpen },
        ...(appDiagnosticsEnabled ? [{ path: '/diagnostics', label: 'Diagnostics', icon: Bug }] : []),
        ...(isAdmin ? [
            { path: '/feedback', label: 'Feedback queue', icon: MessageSquare }
        ] : [])
    ];

    const isLinkActive = (path: string) => {
        if (path === '/') {
            return location.pathname === '/';
        }
        return location.pathname === path || location.pathname.startsWith(path + '/');
    };

    const mobileScreenTitle = (() => {
        if (location.pathname === '/') return 'ReadyAll Training';
        const override = Object.keys(mobileTitleOverrides)
            .find(isLinkActive);
        if (override) return mobileTitleOverrides[override];
        const match = links.find(link => link.path !== '/' && isLinkActive(link.path));
        return match?.label ?? 'ReadyAll Training';
    })();

    return (
        <div className="min-h-screen min-h-dvh has-[[data-monitor-pill]]:[--monitor-offset:3.25rem] bg-neutral-950 text-white font-sans flex flex-col md:flex-row">
            <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:p-4 focus:bg-surface-card focus:text-content-primary focus:rounded-md focus:m-2">
                Skip to content
            </a>
            {/* Desktop Sidebar */}
            <aside className="hidden md:flex w-64 bg-neutral-900 border-r border-neutral-800 flex-col h-dvh fixed left-0 top-0 z-30">
                <div className="border-b border-neutral-800 px-5 py-2">
                    <Link to="/" className="inline-flex rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-primary">
                        <TrainingBrand variant="stacked" className="block w-28" />
                    </Link>
                </div>

                <div className="px-5 pt-3 pb-2">
                    {user ? (
                        <>
                            <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2">Athlete</div>
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-emerald-900/30 text-emerald-500 flex items-center justify-center font-bold text-lg border border-emerald-500/20">
                                    {(profile?.display_name || user?.email || 'U').charAt(0).toUpperCase()}
                                </div>
                                <div className="overflow-hidden">
                                    <div className="text-sm font-medium text-white truncate">
                                        {profile?.display_name || user?.email?.split('@')[0] || 'User'}
                                    </div>
                                    <Link to="/preferences" className="text-xs text-neutral-500 hover:text-emerald-400 block truncate transition-colors">
                                        Edit Profile
                                    </Link>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="p-3 bg-neutral-800/50 rounded-lg border border-neutral-700/50">
                            <p className="text-sm text-neutral-400 mb-2">Welcome, Guest!</p>
                            <Link to={loginUrl} className="block w-full py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold text-center rounded transition-colors">
                                Log In / Sign Up
                            </Link>
                        </div>
                    )}
                </div>

                <nav ref={sidebar} aria-label="Main navigation" className="min-h-0 flex-1 px-3 py-2 space-y-0.5 overflow-y-auto">
                    <button
                        type="button"
                        onClick={openSearch}
                        className="flex items-center gap-3 px-4 py-2.5 w-full text-left text-neutral-500 hover:text-neutral-300 hover:bg-neutral-800/50 rounded-lg transition-all mb-1 border border-neutral-800 border-dashed"
                    >
                        <Search size={16} />
                        <span className="flex-1 text-sm">Search…</span>
                        <kbd className="hidden lg:inline text-[10px] font-mono bg-neutral-800 text-neutral-500 px-1.5 py-0.5 rounded">{appleKeyboard ? '⌘K' : 'Ctrl+K'}</kbd>
                    </button>
                    {links.map(link => {
                        const Icon = link.icon;
                        const isActive = isLinkActive(link.path);
                        return (
                            <Link
                                key={link.path}
                                to={link.path}
                                aria-current={isActive ? 'page' : undefined}
                                className={`flex items-center gap-3 px-3 py-2 touch-action rounded-lg transition-all ${isActive
                                    ? 'bg-neutral-800 text-white font-semibold shadow-sm border-l-4 border-emerald-500'
                                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                                    }`}
                            >
                                <Icon size={20} className={isActive ? 'text-indigo-400' : ''} />
                                <span className="flex-1">{link.label}</span>
                                {link.path === '/feedback' && newFeedbackCount > 0 && (
                                    <span className="bg-red-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                                        {newFeedbackCount}
                                    </span>
                                )}
                            </Link>
                        );
                    })}
                    <Button variant="ghost" className="w-full min-h-11 !justify-start" icon={<MessageSquare size={20} />}
                        onClick={() => setFeedbackOpen(true)}>Send feedback</Button>
                </nav>

                <div className="px-3 py-2 border-t border-neutral-800">
                    {user && <NotificationBell variant="sidebar" />}
                    {user && !localStorage.getItem('concept2_token') && (
                        <button
                            type="button"
                            onClick={() => {
                                void connectConcept2();
                            }}
                            className="flex items-center gap-3 px-3 py-2 w-full text-left touch-action text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 rounded-lg transition-all"
                        >
                            <LinkIcon size={20} />
                            Connect Logbook
                        </button>
                    )}
                    {user ? (
                        <button
                            type="button"
                            onClick={() => logout()}
                            className="flex items-center gap-3 px-3 py-2 w-full text-left touch-action text-neutral-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                        >
                            <LogOut size={20} />
                            Sign Out
                        </button>
                    ) : (
                        <Link
                            to={loginUrl}
                            className="flex items-center gap-3 px-3 py-2 w-full text-left touch-action text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 rounded-lg transition-all"
                        >
                            <LogOut size={20} className="rotate-180" /> {/* Flip icon for Login */}
                            Sign In
                        </Link>
                    )}

                    <div className="pt-2 mt-1 border-t border-neutral-800 text-[10px] text-neutral-600 text-center">
                        <p>© 2026 Sam Gammon</p>
                        <a href="/LICENSE" target="_blank" rel="noopener noreferrer" className="hover:text-emerald-500 transition-colors">
                            MIT Licensed
                        </a>
                    </div>
                </div>
            </aside>

            {/* Mobile Header */}
            <div className="md:hidden flex items-center justify-between gap-2 p-4 bg-neutral-900 border-b border-neutral-800 sticky top-0 z-30">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    {location.pathname === '/' ? (
                        <TrainingBrand className="block w-44 max-w-full" />
                    ) : (
                        <>
                            <TrainingBrand variant="monogram" decorative className="block w-7 shrink-0" />
                            <span className="truncate text-lg font-bold">{mobileScreenTitle}</span>
                        </>
                    )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" onClick={openSearch} aria-label="Search your training" aria-haspopup="dialog" aria-expanded={commandPaletteOpen} className="min-h-11 min-w-11 shrink-0 !p-2">
                        <Search size={22} aria-hidden="true" />
                    </Button>
                    {user && <NotificationBell variant="icon" align="right" />}
                    <button
                        type="button"
                        onClick={() => setAccountSheetOpen(true)}
                        aria-haspopup="dialog"
                        aria-expanded={accountSheetOpen}
                        aria-label="Account menu"
                        className="w-11 h-11 rounded-full bg-emerald-900/30 text-emerald-500 flex items-center justify-center font-bold text-sm border border-emerald-500/20 focus:outline-none focus:ring-2 focus:ring-focus"
                    >
                        {(profile?.display_name || user?.email || 'U').charAt(0).toUpperCase()}
                    </button>
                </div>
            </div>

            <MobileNavigationDrawer
                open={mobileMenuOpen}
                onClose={() => setMobileMenuOpen(false)}
                isCoach={isCoach}
                isAdmin={isAdmin}
                signedIn={!!user && !isGuest}
                hasTeam={hasTeam === true}
                onFeedback={() => setFeedbackOpen(true)}
            />

            <AccountSheet
                open={accountSheetOpen}
                onClose={() => setAccountSheetOpen(false)}
                displayName={profile?.display_name || user?.email?.split('@')[0] || 'Account'}
                email={user?.email ?? undefined}
                loginUrl={user ? undefined : loginUrl}
                onSignOut={logout}
            />

            {/* Main Content Area */}
            <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 pb-[calc(5rem+env(safe-area-inset-bottom)+var(--monitor-offset,0px))] md:ml-64 md:pb-0">
                <div role="status">
                    {syncStatus && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-neutral-800 bg-neutral-900 px-4 py-2 text-sm text-neutral-200 md:px-6">
                            <span className="flex min-w-0 items-center gap-2">
                                {syncingConcept2 && !syncError && (
                                    <RefreshCw size={14} aria-hidden="true" className="shrink-0 text-emerald-400 motion-safe:animate-spin" />
                                )}
                                {syncStatus}
                            </span>
                            {location.pathname !== '/sync' && (
                                <Link to="/sync" className="inline-flex min-h-11 items-center text-emerald-400 underline md:min-h-0">
                                    Sync details
                                </Link>
                            )}
                        </div>
                    )}
                </div>
                {children}
            </main>

            <PM5ConnectionPill />

            <MobileBottomNavigation
                menuOpen={mobileMenuOpen}
                onMore={() => setMobileMenuOpen(current => !current)}
            />
            {/* Feedback Modal */}
            <FeedbackModal isOpen={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

            {/* Concept2 Reconnection Prompt */}
            <ReconnectPrompt />

            {/* Command Palette */}
            <CommandPalette open={commandPaletteOpen} onClose={() => setCommandPaletteOpen(false)} />
        </div>
    );
};
