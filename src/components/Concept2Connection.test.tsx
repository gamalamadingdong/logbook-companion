// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Concept2Connection } from './Concept2Connection';

const mocks = vi.hoisted(() => ({ connect: vi.fn(), from: vi.fn(), session: vi.fn() }));
vi.mock('../services/concept2Auth', () => ({ connectConcept2: mocks.connect }));
vi.mock('../services/concept2Environment', () => ({ requireProductionConcept2: () => {} }));
vi.mock('../services/supabase', () => ({ supabase: { from: mocks.from, auth: { getSession: mocks.session } } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));

let root: Root;
const container = document.createElement('div');
const query = {
    update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(), maybeSingle: vi.fn(),
};
async function click(label: string) {
    const button = Array.from(container.querySelectorAll('button')).find(item => item.textContent === label);
    expect(button?.disabled).toBe(false);
    await act(async () => button!.click());
}
beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.clearAllMocks();
    mocks.from.mockReturnValue(query);
    mocks.session.mockResolvedValue({ data: { session: { user: { id: 'owner' } } } });
    query.maybeSingle.mockResolvedValueOnce({ data: { concept2_user_id: 42, concept2_connection_revision: 'original' } });
    localStorage.setItem('concept2_token', 'saved');
    localStorage.setItem('google_token', 'other');
    root = createRoot(container);
    await act(async () => root.render(<Concept2Connection userId="owner" connected busy={false} needsReconnect={false} />));
});
afterEach(() => {
    act(() => root.unmount());
    localStorage.clear();
});

it('offers reauthorization while connected and allows cancel without removing access', async () => {
    expect(container.textContent).toContain('#42');
    await click('Reauthorize Concept2');
    expect(mocks.connect).toHaveBeenCalledOnce();
    await click('Disconnect');
    await click('Cancel');
    expect(query.update).not.toHaveBeenCalled();
    expect(localStorage.getItem('concept2_token')).toBe('saved');
});

it('clears only Concept2 after a confirmed owner and revision match', async () => {
    query.maybeSingle.mockResolvedValueOnce({ data: { user_id: 'owner' } });
    await click('Disconnect');
    await click('Confirm disconnect');
    expect(query.update).toHaveBeenCalledWith({ concept2_token: null, concept2_refresh_token: null,
        concept2_expires_at: null, concept2_user_id: null });
    expect(query.eq).toHaveBeenCalledWith('user_id', 'owner');
    expect(query.eq).toHaveBeenCalledWith('concept2_connection_revision', 'original');
    expect(localStorage.getItem('concept2_token')).toBeNull();
    expect(localStorage.getItem('google_token')).toBe('other');
});

it('preserves credentials and shows a retry if the connection changed', async () => {
    query.maybeSingle.mockResolvedValueOnce({ data: null });
    await click('Disconnect');
    await click('Confirm disconnect');
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Check again');
    expect(localStorage.getItem('concept2_token')).toBe('saved');
});
