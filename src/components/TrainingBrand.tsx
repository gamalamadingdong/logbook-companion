const artwork = {
    horizontal: { name: 'training', width: 4455, height: 580 },
    stacked: { name: 'stacked', width: 2448, height: 994 },
    monogram: { name: 'RA', width: 604, height: 442 },
} as const;

interface TrainingBrandProps {
    variant?: keyof typeof artwork;
    className?: string;
    decorative?: boolean;
}

export function TrainingBrand({
    variant = 'horizontal',
    className,
    decorative = false,
}: TrainingBrandProps) {
    const { name, width, height } = artwork[variant];

    return (
        <span
            className={className}
            role={decorative ? undefined : 'img'}
            aria-label={decorative ? undefined : 'ReadyAll Training'}
            aria-hidden={decorative || undefined}
        >
            <img src={`/brand/${name}.svg`} alt="" width={width} height={height} className="h-auto w-full dark:hidden" />
            <img src={`/brand/${name}-dark.svg`} alt="" width={width} height={height} className="hidden h-auto w-full dark:block" />
        </span>
    );
}
