import { useEffect, useState } from 'react';

/** Tailwind's md breakpoint as a media query. */
export const MD_UP = '(min-width: 768px)';

/** Tailwind's lg breakpoint as a media query. */
export const LG_UP = '(min-width: 1024px)';

/**
 * Whether a CSS media query matches, updated when it starts or stops matching.
 * @param query - the media query, such as {@link LG_UP}
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const list = window.matchMedia(query);

    /**
     * Take the current state of the query.
     */
    const update = (): void => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return (): void => list.removeEventListener('change', update);
  }, [query]);

  return matches;
}
