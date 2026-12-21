export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'logbook_theme_preference';
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

export const isThemePreference = (value: unknown): value is ThemePreference => (
    value === 'dark' || value === 'light' || value === 'system'
);

export function getStoredTheme(): ThemePreference {
    try {
        const preference = window.localStorage.getItem(THEME_STORAGE_KEY);
        return isThemePreference(preference) ? preference : 'light';
    } catch {
        return 'light';
    }
}

export function storeTheme(preference: ThemePreference) {
    try {
        window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
        // The selection still applies for this page when storage is unavailable.
    }
}

export function applyTheme(preference: ThemePreference): ResolvedTheme {
    const resolved = preference === 'system'
        ? (window.matchMedia(SYSTEM_DARK_QUERY).matches ? 'dark' : 'light')
        : preference;
    const root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    root.classList.toggle('light', resolved === 'light');
    root.style.colorScheme = resolved;
    return resolved;
}
