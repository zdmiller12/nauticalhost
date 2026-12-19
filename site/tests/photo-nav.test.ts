// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// photo-nav.ts attaches its keydown listener to `document` at module scope,
// and `loadModule` deliberately re-imports it fresh per test via
// vi.resetModules(). Without this cleanup, every prior test's listener (with
// its own closed-over, by-then-detached `activeNav`) stays attached and
// fires too — harmless for tests that replace `.click()` with a spy, but it
// would let a stale listener perform a *real* navigation during the tests
// below that dispatch a genuine keydown and assert on `window.location`.
const realAddEventListener = document.addEventListener.bind(document);
let keydownHandlers: EventListenerOrEventListenerObject[] = [];

beforeEach(() => {
  keydownHandlers = [];
  document.addEventListener = ((
    type: string,
    handler: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (type === 'keydown') keydownHandlers.push(handler);
    return realAddEventListener(type, handler, options);
  }) as typeof document.addEventListener;
});

afterEach(() => {
  for (const handler of keydownHandlers) document.removeEventListener('keydown', handler as EventListener);
  document.addEventListener = realAddEventListener;
});

// Mirrors PhotoNav.astro's real shape: both the anchor and the disabled span
// are always rendered per direction, with exactly one of the pair hidden.
function renderNavs(): void {
  document.body.innerHTML = `
    <nav data-sort-nav="date">
      <a rel="prev" href="/compendium/photos/newer">Previous</a>
      <span hidden>Previous</span>
      <a rel="next" href="/compendium/photos/older">Next</a>
      <span hidden>Next</span>
    </nav>
    <nav data-sort-nav="tier" hidden>
      <a rel="prev" hidden href="#">Previous</a>
      <span>Previous</span>
      <a rel="next" href="/compendium/photos/worse?sort=tier">Next</a>
      <span hidden>Next</span>
    </nav>
    <input id="search" />
  `;
}

async function loadModule(search = ''): Promise<void> {
  window.history.replaceState(null, '', `/compendium/photos/x${search}`);
  vi.resetModules();
  await import('../src/scripts/photo-nav');
}

const nav = (key: string) => document.querySelector<HTMLElement>(`[data-sort-nav="${key}"]`)!;

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...init });
  target.dispatchEvent(event);
  return event;
}

function spyOnLinks(): Record<string, ReturnType<typeof vi.fn>> {
  const clicks: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[rel]')) {
    const spy = vi.fn();
    link.click = spy;
    clicks[`${link.closest('nav')!.dataset.sortNav}:${link.rel}`] = spy;
  }
  return clicks;
}

describe('photo-nav', () => {
  beforeEach(renderNavs);

  it('shows the nav for the default sort when there is no ?sort=', async () => {
    await loadModule();
    expect(nav('date').hidden).toBe(false);
    expect(nav('tier').hidden).toBe(true);
  });

  it('shows the nav matching ?sort=', async () => {
    await loadModule('?sort=tier');
    expect(nav('date').hidden).toBe(true);
    expect(nav('tier').hidden).toBe(false);
  });

  it('follows prev/next with the arrow keys in the active order', async () => {
    const clicks = spyOnLinks();
    await loadModule();
    press('ArrowLeft');
    press('ArrowRight');
    expect(clicks['date:prev']).toHaveBeenCalledOnce();
    expect(clicks['date:next']).toHaveBeenCalledOnce();
    expect(clicks['tier:next']).not.toHaveBeenCalled();
  });

  it('does nothing at the end of the sequence', async () => {
    const clicks = spyOnLinks();
    await loadModule('?sort=tier');
    expect(() => press('ArrowLeft')).not.toThrow();
    press('ArrowRight');
    expect(clicks['tier:next']).toHaveBeenCalledOnce();
  });

  it('ignores other keys, modified arrows, typing, and keys already claimed', async () => {
    const clicks = spyOnLinks();
    await loadModule();

    press('Enter');
    press('ArrowRight', { altKey: true });
    press('ArrowRight', { ctrlKey: true });
    press('ArrowRight', { metaKey: true });
    press('ArrowRight', { shiftKey: true });
    press('ArrowRight', {}, document.getElementById('search')!);

    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    document.body.appendChild(editable);
    press('ArrowRight', {}, editable);

    const claimed = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowRight' });
    claimed.preventDefault();
    document.body.dispatchEvent(claimed);

    press('ArrowRight', {}, document); // a non-element target (focus on the document itself)
    expect(clicks['date:next']).toHaveBeenCalledOnce(); // only that last, plain press
  });

  it('does nothing when the page has no nav', async () => {
    document.body.innerHTML = '';
    await loadModule();
    expect(() => press('ArrowRight')).not.toThrow();
  });

  it('does not navigate when the arrow key targets a hidden boundary anchor', async () => {
    // A click-spy test (above) can't catch this: replacing .click() hides the
    // real defect, which is that a hidden <a> still navigates when .click()'d.
    await loadModule('?sort=tier');
    const before = window.location.href;
    press('ArrowLeft');
    expect(window.location.href).toBe(before);
  });
});

const navPhotos = [
  { datetime: '2026-06-01T00:00:00.000Z', slug: 'a', tier: 'S', title: 'A' },
  { datetime: '2026-06-15T00:00:00.000Z', slug: 'b', tier: 'C', title: 'B' },
  { datetime: '2026-05-20T00:00:00.000Z', slug: 'c', tier: 'B', title: 'C' },
];

// One nav per sort key, prerendered the way PhotoNav.astro does, viewing 'a'.
// The slug comes from data-nav-slug, not the URL, so loadModule's '/photos/x'
// path is irrelevant here.
function renderHookedNavs(): void {
  document.body.innerHTML = `
    <script type="application/json" id="photo-data">${JSON.stringify(navPhotos)}</script>
    <nav data-sort-nav="date" data-nav-slug="a">
      <a data-nav-back href="/compendium#photo-a">Compendium</a>
      <a data-nav-link="prev" rel="prev" href="/compendium/photos/b">Previous</a>
      <span data-nav-disabled="prev" hidden>Previous</span>
      <span data-nav-count>2 of 3</span>
      <a data-nav-link="next" rel="next" href="/compendium/photos/c">Next</a>
      <span data-nav-disabled="next" hidden>Next</span>
    </nav>
    <nav data-sort-nav="tier" data-nav-slug="a" hidden>
      <a data-nav-back href="/compendium?sort=tier#photo-a">Compendium</a>
      <a data-nav-link="prev" rel="prev" hidden href="#">Previous</a>
      <span data-nav-disabled="prev">Previous</span>
      <span data-nav-count>1 of 3</span>
      <a data-nav-link="next" rel="next" href="/compendium/photos/c?sort=tier">Next</a>
      <span data-nav-disabled="next" hidden>Next</span>
    </nav>
  `;
}

const liveNav = (): HTMLElement =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-sort-nav]')).find((n) => !n.hidden)!;
const navLink = (rel: string): HTMLAnchorElement =>
  liveNav().querySelector(`[data-nav-link="${rel}"]`) as HTMLAnchorElement;
const navDisabled = (rel: string): HTMLElement =>
  liveNav().querySelector(`[data-nav-disabled="${rel}"]`) as HTMLElement;
const navCount = (): string => liveNav().querySelector('[data-nav-count]')!.textContent!;

describe('photo-nav filtering', () => {
  beforeEach(renderHookedNavs);

  it('leaves the prerendered nav alone when no filter is present', async () => {
    await loadModule('?sort=tier');

    expect(liveNav().dataset.sortNav).toBe('tier');
    expect(navLink('next').getAttribute('href')).toBe('/compendium/photos/c?sort=tier');
    expect(navCount()).toBe('1 of 3');
  });

  it('recomputes neighbors and the counter against the filtered set', async () => {
    // Tiers S and B only -> a (Jun 1) and c (May 20); newest first is a, then c.
    await loadModule('?tiers=S,B');

    expect(navLink('prev').hidden).toBe(true);
    expect(navDisabled('prev').hidden).toBe(false);
    expect(navLink('next').hidden).toBe(false);
    expect(navLink('next').getAttribute('href')).toBe('/compendium/photos/c?tiers=S,B');
    expect(navLink('next').getAttribute('title')).toBe('C');
    expect(navCount()).toBe('1 of 2');
  });

  it('carries the filter into the back link', async () => {
    await loadModule('?tiers=S,B');

    expect(liveNav().querySelector('[data-nav-back]')!.getAttribute('href')).toBe(
      '/compendium?tiers=S,B#photo-a',
    );
  });

  it('hides the next link at the filtered end of the sequence', async () => {
    // Tiers B and C only -> b, then c; 'a' is filtered out, so fall through to
    // the next case. Here view 'c' instead by retargeting the navs.
    for (const nav of document.querySelectorAll<HTMLElement>('[data-sort-nav]')) {
      nav.dataset.navSlug = 'c';
    }
    await loadModule('?tiers=B,C');

    expect(navLink('prev').hidden).toBe(false);
    expect(navLink('prev').getAttribute('href')).toBe('/compendium/photos/b?tiers=B,C');
    expect(navLink('next').hidden).toBe(true);
    expect(navDisabled('next').hidden).toBe(false);
    expect(navCount()).toBe('2 of 2');
  });

  it('falls back to the prerendered nav when the photo is outside the filter', async () => {
    await loadModule('?tiers=C');

    expect(navLink('next').getAttribute('href')).toBe('/compendium/photos/c');
    expect(navCount()).toBe('2 of 3');
  });

  it('does not navigate past the filtered boundary via arrow key', async () => {
    // Tiers S and B only -> [a, c]; 'a' has no previous in the filtered set.
    await loadModule('?tiers=S,B');
    const before = window.location.href;

    press('ArrowLeft');

    expect(window.location.href).toBe(before);
    expect(navLink('prev').getAttribute('href')).not.toBe('/compendium/photos/b');
  });

  it('does nothing when the page ships no photo data', async () => {
    document.getElementById('photo-data')!.remove();
    await expect(loadModule('?tiers=S')).resolves.toBeUndefined();
  });

  it('treats missing photo-data text as an empty photo list', async () => {
    document.getElementById('photo-data')!.textContent = '';
    await loadModule('?tiers=S');

    // No photo matches, so the viewed slug is not in the set and the
    // prerendered nav stands.
    expect(navCount()).toBe('2 of 3');
  });
});
