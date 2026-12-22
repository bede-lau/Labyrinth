import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import './components.css';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Accessible name when `label` is not plain text. */
  ariaLabel?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  /** Accessible name of the group ("Field line", "Window"). Required. */
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
  /** id(s) of the text that explains the group (for example why it is locked), set as aria-describedby on the radiogroup. */
  describedBy?: string;
}

/**
 * Single choice among 2–5 peers (bean | triangular, 200–300 | 300–400).
 * WAI-ARIA radio group: one tab stop; ←/→ (and ↑/↓) move and select, Home/End jump; disabled options are skipped.
 * Every option disabled (a choice locked while something runs): the options stay natively disabled and the group itself
 * becomes the tab stop (aria-disabled, aria-activedescendant on the option in force, aria-describedby from `describedBy`),
 * so a keyboard user still reaches it and hears what is in force and why; keys and clicks change nothing.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
  className,
  describedBy,
}: SegmentedControlProps<T>) {
  const idBase = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const selectedIndex = options.findIndex((o) => o.value === value);
  // The tab stop is the selected option, or the first enabled one if nothing valid is selected.
  const tabStop = selectedIndex >= 0 && !options[selectedIndex]?.disabled ? selectedIndex : (enabled[0] ?? -1);
  // Fully locked: no option can take focus, so the group does (one tab stop either way).
  const locked = options.length > 0 && enabled.length === 0;
  const optId = (i: number) => `${idBase}-opt-${i}`;

  const move = (to: number) => {
    const opt = options[to];
    if (!opt || opt.disabled) return;
    refs.current[to]?.focus();
    if (opt.value !== value) onChange(opt.value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const pos = enabled.indexOf(index);
    let next: number | undefined;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = enabled[(pos + 1) % enabled.length];
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = enabled[(pos - 1 + enabled.length) % enabled.length];
        break;
      case 'Home':
        next = enabled[0];
        break;
      case 'End':
        next = enabled[enabled.length - 1];
        break;
      default:
        return;
    }
    e.preventDefault();
    if (next !== undefined) move(next);
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-describedby={describedBy}
      aria-disabled={locked || undefined}
      aria-activedescendant={locked && selectedIndex >= 0 ? optId(selectedIndex) : undefined}
      tabIndex={locked ? 0 : undefined}
      data-locked={locked || undefined}
      className={['lab-seg', `lab-seg--${size}`, className].filter(Boolean).join(' ')}
    >
      {options.map((o, i) => {
        const checked = o.value === value;
        return (
          <button
            key={o.value}
            id={optId(i)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={o.ariaLabel}
            disabled={o.disabled}
            tabIndex={i === tabStop ? 0 : -1}
            className="lab-seg__opt"
            onClick={() => !o.disabled && onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
