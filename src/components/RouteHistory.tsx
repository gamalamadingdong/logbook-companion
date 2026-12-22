import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { createLogEntry, LogEntryContext } from '../hooks/useLogState';

function createEntry() {
  let top = 0;
  return {
    log: createLogEntry(),
    readTop: () => top,
    recordTop: (offset: number) => { top = offset; },
  };
}

function createHistory(ownerId?: string) {
  const positions = new Map<string, ReturnType<typeof createEntry>>();
  return {
    ownerId,
    find: (key: string) => positions.get(key),
    remember(key: string, entry: ReturnType<typeof createEntry>) {
      positions.set(key, entry);
      if (positions.size > 50) positions.delete(positions.keys().next().value!);
    },
  };
}

export function RouteHistory({ children, ownerId }: { children: ReactNode; ownerId?: string }) {
  const { key, pathname, hash } = useLocation();
  const navigation = useNavigationType();
  const history = useMemo(() => createHistory(ownerId), [ownerId]);
  const previousPath = useRef(pathname);
  const entry = useMemo(() => history.find(key) ?? createEntry(), [history, key]);

  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useLayoutEffect(() => {
    const back = navigation === 'POP' && !!history.find(key);
    const changed = previousPath.current !== pathname;
    previousPath.current = pathname;
    history.remember(key, entry);

    const target = entry.readTop();
    let waiting = back && target > 0;
    let observer: ResizeObserver | MutationObserver | undefined;
    const stop = () => { waiting = false; observer?.disconnect(); };
    const restore = () => {
      window.scrollTo({ top: target, behavior: 'instant' });
      if (window.scrollY >= target - 1) stop();
    };
    if (waiting) {
      // The dashboard initially renders a skeleton. Restore as the real list acquires height.
      observer = new ResizeObserver(restore);
      // html, body and #root have fixed 100% heights. Only the content grows.
      observer.observe(document.getElementById('main-content') ?? document.querySelector('main') ?? document.body);
      restore();
    } else if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    } else if (changed || back) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      const main = document.getElementById('main-content') ?? document.querySelector('main');
      if (main && !document.querySelector('[aria-modal="true"]')) {
        const focus = (element: HTMLElement) => {
          element.tabIndex = -1;
          element.focus({ preventScroll: true });
        };
        const heading = main.querySelector<HTMLElement>('h1, h2');
        focus(heading ?? main);
        if (!heading) {
          observer = new MutationObserver(() => {
            if (document.activeElement !== main || document.querySelector('[aria-modal="true"]')) return stop();
            const loaded = main.querySelector<HTMLElement>('h1, h2');
            if (loaded) {
              stop();
              focus(loaded);
            }
          });
          observer.observe(main, { childList: true, subtree: true });
        }
      }
    }
    const record = () => { if (!waiting) entry.recordTop(window.scrollY); };
    const timeout = window.setTimeout(stop, 5000);
    window.addEventListener('scroll', record, { passive: true });
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    return () => {
      stop();
      window.clearTimeout(timeout);
      window.removeEventListener('scroll', record);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    };
  }, [key, pathname, hash, navigation, entry, history]);

  return <LogEntryContext.Provider value={entry.log}>{children}</LogEntryContext.Provider>;
}
