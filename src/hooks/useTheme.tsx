import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './useAuth';
import type { UserProfile } from '../services/supabase';

import {
    applyTheme, getStoredTheme, isThemePreference, storeTheme, SYSTEM_DARK_QUERY,
    type ResolvedTheme, type ThemePreference,
} from '../utils/themePreference';

export type { ResolvedTheme, ThemePreference } from '../utils/themePreference';

interface ThemeContextValue {
    themePreference: ThemePreference;
    resolvedTheme: ResolvedTheme;
    setThemePreference: (theme: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getProfileTheme(profile: UserProfile | null): ThemePreference | null {
    const preference = profile?.preferences?.theme;
    return isThemePreference(preference) ? preference : null;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { profile } = useAuth();
    const [themePreference, setThemePreference] = useState<ThemePreference>(getStoredTheme);
    const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => document.documentElement.classList.contains('dark') ? 'dark' : 'light');

    useEffect(() => {
        const profileTheme = getProfileTheme(profile);
        if (profileTheme) setThemePreference(profileTheme);
    }, [profile]);

    useEffect(() => {
        const updateResolvedTheme = () => setResolvedTheme(applyTheme(themePreference));
        updateResolvedTheme();
        storeTheme(themePreference);

        if (themePreference === 'system') {
            const mediaQuery = window.matchMedia(SYSTEM_DARK_QUERY);
            mediaQuery.addEventListener('change', updateResolvedTheme);
            return () => mediaQuery.removeEventListener('change', updateResolvedTheme);
        }
    }, [themePreference]);

    const value = useMemo(
        () => ({ themePreference, resolvedTheme, setThemePreference }),
        [themePreference, resolvedTheme]
    );

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error('useTheme must be used within ThemeProvider');
    }
    return context;
};
