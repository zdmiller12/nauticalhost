import { initHelpTips } from '../lib/help-tip';
import { initBalanceAccounts } from './widget-balance-accounts';
import { initDefineLogo } from './widget-define-logo';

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
const isDesktop = (): boolean => window.matchMedia('(min-width: 768px)').matches;

const setSidebarExpanded = (bar: NonNullable<typeof sidebar>, expanded: boolean): void => {
  bar.list.hidden = !expanded;
  bar.toggle.setAttribute('aria-expanded', String(expanded));
};

const selectWidget = (id: string): void => {
  for (const panel of panels) panel.hidden = panel.dataset.widgetPanel !== id;
  for (const card of cards) {
    card.setAttribute('aria-current', String(card.dataset.widgetCard === id));
  }
  // The list only needs to stay open on desktop; on a phone, picking a widget
  // should bring its content into view immediately instead of leaving the
  // list expanded underneath the toggle.
  if (sidebar && !isDesktop()) setSidebarExpanded(sidebar, false);
};

for (const card of cards) {
  card.addEventListener('click', () => selectWidget(card.dataset.widgetCard!));
}

if (sidebar) {
  sidebar.toggle.addEventListener('click', () => setSidebarExpanded(sidebar, sidebar.list.hidden));
  setSidebarExpanded(sidebar, isDesktop());
}

initHelpTips(document);
initBalanceAccounts();
initDefineLogo();
