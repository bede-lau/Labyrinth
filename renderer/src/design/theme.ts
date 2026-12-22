import { useSyncExternalStore } from 'react';
import { themes, type ThemeName, type ThemeTokens } from './tokens';

export type ThemePreference = ThemeName | 'system';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * The theme actually in effect: `<html data-theme>` wins, otherwise the OS preference.
 * Mirrors the selectors in tokens.css exactly, so Plotly/Three match the CSS.
 */
export function resolveTheme(doc: Document | undefined = globalThis.document): ThemeName {
  const forced = doc?.documentElement.getAttribute('data-theme');
  if (forced === 'light' || forced === 'dark') return forced;
  const mq = typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(DARK_QUERY) : null;
  return mq?.matches ? 'dark' : 'light';
}

/** Where the reader's theme choice is kept between visits (`localStorage`). */
export const THEME_STORAGE_KEY = 'labyrinth.theme';

/** `localStorage`, or null where it is blocked (private mode, sandboxed frame): reading the property can throw. */
function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function applyTheme(pref: ThemePreference, doc: Document): void {
  if (pref === 'system') doc.documentElement.removeAttribute('data-theme');
  else doc.documentElement.setAttribute('data-theme', pref);
}

/**
 * Force a theme (`light` / `dark`) or follow the OS (`system`). The choice is remembered across reloads; where storage
 * is unavailable it still applies to this page.
 */
export function setThemePreference(pref: ThemePreference, doc: Document = document): void {
  applyTheme(pref, doc);
  try {
    const s = storage();
    if (pref === 'system') s?.removeItem(THEME_STORAGE_KEY);
    else s?.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Storage full or blocked: the theme still applies until the page is reloaded.
  }
}

/** The remembered choice: `light` or `dark`, otherwise `system` (nothing stored, an unknown value, or no storage). */
export function storedThemePreference(): ThemePreference {
  try {
    const v = storage()?.getItem(THEME_STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

/** Apply the remembered choice to `<html>`. The shell calls it once at start-up, before the first render. */
export function restoreThemePreference(doc: Document = document): ThemePreference {
  const pref = storedThemePreference();
  if (pref !== 'system') applyTheme(pref, doc);
  return pref;
}

function subscribe(onChange: () => void): () => void {
  const mq = typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(DARK_QUERY) : null;
  mq?.addEventListener?.('change', onChange);
  const mo =
    typeof MutationObserver === 'function' && typeof document !== 'undefined'
      ? new MutationObserver(onChange)
      : null;
  mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => {
    mq?.removeEventListener?.('change', onChange);
    mo?.disconnect();
  };
}

/** React hook: the resolved theme name, re-rendering when the OS or `data-theme` changes. */
export function useResolvedTheme(): ThemeName {
  return useSyncExternalStore(subscribe, () => resolveTheme(), () => 'light');
}

/** React hook: the token object for the resolved theme (for Plotly / Three). */
export function useThemeTokens(): ThemeTokens {
  return themes[useResolvedTheme()];
}
