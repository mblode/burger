---
"the-burger": patch
---

Fix the menu never opening when `initBurger` is called on a toggle the import already wired (the README's own example): wiring is now once per toggle, and a second call returns the same teardown. Also wire a nav whose id is not a valid CSS selector (such as `1nav`), which used to throw on import and stop every menu on the page.
