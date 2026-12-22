import { useState } from 'react';
import { Button, Input, Modal } from '../ui';
import { splitToWatts } from '../../utils/zones';

import { baselineSeconds, baselineTime } from '../../utils/baselineTime';

interface Props {
    value: string;
    onChange: (time: string) => void;
    disabled: boolean;
}

// Both entry modes edit the same draft. Only the total time is persisted.
export function BaselineInput({ value, onChange, disabled }: Props) {
    const [entry, setEntry] = useState<string | null>(null);
    const seconds = baselineSeconds(entry ?? '');
    const valid = seconds >= 80 && seconds <= 300;
    const total = baselineSeconds(value);
    const split = total / 4;
    return (
        <div className="space-y-1">
            <input aria-label="2k working baseline" value={value} disabled={disabled}
                placeholder="7:00" onChange={event => onChange(event.target.value)}
                className="min-h-11 w-full rounded-lg border border-border bg-surface-card px-2" />
            <div className="text-xs text-content-secondary">
                {split > 0 && Number.isFinite(split) && <p>{baselineTime(split)} /500m · {Math.round(splitToWatts(split))} W</p>}
                <button type="button" disabled={disabled} className="min-h-11 underline"
                    onClick={() => setEntry(split > 0 ? baselineTime(split) : '')}>Enter split</button>
                <Modal open={entry !== null} onClose={() => setEntry(null)} title="Set 2k baseline from split" placement="mobile-sheet">
                    <Input label="500m split" value={entry ?? ''} placeholder="1:45.0"
                        onChange={event => setEntry(event.target.value)} />
                    <p className="my-3 text-sm text-content-secondary" aria-live="polite">
                        {valid ? `2k time · ${baselineTime(seconds * 4)}` : 'Enter a split from 1:20 to 5:00.'}
                    </p>
                    <Button type="button" disabled={!valid} onClick={() => {
                        onChange(baselineTime(seconds * 4));
                        setEntry(null);
                    }}>Use this split</Button>
                </Modal>
            </div>
        </div>
    );
}
