// The header's navigation (D-066): the W7-X Model link and a "Research" disclosure that holds the other pages and the
// W7-X photo.
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { Icon } from '../design';
import type { LiveState } from '../lib/liveStatus';
import { MODEL_HINT, ROUTES, hrefFor, routeDef, routeNote, type RouteId } from './routes';

const HOME = routeDef('locate');
const RESEARCH = ROUTES.filter((r) => r.id !== HOME.id);

export interface NavProps {
  ref?: Ref<HTMLElement>;
  route: RouteId;
  live: LiveState;
}

export function Nav({ ref, route, live }: NavProps) {
  const photo = useRef<HTMLDialogElement>(null);
  return (
    <nav ref={ref} className="shell-nav" aria-label="Views">
      <a className="shell-nav__item" href={hrefFor(HOME.id)} aria-current={route === HOME.id ? 'page' : undefined} title={MODEL_HINT}>
        <span className="shell-nav__label">{HOME.label}</span>{' '}
        <span className="shell-nav__note">{HOME.note}</span>
      </a>
      <ResearchMenu route={route} live={live} onPhoto={() => photo.current?.showModal()} />
      {/* Outside the menu, so closing the menu does not take the photo away. */}
      <dialog ref={photo} className="shell-photo" aria-label="Wendelstein 7-X photograph"
        onClick={(e) => { if (e.target === photo.current) photo.current.close(); }}>
        <figure>
          <figcaption>
            <strong>Wendelstein 7-X</strong>
            <button type="button" aria-label="Close" onClick={() => photo.current?.close()}><Icon name="cross" size={16} /></button>
          </figcaption>
          <img src={import.meta.env.BASE_URL + 'w7x-assembly.jpg'} width="1234" height="816" loading="lazy"
            alt="Wendelstein 7-X during assembly, with exposed copper coils, vessel ports and support frames" />
        </figure>
      </dialog>
    </nav>
  );
}

function ResearchMenu({ route, live, onPhoto }: { route: RouteId; live: LiveState; onPhoto: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = RESEARCH.find((r) => r.id === route);

  // Any change of page closes the menu, also Back and a typed address.
  useEffect(() => setOpen(false), [route]);

  /** Close and keep the keyboard in the nav: the item that had focus is about to disappear. */
  const closeToButton = () => {
    button.current?.focus();
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault(); // the open menu is on top: the expanded 3D view under it keeps its size
      closeToButton();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    window.addEventListener('keydown', escape, true); // before the page's own Escape handlers
    return () => {
      window.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  return (
    <div ref={root} className="shell-research">
      <button ref={button} type="button" className="shell-nav__item" aria-expanded={open} aria-controls={id}
        data-current={current !== undefined} onClick={() => setOpen((o) => !o)}>
        <span className="shell-nav__label">
          Research
          <svg className="shell-nav__chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m2 4 4 4 4-4" /></svg>
        </span>
        {current && <>{' '}<span className="shell-nav__note">{current.label}</span></>}
      </button>
      <ul id={id} className="shell-research__menu" hidden={!open}>
        {RESEARCH.map((r) => (
          <li key={r.id}>
            <a className="shell-research__item" href={hrefFor(r.id)} aria-current={r.id === route ? 'page' : undefined} onClick={closeToButton}>
              <span className="shell-nav__label">{r.label}</span>{' '}
              <span className="shell-nav__note">{routeNote(r, live)}</span>
            </a>
          </li>
        ))}
        <li>
          <button type="button" className="shell-research__item" aria-haspopup="dialog" onClick={() => { closeToButton(); onPhoto(); }}>
            <span className="shell-nav__label">W7-X photo</span>{' '}
            <span className="shell-nav__note">the real machine being built</span>
          </button>
        </li>
      </ul>
    </div>
  );
}
