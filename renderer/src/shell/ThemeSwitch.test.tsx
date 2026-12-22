// QA S1: the header's theme switch shows and keeps the reader's choice across a reload.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { THEME_STORAGE_KEY, restoreThemePreference } from '../design';
import { ThemeSwitch } from './ThemeSwitch';

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

const choice = (name: string) => within(screen.getByRole('radiogroup', { name: 'Colour theme' })).getByRole('radio', { name });

test('S1 picking Dark, then "reloading" (restore at start-up + a fresh switch), still shows Dark', async () => {
  const user = userEvent.setup();
  const first = render(<ThemeSwitch />);
  expect(choice('Follow system theme')).toHaveAttribute('aria-checked', 'true');
  await user.click(choice('Dark'));
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  first.unmount();

  // A reload: a fresh document (no data-theme), then the shell's start-up restore, then a new switch.
  document.documentElement.removeAttribute('data-theme');
  restoreThemePreference();
  render(<ThemeSwitch />);
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(choice('Dark')).toHaveAttribute('aria-checked', 'true');
});

test('S1 going back to Auto forgets the forced theme for the next visit', async () => {
  const user = userEvent.setup();
  localStorage.setItem(THEME_STORAGE_KEY, 'light');
  restoreThemePreference();
  render(<ThemeSwitch />);
  expect(choice('Light')).toHaveAttribute('aria-checked', 'true');
  await user.click(choice('Follow system theme'));
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
});
