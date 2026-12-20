import { initBalanceAccounts } from './widget-balance-accounts';
import { initDefinicon } from './widget-definicon';
import { initFindYourFraction } from './widget-find-your-fraction';

/**
 * Entry point for the Widgets space: panel switching, then one init call per
 * widget. Each widget's own module guards on its markup, so this runs happily
 * on a page that has the cards but not every panel.
 */

const cards = document.querySelectorAll<HTMLButtonElement>('[data-widget-card]');
const panels = document.querySelectorAll<HTMLElement>('[data-widget-panel]');
// Paired by markup: widgets.astro only ever renders the toggle alongside the
// list it controls, so they are present or absent together.
const sidebar = (() => {
  const toggle = document.querySelector<HTMLButtonElement>('[data-widget-sidebar-toggle]');
  const list = document.getElementById('widget-list');
  return toggle && list ? { toggle, list } : null;
})();
/*
  Two different questions, so two different widths.

  Should the list be open on arrival? Only a phone is too cramped to show the
  list and a widget at once, so only a phone arrives with it put away.

  Should picking a widget put the list away? That depends on where the list
  is. Out in the page margin it costs the widget nothing, so it stays open.
  Nested above the panel it pushes the widget down the page, so choosing one
  should tuck the list away and bring the choice into view.
*/
const isPhone = (): boolean => !window.matchMedia('(min-width: 768px)').matches;

/** Mirrors `--breakpoint-gutter` in `global.css`; a test pins the two together. */
export const GUTTER_QUERY = '(min-width: 1216px)';
const listInMargin = (): boolean => window.matchMedia(GUTTER_QUERY).matches;

const setSidebarExpanded = (bar: NonNullable<typeof sidebar>, expanded: boolean): void => {
  bar.list.hidden = !expanded;
  bar.toggle.setAttribute('aria-expanded', String(expanded));
};

const selectWidget = (id: string): void => {
  for (const panel of panels) panel.hidden = panel.dataset.widgetPanel !== id;
  for (const card of cards) {
    card.setAttribute('aria-current', String(card.dataset.widgetCard === id));
  }
  if (sidebar && !listInMargin()) setSidebarExpanded(sidebar, false);
};

for (const card of cards) {
  card.addEventListener('click', () => selectWidget(card.dataset.widgetCard!));
}

if (sidebar) {
  sidebar.toggle.addEventListener('click', () => setSidebarExpanded(sidebar, sidebar.list.hidden));
  setSidebarExpanded(sidebar, !isPhone());
}

// Help popovers wire themselves from `HelpTip.astro`, so there is nothing to
// initialise here.
initBalanceAccounts();
initDefinicon();
initFindYourFraction();
