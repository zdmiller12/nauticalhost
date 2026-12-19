import { compendiumHref, photoHref } from '../lib/compendium-routes';
import { filterPhotos, isFiltered, parseBrowseState, type NavPhoto } from '../lib/photo-browse';
import { sortPhotos } from '../lib/photo-sort';

// The page is prerendered with one nav per sort key (only the default
// visible). Show the one matching the state the visitor arrived with, so
// prev/next walk the same sequence the grid showed them.
const state = parseBrowseState(new URLSearchParams(window.location.search));
const navs = Array.from(document.querySelectorAll<HTMLElement>('[data-sort-nav]'));
for (const nav of navs) nav.hidden = nav.dataset.sortNav !== state.sort;
const activeNav = navs.find((nav) => !nav.hidden);

// Filter combinations cannot be prerendered, so when one is present the
// neighbors are recomputed here from the shipped summaries. The prerendered
// links stay untouched otherwise — and stay the whole story with JS off.
const dataEl = document.getElementById('photo-data');
if (activeNav && dataEl && isFiltered(state.filter)) {
  const photos: NavPhoto[] = JSON.parse(dataEl.textContent || '[]');
  const ordered = sortPhotos(filterPhotos(photos, state.filter), state.sort);
  const slug = activeNav.dataset.navSlug!;
  const index = ordered.findIndex((photo) => photo.slug === slug);
  // A hand-edited URL can filter out the photo being viewed; leave the
  // prerendered nav rather than render a position inside a set it is not in.
  if (index !== -1) {
    const setDirection = (rel: 'next' | 'prev', neighbor: NavPhoto | undefined): void => {
      const link = activeNav.querySelector<HTMLAnchorElement>(`[data-nav-link="${rel}"]`)!;
      const disabled = activeNav.querySelector<HTMLElement>(`[data-nav-disabled="${rel}"]`)!;
      link.hidden = !neighbor;
      disabled.hidden = !!neighbor;
      if (neighbor) {
        link.setAttribute('href', photoHref(neighbor.slug, state));
        link.setAttribute('title', neighbor.title);
      } else {
        // Neutralize the stale prerendered href rather than just hiding the
        // anchor: a hidden <a> is still clickable via .click(), so a stale
        // href would let the arrow-key handler navigate to a photo the
        // filter excludes.
        link.setAttribute('href', '#');
        link.removeAttribute('title');
      }
    };
    setDirection('prev', ordered[index - 1]);
    setDirection('next', ordered[index + 1]);
    activeNav.querySelector('[data-nav-count]')!.textContent = `${index + 1} of ${ordered.length}`;
    activeNav.querySelector('[data-nav-back]')!.setAttribute('href', compendiumHref(state, slug));
  }
}

const REL_BY_KEY: Record<string, string> = { ArrowLeft: 'prev', ArrowRight: 'next' };

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, select, textarea'));
}

document.addEventListener('keydown', (event) => {
  const rel = REL_BY_KEY[event.key];
  // defaultPrevented: the expanded photo viewer claims the arrow keys for panning.
  if (!rel || !activeNav || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (isTyping(event.target)) return;
  // :not([hidden]) matters: a hidden <a> still performs its default action
  // (navigation) when .click()'d, so without this an end-of-sequence
  // boundary or a filtered-out neighbor would still be reachable by arrow key.
  activeNav.querySelector<HTMLAnchorElement>(`a[rel="${rel}"]:not([hidden])`)?.click();
});
