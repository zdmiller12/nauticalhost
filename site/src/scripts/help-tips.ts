import { initHelpTips } from '../lib/help-tip';

// Loaded by `HelpTip.astro` itself, so a help popover carries its own
// dismissals onto whatever page it is dropped into. It used to be wired only
// from `widgets-client.ts`, which meant a `HelpTip` outside /widgets opened
// via native `<details>` but could not be closed by the ✕, the Close link, a
// click outside, or Escape.
initHelpTips(document);
