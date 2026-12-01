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
      'An attempt at standardized iconography. Inspired by <a href="https://www.powerlanguage.co.uk/" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">Josh Wardle</a>’s small, self-contained web toys, this one takes a single disciplined shape — a polygon or a circle — and carries it, through a short pipeline of transformations, all the way to a working mark. Style it, run it through up to five steps, and watch the preview update live. When it looks right, export an SVG, three PNG sizes, and a full <a href="https://developer.mozilla.org/en-US/docs/Glossary/Favicon" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">favicon</a> set, all in one ZIP, alongside the YAML that defines the mark so it can be reproduced or refined later. Still a work in progress.',
    introLabel: 'What this widget does, and where it came from',
    name: 'Define a Logo',
    summary:
      'Build a mark from a polygon or circle, transform it, and download SVG, PNG, and a full favicon set as one ZIP.',
  },
];
