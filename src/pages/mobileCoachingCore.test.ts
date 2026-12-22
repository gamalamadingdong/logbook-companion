import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
it('keeps primary coaching routes mobile-safe', () => {
  const dashboard = read('./coaching/CoachDashboard.tsx');
  expect(dashboard).toContain('grid items-start gap-4 lg:grid-cols-2');
  expect(dashboard).toContain('min-h-11');
  const schedule = read('./coaching/CoachingSchedule.tsx');
  expect(schedule).toContain("matchMedia?.('(max-width: 767px)')");
  expect(schedule).toContain('grid w-full grid-cols-3');
  const roster = read('./coaching/CoachingRoster.tsx');
  expect(roster).toContain('xl:hidden space-y-3');
  expect(roster).toContain('hidden xl:block');
  const athlete = read('./coaching/CoachingAthleteDetail.tsx');
  expect(athlete).toContain('flex flex-col gap-4 sm:flex-row');
  expect(athlete).toContain('swipe horizontally for all columns');
  expect(athlete).toContain('min-w-[52rem]');
});
