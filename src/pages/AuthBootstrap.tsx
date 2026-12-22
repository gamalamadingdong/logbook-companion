import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../services/supabase';

function normalizeInternalReturnTo(raw: string | null): string {
  if (!raw) return '/';

  if (raw.startsWith('/')) {
    if (raw.startsWith('/login') || raw.startsWith('/auth')) return '/';
    return raw;
  }

  try {
    const target = new URL(raw);
    if (target.origin === window.location.origin) {
      if (target.pathname.startsWith('/login') || target.pathname.startsWith('/auth')) return '/';
      return `${target.pathname}${target.search}${target.hash}`;
    }
  } catch {
    return '/';
  }

  return '/';
}

function parseHashTokens(): { accessToken: string | null; refreshToken: string | null } {
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
  const params = new URLSearchParams(hash);

  return {
    accessToken: params.get('access_token'),
    refreshToken: params.get('refresh_token'),
  };
}

function clearHashFromUrl() {
  const url = new URL(window.location.href);
  window.history.replaceState({}, '', `${url.pathname}${url.search}`);
}

type ConsumeSsoHandoffRow = {
  requested_return_to: string | null;
};

export const AuthBootstrap: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('Signing you in…');

  const ssoToken = searchParams.get('ssoToken');
  const fallbackReturnTo = useMemo(
    () => normalizeInternalReturnTo(searchParams.get('returnTo')),
    [searchParams]
  );

  useEffect(() => {
    let isMounted = true;

    const run = async () => {
            setErrorMessage(null);
      if (!ssoToken) {
        setErrorMessage('This sign-in link is incomplete. Open a new link from the app you started in, or sign in here.');
        return;
      }

      const { accessToken, refreshToken } = parseHashTokens();

      if (!accessToken || !refreshToken) {
        setErrorMessage('This link is missing sign-in information. Request a new link or sign in here.');
        return;
      }

      const { error: setSessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      clearHashFromUrl();

      if (setSessionError) {
        if (!isMounted) return;
        setErrorMessage('We couldn’t verify your session. Please sign in again.');
        return;
      }

      if (!isMounted) return;
      setStatusMessage('Checking your sign-in link…');

      const { data, error: consumeError } = await supabase.rpc('consume_sso_handoff', {
        p_token: ssoToken,
        p_expected_target: 'lc',
      });

      if (consumeError) {
        if (!isMounted) return;
        setErrorMessage('This link may have expired or already been used. Request a new link or sign in here.');
        return;
      }

      const rows = (data as ConsumeSsoHandoffRow[] | null) ?? [];
      const requestedReturnTo = normalizeInternalReturnTo(rows[0]?.requested_return_to ?? null);
      const target = requestedReturnTo !== '/' ? requestedReturnTo : fallbackReturnTo;

      window.location.assign(target);
    };

    void run().catch(() => {
            if (isMounted) setErrorMessage('We couldn’t connect. Check your connection and sign in again.');
        });

    return () => {
      isMounted = false;
    };
  }, [fallbackReturnTo, ssoToken]);

  return (
    <div className="min-h-screen bg-neutral-950 flex items-center justify-center px-6">
      <section className="w-full max-w-md rounded-xl border border-neutral-800 bg-neutral-900 p-6 text-white">
                <h1 className="text-2xl font-semibold text-content-primary">{errorMessage ? 'Sign-in link unavailable' : 'ReadyAll Training'}</h1>
                {errorMessage ? (
                    <div role="alert" className="mt-4 text-sm text-content-secondary">
                        <p>{errorMessage}</p>
                        <a href="/login" className="action-primary mt-4 inline-flex min-h-11 items-center rounded-lg px-4 font-medium">Sign in</a>
                    </div>
                ) : <p role="status" className="mt-2 text-sm text-content-secondary">{statusMessage}</p>}
      </section>
    </div>
  );
};
