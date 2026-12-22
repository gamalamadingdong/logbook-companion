import { Link } from 'react-router-dom';
import { Button, EmptyState } from './ui';

type Failure = 'missing' | 'offline' | 'access' | 'failed';

export function loadFailure(error: unknown): Failure {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    const { code, status, message } = (error ?? {}) as { code?: string; status?: number; message?: string };
    if (status === 401 || status === 403 || code === '42501' || code === 'PGRST301' || /jwt expired/i.test(message ?? '')) return 'access';
    if (status === 404 || code === 'PGRST116' || code === '22P02' || /not found/i.test(message ?? '')) return 'missing';
    return 'failed';
}

interface Props {
    item: string;
    failure?: Failure;
    retry: () => void;
    library?: boolean;
    comparisonId?: string;
}

export function LoadRecovery({ item, failure = 'missing', retry, library, comparisonId }: Props) {
    const messages = {
        offline: 'You’re offline. Reconnect and try again.',
        missing: 'Check the link or open another item. It may have been removed or shared with a different account.',
        access: 'Your session may have expired. Sign in with the account that has access.',
        failed: 'Something went wrong while loading. Please try again.',
    };
    return (
        <div role="alert">
            <EmptyState title={failure === 'missing' ? `${item} not found` : `Could not load ${item.toLowerCase()}`}
                description={messages[failure]}
                action={<div className="flex flex-wrap items-center justify-center gap-4">
                    {failure === 'access' && <Link to="/login" className="inline-flex min-h-11 items-center underline">Sign in</Link>}
                    {failure !== 'missing' && <Button className="min-h-11" onClick={retry}>Retry</Button>}
                    {comparisonId && <Link to={`/compare/${comparisonId}`} className="inline-flex min-h-11 items-center underline">Choose another workout</Link>}
                    <Link to={library ? '/library' : '/'} className="inline-flex min-h-11 items-center underline">
                        {library ? 'Browse library' : 'Back to log'}
                    </Link>
                </div>} />
        </div>
    );
}
