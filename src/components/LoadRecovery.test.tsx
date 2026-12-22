import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoadRecovery, loadFailure } from './LoadRecovery';

afterEach(() => vi.unstubAllGlobals());

describe('training link recovery', () => {
    it.each(['22P02', 'PGRST116'])('offers a way back to the library for an unavailable ID (%s)', code => {
        const failure = loadFailure({ code });
        expect(failure).toBe('missing');
        const html = renderToStaticMarkup(
            <MemoryRouter><LoadRecovery item="Library workout" library failure={failure} retry={vi.fn()} /></MemoryRouter>
        );
        expect(html).toContain('href="/library"');
        expect(html).not.toContain('Retry');
    });

    it('keeps a valid base workout when the comparison is missing', () => {
        const html = renderToStaticMarkup(
            <MemoryRouter><LoadRecovery item="Comparison workout" comparisonId="base" retry={vi.fn()} /></MemoryRouter>
        );
        expect(html).toContain('href="/compare/base"');
        expect(html).toContain('Back to log');
    });

    it('distinguishes access, connectivity and other temporary failures', () => {
        expect(loadFailure({ code: 'PGRST301' })).toBe('access');
        expect(loadFailure({ status: 403 })).toBe('access');
        expect(loadFailure(new Error('Service unavailable'))).toBe('failed');
        vi.stubGlobal('navigator', { onLine: false });
        expect(loadFailure(new TypeError('Failed to fetch'))).toBe('offline');
    });
});
