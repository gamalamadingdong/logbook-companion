// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoachingAthlete, GroupAssignment } from '../../services/coaching/types';
const mocks = vi.hoisted(() => ({
  role: 'coach', orgRole: null as string | null, filter: 'team' as string | null,
  rows: vi.fn(), save: vi.fn(), create: vi.fn(), loadClub: vi.fn(), sync: vi.fn(),
}));
vi.mock('../../hooks/useCoachingContext', () => ({ useCoachingContext: () => ({
  userId: 'user', teamId: 'team', teamName: 'Juniors', orgId: 'club', filterTeamId: mocks.filter,
  isLoadingTeam: false, teams: ['team', 'second'].map(team_id => ({
    team_id, org_id: 'club', role: mocks.role, org_role: mocks.orgRole,
  })),
}) }));
vi.mock('../../hooks/useMeasurementUnits', () => ({ useMeasurementUnits: () => 'metric' }));
vi.mock('../../services/coaching/coachingService', async (original) => ({
  ...await original<object>(), getAthleteAssignmentRows: mocks.rows, saveAssignmentResults: mocks.save,
  getResultWeightColumnAvailability: () => true,
  getGroupAssignments: async () => [{ id: 'assignment', team_id: 'team', org_id: null, title: 'Steady', canonical_name: '2000m', scheduled_date: new Date().toLocaleDateString('en-CA') }],
  getAthletes: async () => athletes, getOrgAthletes: mocks.loadClub, createGroupAssignment: mocks.create,
  getAssignmentAthleteIds: async () => ['athlete'], updateGroupAssignment: vi.fn(), syncAssignmentAthletes: mocks.sync, getTeamSquads: async () => [], getComplianceData: async () => [],
}));
vi.mock('../../services/templateService', () => ({ fetchTemplates: async () => [{ id: 'tpl', name: 'Steady' }] }));
vi.mock('../../services/notificationService', () => ({ notifyAssignmentCreated: async () => {} }));
vi.mock('../../components/coaching/CoachingNav', () => ({ CoachingNav: () => <nav>Team</nav> }));
import { ResultsEntryModal, CoachingAssignments } from './CoachingAssignments';
let root: Root;
const assignment = { id: 'assignment', team_id: 'team', org_id: null, title: 'Steady', canonical_name: '2000m', scheduled_date: '2026-11-16' } as GroupAssignment;
const athletes = [{ id: 'athlete', first_name: 'Alex', last_name: 'River', name: 'Alex River' }, { id: 'other', first_name: 'Sam', last_name: 'River', name: 'Sam River' }] as CoachingAthlete[];
async function render() {
  await act(async () => root.render(<MemoryRouter><ResultsEntryModal groupAssignmentId="assignment" assignment={assignment} athletes={athletes} teamId="team" userId="user" onClose={() => {}} onComplete={() => {}} /></MemoryRouter>));
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); vi.clearAllMocks(); mocks.role = 'coach'; mocks.orgRole = null;
  mocks.filter = 'team';
  mocks.create.mockResolvedValue({ id: 'created' });
  mocks.loadClub.mockResolvedValue([...athletes, athletes[0], { id: 'third' }, { id: 'cox', side: 'coxswain' }]);
  mocks.rows.mockResolvedValue([{ athlete_id: 'athlete', athlete_name: 'Alex River', completed: false, result_intervals: null }]);
  mocks.save.mockResolvedValue(undefined);
  const host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });
const button = (text: string) => [...document.querySelectorAll('button')].find(b => b.textContent?.includes(text));
describe('results entry permissions', () => {
  it('keeps completion and result saving available for a coxswain without recipient edits', async () => {
    mocks.role = 'coxswain'; await render();
    expect(button('Add athlete')).toBeUndefined();
    expect(button('Mark all complete')).toBeDefined();
    await act(async () => button('Mark all complete')!.click());
    await act(async () => button('Save')!.click());
    expect(mocks.save).toHaveBeenCalledWith('assignment', expect.arrayContaining([expect.objectContaining({ athlete_id: 'athlete', completed: true })]));
  });
  it('allows an assigned coach to add recipients', async () => {
    await render();
    expect(button('Add athlete')).toBeDefined();
    await act(async () => button('Add athlete')!.click());
    expect(button('Sam River')).toBeDefined();
  });
  it('hides prescription actions for coxswains while leaving result entry on the calendar', async () => {
    mocks.role = 'coxswain';
    await act(async () => root.render(<MemoryRouter><CoachingAssignments /></MemoryRouter>));
    expect(button('Assign Workout')).toBeUndefined();
    await act(async () => button('Calendar')!.click());
    expect(document.querySelector('button[aria-label="Edit assignment"]')).toBeNull();
    expect(document.querySelector('button[aria-label="Delete assignment"]')).toBeNull();
    expect(button('Enter Results')).toBeDefined();
  });
  it('retains coach prescription editing without a team admin flag', async () => {
    await act(async () => root.render(<MemoryRouter><CoachingAssignments /></MemoryRouter>));
    expect(button('Assign Workout')).toBeDefined();
    await act(async () => button('Calendar')!.click());
    expect(document.querySelector('button[aria-label="Edit assignment"]')).not.toBeNull();
    expect(document.querySelector('button[aria-label="Delete assignment"]')).not.toBeNull();
  });

});

async function openForm() {
  await act(async () => root.render(<MemoryRouter><CoachingAssignments /></MemoryRouter>));
  await act(async () => button('Assign Workout')!.click());
  const template = document.querySelector<HTMLSelectElement>('select[aria-label="Workout Template"]')!;
  await act(async () => { template.value = 'tpl'; template.dispatchEvent(new Event('change', { bubbles: true })); });
}
const submit = () => document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!;
const club = () => document.querySelectorAll<HTMLInputElement>('input[name="assignTo"]')[mocks.filter ? 1 : 0];

describe('assignment audience', () => {
  it('preselects the practice day when a coach starts an assignment from Schedule', async () => {
    await act(async () => root.render(
      <MemoryRouter initialEntries={['/team-management/assignments?date=2026-11-02&sessionId=practice']}>
        <CoachingAssignments />
      </MemoryRouter>
    ));
    expect(button('Calendar')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => button('Assign Workout')!.click());
    expect(document.querySelector<HTMLInputElement>('#assignment-date')?.value).toBe('2026-11-02');
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('keeps the draft and allows retry when creation fails', async () => {
    await openForm();
    mocks.create.mockRejectedValueOnce(new Error('Connection lost'));
    await act(async () => submit().click());
    expect(document.querySelector('[role="dialog"] [role="alert"]')?.textContent).toContain('Connection lost');
    expect(document.querySelector<HTMLSelectElement>('select[aria-label="Workout Template"]')?.value).toBe('tpl');
    expect(submit().disabled).toBe(false);
    await act(async () => submit().click());
    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('defaults an administrator to the displayed team only', async () => {
    mocks.orgRole = 'admin';
    await openForm();
    expect(club().checked).toBe(false);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Juniors · 1 team · 2 athletes');
    await act(async () => submit().click());
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ team_id: 'team', org_id: null }), ['athlete', 'other']);
  });

  it('requires explicit selection and review in club overview, then sends the unique eligible IDs', async () => {
    mocks.orgRole = 'owner';
    mocks.filter = null;
    await openForm();
    expect(submit().disabled).toBe(true);
    expect(document.querySelector('input[name="assignTo"]:checked')).toBeNull();
    await act(async () => club().click());
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    await act(async () => submit().click());
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('2 teams · 3 athletes'));
    expect(mocks.create).not.toHaveBeenCalled();
    await act(async () => submit().click());
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ org_id: 'club', team_id: null }), ['athlete', 'other', 'third']);
  });

  it('does not fall back to a team after a failed club lookup', async () => {
    mocks.orgRole = 'admin';
    await openForm();
    mocks.loadClub.mockRejectedValueOnce(new Error('offline'));
    await act(async () => club().click());
    expect(submit().disabled).toBe(true);
    await act(async () => button('Retry')!.click());
    expect(submit().disabled).toBe(false);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('clears the open form when scope changes and never offers a regular coach all teams', async () => {
    await openForm();
    expect(document.querySelectorAll('input[name="assignTo"]')).toHaveLength(1);
    mocks.filter = 'second';
    await act(async () => root.render(<MemoryRouter><CoachingAssignments /></MemoryRouter>));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('keeps the original recipients when only editing metadata', async () => {
    await act(async () => root.render(<MemoryRouter><CoachingAssignments /></MemoryRouter>));
    await act(async () => button('Calendar')!.click());
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Edit assignment"]')!.click());
    await act(async () => submit().click());
    expect(mocks.sync).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
