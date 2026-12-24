import { useEffect, useState } from 'react';
import { DEFAULT_ROUTE, hrefFor, parseHash, type RouteId } from './routes';

/**
 * The current view from `location.hash`. An empty or unknown hash is normalised to the default
 * route with replaceState (no extra history entry), so the URL always names the visible view; a trailing slash is
 * dropped the same way (`#/locate/` -> `#/locate`).
 */
export function useHashRoute(): RouteId {
  const [route, setRoute] = useState<RouteId>(() => parseHash(location.hash) ?? DEFAULT_ROUTE);
  useEffect(() => {
    const sync = () => {
      const parsed = parseHash(location.hash);
      // Unknown -> the default view; a variant of a known one (`#/locate/`) -> its canonical hash. replaceState fires no
      // hashchange, so this does not loop.
      const canonical = hrefFor(parsed ?? DEFAULT_ROUTE);
      if (location.hash !== canonical) history.replaceState(null, '', canonical);
      setRoute(parsed ?? DEFAULT_ROUTE);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return route;
}
