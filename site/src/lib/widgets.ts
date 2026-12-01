/**
 * The widget catalog for the Widgets space.
 *
 * This lives apart from any one widget's logic: the registry is shared by
 * `pages/widgets.astro` (which renders a card per entry) and
 * `components/WidgetPanel.astro` (which throws at build time on an id that is
 * absent here), so it cannot sit inside the module named after whichever
 * widget happened to be written first.
 */

export interface Widget {
  id: string;
  /**
   * Optional HTML rendered at the top of the widget's expanded panel, above
   * its controls. Authored here, never user-supplied, so WidgetPanel.astro
   * can hand it straight to `set:html`.
   */
  intro?: string;
  /**
   * Names the intro box for assistive tech, which announces it as a landmark.
   * Each widget supplies its own, because what the box holds varies: an
   * attribution in one, a caveat or a worked example in the next.
   */
  introLabel?: string;
  name: string;
  summary: string;
}

/**
 * Adding a widget is one entry here plus its panel markup plus client wiring.
 *
 * Order is display order, not alphabetical: `widgets.astro` expands the first
 * entry by default, so the array's head is the landing widget.
 */
export const WIDGETS: Widget[] = [
  {
    id: 'balance-accounts',
    intro:
      'Inspired by the financial strategy in <a href="https://www.hachettebookgroup.com/titles/sam-deep/yes-you-can/9780201479652/?lens=basic-books" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">Yes, You Can!</a> by Sam Deep and Lyle Sussman.',
    introLabel: 'What this widget is based on',
    name: 'Balance Accounts',
    summary:
      'Distribute a sum across several accounts so their totals end up equal — or as close to equal as the money allows.',
  },
  {
    id: 'define-logo',
    intro:
      'Pick a polygon or circle, shape and transform it, then export SVG, PNG, and a favicon set as one ZIP — sizes follow the <a href="https://pypi.org/project/favicons/" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">favicons</a> package. Inspired by <a href="https://www.powerlanguage.co.uk/" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">Josh Wardle</a>’s small web toys; still a work in progress.',
    introLabel: 'What this widget does, and where it came from',
    name: 'Define a Logo',
    summary:
      'Build a mark from a polygon or circle, transform it, and download SVG, PNG, and a full favicon set as one ZIP.',
  },
];
