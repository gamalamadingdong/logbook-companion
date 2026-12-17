// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { checkForNewBuild, recoverRouteImport } from './RouteAssetRecovery';

const entry = (hash: string) => `<script type="module" crossorigin src="/assets/index-${hash}.js"></script>`;
const request = vi.fn();
const check = () => checkForNewBuild(new AbortController().signal);

beforeEach(() => {
    document.head.innerHTML = entry('old');
    vi.stubGlobal('fetch', request.mockReset().mockImplementation(async () => new Response(entry('new'))));
});
afterEach(() => {
    document.head.innerHTML = '';
    sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('checks fresh HTML and permits just one automatic reload across a deployment', async () => {
    expect(await check()).toBe(true);
    expect(request).toHaveBeenCalledWith('/', expect.objectContaining({ cache: 'no-store', referrerPolicy: 'no-referrer' }));
    expect(await check()).toBe(false);
});

it('leaves a manual retry for the same build, unexpected HTML, and network failures', async () => {
    request.mockResolvedValueOnce(new Response(entry('old')))
        .mockResolvedValueOnce(new Response('<html></html>'))
        .mockRejectedValueOnce(new Error('offline'));
    expect(await check()).toBe(false);
    expect(await check()).toBe(false);
    expect(await check()).toBe(false);
});

it('does not reload if navigation was cancelled', async () => {
    const controller = new AbortController();
    const checking = checkForNewBuild(controller.signal);
    controller.abort();
    expect(await checking).toBe(false);
    expect(await check()).toBe(true);
});

it('does not check for web updates in the native app', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    expect(await check()).toBe(false);
    expect(request).not.toHaveBeenCalled();
});

it('handles JS and CSS download failures and preserves unrelated module errors', () => {
    expect(recoverRouteImport(new TypeError('Failed to fetch dynamically imported module: /assets/Analytics-old.js')).default).toBeTypeOf('function');
    expect(recoverRouteImport(new Error('Unable to preload CSS for /assets/index-old.css')).default).toBeTypeOf('function');
    expect(() => recoverRouteImport(new Error('bad calculation'))).toThrow('bad calculation');
});
