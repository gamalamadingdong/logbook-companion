import { format, isValid, parseISO } from 'date-fns';

// Team selection stays in CoachingContext. Only carry calendar position between staff pages.
export function practiceNavigation(search: string) {
  const params = new URLSearchParams(search);
  const value = params.get('date') ?? '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(parseISO(value)) ? value : '';
  const sessionId = date ? params.get('sessionId') : null;
  const query = new URLSearchParams();
  if (date) query.set('date', date);
  if (sessionId) query.set('sessionId', sessionId);
  if (date && params.get('tab') === 'lineups') query.set('tab', 'lineups');
  const mode = params.get('mode');
  if (date && (mode === 'day' || mode === 'week' || mode === 'month')) query.set('mode', mode);
  const suffix = date ? '?' + query.toString() : '';
  return { date, sessionId, suffix, label: date ? format(parseISO(date), 'MMM d, yyyy') : '' };
}
