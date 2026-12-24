// A closed section that builds its content only once it is opened (the experts' details hold charts and live tables).
import { useState, type ReactNode } from 'react';

export function Fold({ title, className = '', children, testId }: { title: ReactNode; className?: string; children: ReactNode; testId?: string }) {
  const [open, setOpen] = useState(false);
  return <details className={`geo-fold ${className}`.trim()} data-testid={testId} open={open} onToggle={(e) => {
    // A fold inside this one bubbles its own toggle here in React.
    if (e.target === e.currentTarget) setOpen(e.currentTarget.open);
  }}>
    <summary>{title}</summary>
    {open && <div className="geo-fold__body">{children}</div>}
  </details>;
}
