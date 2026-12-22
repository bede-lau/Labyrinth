// QA S1: the reader's Auto / Light / Dark choice survives a reload, and blocked storage never breaks the page.
import { THEME_STORAGE_KEY, restoreThemePreference, setThemePreference, storedThemePreference } from './theme';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

test('S1 choosing Dark or Light is stored, and Auto clears the stored choice', () => {
  setThemePreference('dark');
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  setThemePreference('light');
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  setThemePreference('system');
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
});

test('S1 a stored choice is put back on <html> at start-up (the reload case)', () => {
  localStorage.setItem(THEME_STORAGE_KEY, 'dark');
  expect(restoreThemePreference()).toBe('dark');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  localStorage.setItem(THEME_STORAGE_KEY, 'light');
  expect(restoreThemePreference()).toBe('light');
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
});

test('S1 nothing stored, or an unknown value, follows the system and leaves <html> alone', () => {
  expect(restoreThemePreference()).toBe('system');
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  for (const junk of ['DARK', 'blue', '', 'system']) {
    localStorage.setItem(THEME_STORAGE_KEY, junk);
    expect(storedThemePreference()).toBe('system');
    expect(restoreThemePreference()).toBe('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  }
});

test('S1 storage that throws (blocked, full, or not there) never breaks the switch: the theme still applies', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  expect(() => setThemePreference('dark')).not.toThrow();
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(storedThemePreference()).toBe('system');
  expect(() => restoreThemePreference()).not.toThrow();
  vi.restoreAllMocks();

  // Reading the property itself throws in some sandboxed frames.
  vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
  expect(() => setThemePreference('light')).not.toThrow();
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(storedThemePreference()).toBe('system');
});
