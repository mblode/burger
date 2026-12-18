---
"the-burger": patch
---

Fix the menu never opening on a page that loads both the CDN build and the npm build: the wiring is now recorded on the toggle itself (under `Symbol.for("burger.teardown")`), so every copy of the module sees a toggle that is already wired and hands back the same teardown instead of wiring it a second time.

Behaviour change: calling the teardown on an open menu now closes it (`aria-expanded="false"`, `aria-label="Open menu"`) and clears the `inert` it set. Before, teardown left the menu open over a page that nothing could dismiss once the listeners were gone. If focus was inside the nav, teardown moves it back to the toggle first, the way Escape does, so it is not left on a link that is now hidden.
