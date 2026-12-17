import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { Button } from './ui/Button';

const retryKey = 'logbook:route-asset-reload';
const entrySelector = 'script[type="module"][src^="/assets/"]';

// Only refresh a mounted web route if the server has switched builds. The
// landing page avoids sending the current route's OAuth or share parameters.
export async function checkForNewBuild(signal: AbortSignal): Promise<boolean> {
    if (Capacitor.isNativePlatform() || !navigator.onLine) return false;
    try {
        const current = document.querySelector(entrySelector)?.getAttribute('src');
        if (!current) return false;
        const response = await fetch('/', { cache: 'no-store', signal, referrerPolicy: 'no-referrer' });
        if (!response.ok || response.redirected) return false;
        const html = new DOMParser().parseFromString(await response.text(), 'text/html');
        const next = html.querySelector(entrySelector)?.getAttribute('src');
        if (signal.aborted || !next || next === current) return false;

        const lastAttempt = Number(sessionStorage.getItem(retryKey));
        if (lastAttempt && Date.now() - lastAttempt < 60_000) return false;
        sessionStorage.setItem(retryKey, String(Date.now()));
        return true;
    } catch {
        // Offline, cancelled navigation or blocked storage. Leave a manual retry.
        return false;
    }
}

function RouteAssetRecovery() {
    const [checking, setChecking] = useState(true);
    useEffect(() => {
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            controller.abort();
            setChecking(false);
        }, 5000);
        void checkForNewBuild(controller.signal).then(shouldReload => {
            window.clearTimeout(timer);
            if (controller.signal.aborted) return;
            if (shouldReload) window.location.reload();
            else setChecking(false);
        });
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, []);

    return <main className="min-h-screen bg-surface-page text-content-primary flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p role="status">{checking ? 'Checking for a newer version…' : 'This page couldn’t load. Check your connection and try again.'}</p>
        {!checking && <Button className="min-h-11" onClick={() => window.location.reload()}>Reload page</Button>}
    </main>;
}

export function recoverRouteImport(error: unknown) {
    if (!(error instanceof Error) || !/failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|unable to preload css for/i.test(error.message)) {
        throw error;
    }
    return { default: RouteAssetRecovery };
}
