import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { GeometryView } from '../features/geometry/GeometryView';
import { ForecastView } from '../features/forecast/ForecastView';
import { SpatialView } from '../features/spatial/SpatialView';
import { LiveView } from '../features/live-gx/LiveView';
import { ViewActive } from '../lib/viewActive';
import { useLiveStatus } from '../lib/liveStatus';
import { restoreThemePreference } from '../design';
import { ViewErrorBoundary } from './ArtifactGate';
import { HeaderBoundary } from './Boundary';
import { ModeAlert } from './ModeIndicator';
import { Nav } from './Nav';
import { routeDef, type RouteId } from './routes';
import { ThemeSwitch } from './ThemeSwitch';
import { useHashRoute } from './useHashRoute';
import './shell.css';

// The reader's Auto / Light / Dark choice survives a reload: applied once, before the first render.
restoreThemePreference();

const VIEWS: Record<RouteId, ComponentType> = {
  locate: GeometryView,
  // The shell's session alert already announces a billing danger, so the live panel does not repeat it aloud.
  advance: () => <LiveView shellAnnouncesDanger />,
  forecast: ForecastView,
  spatial: SpatialView,
};

/** What the app is for, in one line a newcomer can read (hidden only on the narrowest phones). */
export const TAGLINE = "Keeping a fusion machine's walls from overheating";

function Wordmark() {
  return <p className="shell-wordmark">
    <img alt="" src="/labyrinth-mark.png" width="44" height="44" />
    <span className="shell-wordmark__text">
      <span className="shell-wordmark__name">Labyrinth</span>{' '}
      <span className="shell-tagline">{TAGLINE}</span>
    </span>
  </p>;
}

export interface AppProps {
  /** Live-status poll interval (ms). */
  pollMs?: number;
}

export function App({ pollMs = 2000 }: AppProps) {
  const route = useHashRoute();
  // The shared store (lib/liveStatus.ts): the views that call useLiveStatus read this same state.
  const live = useLiveStatus(pollMs);
  const def = routeDef(route);
  const [visited, setVisited] = useState<RouteId[]>([route]);
  if (!visited.includes(route)) setVisited([...visited, route]);
  const scrollPositions = useRef<Partial<Record<RouteId, number>>>({});
  useLayoutEffect(() => {
    const y = scrollPositions.current[route] ?? 0;
    if (window.scrollY !== y) window.scrollTo({top: y, behavior: 'instant'});
    const remember = () => { scrollPositions.current[route] = window.scrollY; };
    window.addEventListener('scroll', remember, {passive: true});
    return () => window.removeEventListener('scroll', remember);
  }, [route]);
  const mainRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const shownRoute = useRef(route);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    document.title = `${def.label} · Labyrinth`;
  }, [def.label]);

  // A route change is announced, and focus follows it to the view unless the keyboard is in the nav
  // (there focus stays in the nav). Nothing on first load.
  useEffect(() => {
    if (shownRoute.current === route) return;
    shownRoute.current = route;
    setAnnouncement(`${routeDef(route).label} view`);
    if (!navRef.current?.contains(document.activeElement)) mainRef.current?.focus({ preventScroll: true });
  }, [route]);

  return (
    <div className="shell">
      <a className="shell-skip" href="#main" onClick={(e) => {
        // Hash routing owns location.hash; move focus without changing the route.
        e.preventDefault();
        document.getElementById('main')?.focus();
      }}>
        Skip to content
      </a>
      <header className="shell-header">
        <Wordmark />
        <Nav ref={navRef} route={route} live={live} />
        <ThemeSwitch />
      </header>
      <HeaderBoundary what="live-session alert" resetKey={live}>
        <ModeAlert state={live} />
      </HeaderBoundary>
      <div className="lab-visually-hidden" aria-live="polite" aria-atomic="true" data-testid="route-announcer">
        {announcement}
      </div>
      <main ref={mainRef} id="main" className="shell-main" tabIndex={-1} aria-label={def.label}>
        <h1 className="lab-visually-hidden">{def.label}</h1>
        {visited.map(id => {
          const active = id === route;
          const tab = routeDef(id);
          const View = VIEWS[id];
          return (
            <div key={id} hidden={!active}>
              <ViewActive.Provider value={active}>
                <ViewErrorBoundary view={tab.label} files={tab.files}>
                  <View />
                </ViewErrorBoundary>
              </ViewActive.Provider>
            </div>
          );
        })}
      </main>
    </div>
  );
}
