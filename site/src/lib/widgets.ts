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
      'Inspired by the financial strategy in <a href="https://www.hachettebookgroup.com/titles/sam-deep/yes-you-can/9780201479652/?lens=basic-books" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">Yes, You Can!</a> by Sam Deep and Lyle Sussman. <br><br> Distribute a sum across several accounts so their totals end up equal — or as close to equal as the money allows.',
    introLabel: 'What this widget is based on',
    name: 'Balance Accounts',
    summary:
      'Distribute a sum across several accounts so their totals end up equal — or as close to equal as the money allows.',
  },
  {
    id: 'definicon',
    intro:
      '<blockquote class="border-l-4 border-clay pl-4 italic text-gray-600">Still a work in progress...</blockquote> <br> <p><i>Definicon</i> (/dɪˈfaɪnɪkɑːn/) is an attempt at standardized iconography. Inspired by <a href="https://www.powerlanguage.co.uk/" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">Josh Wardle</a>’s work, <i>Definicon</i> outlines a protocol to improve accessibility and reproduction of icons, or <i>marks</i>. <br><br> Begin with a disciplined shape — a regular polygon or a circle — and apply initial styling to its sides and vertices. Then define a limited sequence of transformations to render a final mark, which exports as a ZIP that includes an SVG, three PNG sizes, a full <a href="https://developer.mozilla.org/en-US/docs/Glossary/Favicon" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">favicon</a> set, and a <i>Definicon</i> YAML from which all other resources can be generated.</p>',
    introLabel: 'What this widget does, and where it came from',
    name: 'Definicon',
    summary:
      'Build a mark from a polygon or circle, transform it, and download SVG, PNG, and a full favicon set as one ZIP.',
  },
  {
    id: 'find-your-fraction',
    intro:
      '<p>Every value between 0 and 1 is hemmed in by fractions. Name one and this finds the closest fraction at each size of denominator — through 10, then through 100, then through 1000 — with how far off each one lands. <br><br> The answers are the value’s <a href="https://en.wikipedia.org/wiki/Continued_fraction#Best_rational_approximations" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">best rational approximations</a>, which is why the value it opens on answers 113/355. Turn that one over and you have 355/113 — <a href="https://en.wikipedia.org/wiki/Mil%C3%BC" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">Milü</a>, the approximation of π that Zu Chongzhi arrived at in the fifth century and that nothing simpler improves on.</p>',
    introLabel: 'What this widget does',
    name: 'Find Your Fraction',
    summary:
      'Find the closest fraction to any value between 0 and 1 — one answer per size of denominator, with its error.',
  },
];
