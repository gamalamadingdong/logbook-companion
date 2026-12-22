import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

describe('athlete-critical mobile layout contracts', () => {
  it('uses compact dashboard padding and two-column summary widgets at 320px', () => {
    const dashboard = source('./Dashboard.tsx');
    expect(dashboard).toContain('min-h-screen bg-neutral-900 p-4 text-white sm:p-8');
    expect(dashboard).toContain('grid grid-cols-2 gap-3 sm:gap-6');
    expect(dashboard).toContain('w-full items-center justify-center');
  });

  it('keeps workout actions above navigation, the safe area and a connected monitor', () => {
    const entry = source('./CompletedWorkoutEntry.tsx');
    const pill = source('../components/PM5ConnectionPill.tsx');
    const layout = source('../components/Layout.tsx');
    const actions = entry.match(/className="[^"]*\bsticky bottom-\[[^"]+"/)?.[0];
    const clearance = pill.match(/bottom-\[calc\(([\d.]+)rem\+env\(safe-area-inset-bottom\)\)\]/)?.[1];
    expect(Number(clearance)).toBeGreaterThanOrEqual(4.25);
    expect(actions).toContain(`bottom-[calc(${clearance}rem+env(safe-area-inset-bottom)+var(--monitor-offset,0px))]`);
    expect(actions).toContain('md:bottom-0');
    expect(pill).toContain('data-monitor-pill');
    expect(layout).toMatch(/has-\[\[data-monitor-pill\]\]:\[--monitor-offset:[\d.]+rem\]/);
  });

  it('uses stacked detail actions and a non-scrolling mobile segment grid', () => {
    const detail = source('./CompletedWorkoutEntryDetail.tsx');
    const segments = source('../components/completed-workout/SegmentGrid.tsx');
    expect(detail).toContain('grid grid-cols-1 gap-3 sm:flex');
    expect(detail).toContain('grid grid-cols-2 gap-3 sm:flex');
    expect(segments).not.toContain('overflow-x-auto');
    expect(segments).toContain('lg:grid-cols-');
  });
});
