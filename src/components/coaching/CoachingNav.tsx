import { practiceNavigation } from '../../utils/practiceNavigation';
import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Users, Calendar, Settings, ChevronDown, Activity, ClipboardList, BarChart3, LayoutDashboard, History, ShieldCheck, Target } from 'lucide-react';
import clsx from 'clsx';
import { Button, Select } from '../ui';
import { useCoachingContext } from '../../hooks/useCoachingContext';

const primaryLinks = [
  { path: '/team-management', label: 'Overview', icon: LayoutDashboard },
  { path: '/team-management/roster', label: 'Roster', icon: Users },
  { path: '/team-management/schedule', label: 'Schedule', icon: Calendar },
  { path: '/team-management/assignments', label: 'Workouts', icon: ClipboardList },
  { path: '/team-management/analytics', label: 'Analytics', icon: BarChart3 },
];
const toolLinks = [
  { path: '/team-management/weekly-focus', label: 'Weekly focus', icon: Target },
  { path: '/team-management/live', label: 'Live', icon: Activity },
  { path: '/team-management/seasons', label: 'Seasons', icon: History },
  { path: '/team-management/administration', label: 'Administration', icon: ShieldCheck },
];

function CoachingNav() {
  const { pathname, search } = useLocation();
  const practice = practiceNavigation(search);
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  const menuOpen = pathname === expandedPath;
  const {
    teamId, teams, teamsByOrg,
    switchOrganization, switchTeam, isLoadingTeam,
    orgId, filterTeamId, setFilterTeamId,
  } = useCoachingContext();
  const isRouteActive = (path: string) => pathname === path || (path !== '/team-management' && pathname.startsWith(`${path}/`));
  const canReviewRequests = teams.some(team => team.org_role === 'owner' || team.org_role === 'admin');
  const secondaryLinks = toolLinks.filter(link => link.label !== 'Administration' || canReviewRequests);
  const activeTool = secondaryLinks.find(link => isRouteActive(link.path));
  // A deep-linked secondary page must remain visible even before opening tools.
  const [toolsState, setToolsState] = useState<{ pathname: string; open: boolean } | null>(null);
  const toolsOpen = toolsState?.pathname === pathname ? toolsState.open : Boolean(activeTool) || isRouteActive('/team-management/settings');
  const currentLink = [...primaryLinks.slice(1), ...secondaryLinks, { path: '/team-management/settings', label: 'Manage clubs & teams' }].find(link => isRouteActive(link.path));
  const clubTeams = useMemo(() => (
    teamsByOrg.find(group => group.org_id === orgId)?.teams ?? []
  ), [orgId, teamsByOrg]);
  const renderLink = ({ path, label, icon: Icon }: typeof primaryLinks[number]) => {
    const isActive = isRouteActive(path);
    return <Link key={path} to={path === '/team-management' ? path : path + practice.suffix} onClick={() => setExpandedPath(null)} aria-current={isActive ? 'page' : undefined}
      className={clsx('flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        isActive ? 'border-accent-coaching bg-accent-coaching-surface font-semibold text-accent-coaching-text' : 'border-transparent text-content-secondary hover:bg-surface-card hover:text-accent-coaching-text')}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="break-words">{label}</span>
    </Link>;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pt-2 sm:px-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2 lg:hidden">
        <div className="min-w-0 flex-1 basis-40">
          {teams.length > 1 ? (
            <Select aria-label="Club and team" id="practice-team" className="min-h-11 w-full"
              value={filterTeamId ?? (clubTeams.length > 1 && orgId ? 'club:' + orgId : teamId)}
              disabled={isLoadingTeam}
              onChange={event => {
                const value = event.target.value;
                if (value.startsWith('club:')) switchOrganization(value.slice(5));
                else switchTeam(value);
              }}>
              {teamsByOrg.map(group => (
                <optgroup key={group.org_id ?? 'standalone'} label={group.org_name || 'Teams'}>
                  {group.org_id && group.teams.length > 1 && <option value={'club:' + group.org_id}>{group.org_name} · All teams</option>}
                  {group.teams.map(team => <option key={team.team_id} value={team.team_id}>{team.team_name}{group.org_id ? ' · ' + group.org_name : ''}</option>)}
                </optgroup>
              ))}
            </Select>
          ) : (
            <div className="break-words text-sm font-semibold text-content-primary">
              {orgId && <div className="text-xs font-normal text-content-muted">{teamsByOrg[0]?.org_name}</div>}
              {clubTeams[0]?.team_name || (isLoadingTeam ? 'Loading team…' : 'No team selected')}
            </div>
          )}
        </div>
        <Button variant="secondary" className="min-h-11" aria-expanded={menuOpen} aria-controls="coaching-sections"
          onClick={() => setExpandedPath(menuOpen ? null : pathname)}>
          {currentLink?.label ?? 'Overview'} <ChevronDown className="size-4" aria-hidden="true" />
        </Button>
      </div>
      {practice.date && pathname !== '/team-management/schedule' && (
        <Link className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-content-primary underline underline-offset-4"
          to={'/team-management/schedule' + practice.suffix}>
          <Calendar className="size-4" aria-hidden="true" /> Back to practice · {practice.label}
        </Link>
      )}
      <div className="hidden flex-wrap items-end gap-3 pb-2 lg:flex" aria-busy={isLoadingTeam}>
        {teamsByOrg.length > 1 ? <Select label="Club" aria-label="Club" id="coaching-club" className="min-h-11 sm:min-w-48"
          value={orgId ?? '__standalone__'} disabled={isLoadingTeam || teamsByOrg.length === 0}
          onChange={e => switchOrganization(e.target.value === '__standalone__' ? null : e.target.value)}>
          {teamsByOrg.map(group => <option key={group.org_id ?? '__standalone__'} value={group.org_id ?? '__standalone__'}>{group.org_name}</option>)}
        </Select> : orgId && <div className="sm:pr-4"><p className="text-xs text-content-muted">Club</p><p className="break-words font-medium text-content-primary py-2">{teamsByOrg[0]?.org_name}</p></div>}
        {clubTeams.length > 1 || isLoadingTeam ? <Select label="Team" aria-label="Team" id="coaching-team" className="min-h-11 sm:min-w-48"
          value={filterTeamId ?? (orgId && clubTeams.length > 1 ? '__all__' : teamId)}
          disabled={isLoadingTeam || clubTeams.length === 0}
          onChange={e => setFilterTeamId(e.target.value === '__all__' ? null : e.target.value)}>
          {orgId && clubTeams.length > 1 && <option value="__all__">Club overview · All Teams</option>}
          {clubTeams.map(team => <option key={team.team_id} value={team.team_id}>{team.team_name}</option>)}
        </Select> : <div><p className="text-xs text-content-muted">Team</p><p className="break-words font-medium text-content-primary py-2">{clubTeams[0]?.team_name ?? 'No team selected'}</p></div>}
      </div>
      <div id="coaching-sections" className={clsx('lg:block', !menuOpen && 'hidden')}>
      <nav aria-label="Coaching workspace" className="grid grid-cols-2 gap-1 border-b border-border pb-2 sm:grid-cols-5">
        {primaryLinks.map(renderLink)}
      </nav>
      <div className="py-2">
        <Button variant="ghost" className="min-h-11" aria-expanded={toolsOpen} aria-controls="coaching-tools"
          onClick={() => setToolsState({ pathname, open: !toolsOpen })}>
          Tools &amp; administration
          <ChevronDown className={clsx('h-4 w-4', toolsOpen && 'rotate-180')} aria-hidden="true" />
        </Button>
        {toolsOpen && <nav id="coaching-tools" aria-label="Tools and administration" className="grid grid-cols-2 gap-1 pt-1 sm:flex sm:flex-wrap">
          {secondaryLinks.map(renderLink)}
        {!isLoadingTeam && (
          <Link
            to={'/team-management/settings' + practice.suffix}
            aria-current={isRouteActive("/team-management/settings") ? "page" : undefined}
            className={clsx("inline-flex min-h-11 self-start items-center gap-1.5 rounded-lg px-2 text-sm transition-colors hover:bg-surface-card hover:text-accent-coaching focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:ml-auto sm:self-end", isRouteActive("/team-management/settings") ? "bg-accent-coaching-surface text-accent-coaching-text font-semibold" : "text-content-muted")}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            Manage clubs &amp; teams
          </Link>
        )}
        </nav>}
      </div>
      </div>
    </div>
  );
}

export { CoachingNav };
export default CoachingNav;
