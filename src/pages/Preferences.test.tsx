// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Preferences } from './Preferences';

const mocks = vi.hoisted(() => ({
    update: vi.fn(), refresh: vi.fn(),
    profile: { user_id: 'owner', display_name: 'Rower', preferences: { units: 'imperial' } },
}));
vi.mock('../services/supabase', () => ({ supabase: { from: () => ({ update: mocks.update }) } }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ profile: { ...mocks.profile }, refreshProfile: mocks.refresh }) }));
vi.mock('../hooks/useTheme', () => ({ useTheme: () => ({ themePreference: 'light', setThemePreference: vi.fn() }) }));
vi.mock('../utils/prDetection', () => ({ fetchUserPRs: async () => [] }));
vi.mock('../components/DeleteAccountSection', () => ({ DeleteAccountSection: () => <div>Delete account</div> }));
vi.mock('../components/debug/PowerBackfill', () => ({ PowerBackfill: () => null }));

let root: Root;
const host = document.createElement('div');
const input = (label: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const edit = async (label: string, value: string) => act(async () => {
    const field = input(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
});
const press = async (name: string) => act(async () => {
    [...host.querySelectorAll('button')].find(button => button.textContent?.startsWith(name))!.click();
});

beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.clearAllMocks();
    mocks.update.mockReturnValue({ eq: async () => ({ error: null }) });
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root.render(<MemoryRouter><Preferences /></MemoryRouter>));
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
});

it('retains independent drafts when an automatic preference refreshes the profile', async () => {
    expect(host.textContent).not.toContain('Delete account');
    await edit('Display Name', 'Alex');
    await press('Training preferences');
    await edit('2k working baseline', '7:00');
    await press('Preferences');
    await act(async () => input('Toggle recommended workouts').click());
    expect(mocks.update).toHaveBeenCalledWith({ preferences: { units: 'imperial', show_recommended_workouts: false } });
    expect(mocks.refresh).toHaveBeenCalled();
    await press('Athlete profile');
    expect(input('Display Name').value).toBe('Alex');
    await press('Save profile');
    expect(mocks.update.mock.calls[1][0]).toMatchObject({ display_name: 'Alex' });
    expect(mocks.update.mock.calls[1][0]).not.toHaveProperty('benchmark_preferences');
    await press('Training preferences');
    expect(input('2k working baseline').value).toBe('7:00');
    await press('Save training preferences');
    expect(mocks.update.mock.calls[2][0]).toEqual({ benchmark_preferences: { '2k': { is_tracked: true, working_baseline: '7:00' } } });
});

it('retains invalid input and isolates maintenance from training edits', async () => {
    await press('Training preferences');
    await edit('2k working baseline', '7:65');
    await press('Save training preferences');
    expect(host.querySelector('[role=alert]')?.textContent).toContain('positive time');
    expect(mocks.update).not.toHaveBeenCalled();
    await press('Account & data');
    expect(host.querySelector('details')?.open).toBe(false);
    expect(host.textContent).toContain('Delete account');
    await press('Training preferences');
    expect(input('2k working baseline').value).toBe('7:65');
});
