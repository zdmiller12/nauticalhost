import { initBalanceAccounts } from './widget-balance-accounts';
import { initDefineLogo } from './widget-define-logo';

/**
 * Entry point for the Widgets space: panel switching, then one init call per
 * widget. Each widget's own module guards on its markup, so this runs happily
 * on a page that has the cards but not every panel.
 */

const cards = document.querySelectorAll<HTMLButtonElement>('[data-widget-card]');
const panels = document.querySelectorAll<HTMLElement>('[data-widget-panel]');
const summaries = document.querySelectorAll<HTMLElement>('[data-widget-summary]');

const selectWidget = (id: string): void => {
  for (const panel of panels) panel.hidden = panel.dataset.widgetPanel !== id;
  for (const summary of summaries) summary.hidden = summary.dataset.widgetSummary !== id;
  for (const card of cards) {
    card.setAttribute('aria-expanded', String(card.dataset.widgetCard === id));
  }
};

for (const card of cards) {
  card.addEventListener('click', () => selectWidget(card.dataset.widgetCard!));
}

initBalanceAccounts();
initDefineLogo();
