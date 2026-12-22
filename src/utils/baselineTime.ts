export function baselineSeconds(value: string) {
    const match = /^(?:(\d+):([0-5]\d)|(\d+))(?:\.(\d+))?$/.exec(value.trim());
    if (!match) return NaN;
    return Number(match[1] ?? 0) * 60 + Number(match[2] ?? match[3]) + Number('0.' + (match[4] ?? '0'));
}

export function baselineTime(seconds: number) {
    const tenths = Math.round(seconds * 10);
    return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}
