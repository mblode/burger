import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";

/**
 * Model-based test: fast-check runs random sequences of what a page and a user
 * can do (click a toggle, press Escape, follow a link, tear down, wire again)
 * against two menus, and checks the DOM against a tiny model after every step.
 *
 * jsdom does not stop clicks on inert elements, so a command that clicks only
 * runs when the element is not inside an inert subtree, as in a browser.
 */

const HTML = `
  <header id="site-header">
    <div class="b-container" id="container-0">
      <button class="b-menu" id="toggle-0" type="button" aria-expanded="false" aria-controls="nav-0" aria-label="Open menu"></button>
      <a href="/" class="b-brand" id="brand-0">Burger</a>
    </div>
  </header>
  <nav class="b-nav" id="nav-0"><button type="button" id="chrome-0">x</button><ul><li><a class="b-link" id="link-0" href="#a">A</a></li></ul></nav>
  <div class="b-container" id="container-1">
    <button class="b-menu" id="toggle-1" type="button" aria-expanded="false" aria-controls="nav-1" aria-label="Open menu"></button>
  </div>
  <nav class="b-nav" id="nav-1"><ul><li><a class="b-link" id="link-1" href="#b">B</a></li></ul></nav>
  <main id="page"><a href="#bg" id="bg-link">Background</a></main>
  <aside id="page-inerted" inert></aside>
`;

type Teardown = () => void;

interface Model {
  open: [boolean, boolean];
  wired: [boolean, boolean];
}

interface Real {
  initBurger: (toggle: HTMLElement) => Teardown;
  teardowns: [Teardown | null, Teardown | null];
  stale: Teardown[];
}

const byId = (id: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`#${id}`);
  if (!element) {
    throw new Error(`Fixture is missing #${id}`);
  }
  return element;
};

const toggle = (i: number) => byId(`toggle-${i}`);
const isInert = (element: Element) => element.closest("[inert]") !== null;
const MENU_PARTS = [
  ["site-header", "container-0", "toggle-0", "brand-0", "nav-0", "link-0"],
  ["container-1", "toggle-1", "nav-1", "link-1"],
];

const expectFocusOn = (element: HTMLElement) => {
  expect(document.activeElement).toBe(element);
};

const check = (model: Model) => {
  for (const i of [0, 1]) {
    const t = toggle(i);
    expect(t.getAttribute("aria-expanded")).toBe(String(model.open[i]));
    if (model.wired[i]) {
      expect(t.getAttribute("aria-label")).toBe(
        model.open[i] ? "Close menu" : "Open menu"
      );
    }
  }

  // The page's own inert is never cleared.
  expect(byId("page-inerted").hasAttribute("inert")).toBe(true);

  const openWired = [0, 1].filter((i) => model.open[i] && model.wired[i]);
  if (openWired.length === 0) {
    // Nothing covers the page, so nothing is inert but what the page set.
    expect(document.querySelectorAll("[inert]")).toHaveLength(1);
  }
  for (const i of openWired) {
    // The open menu stays usable; the page behind it does not.
    for (const id of MENU_PARTS[i] ?? []) {
      expect(isInert(byId(id)), `#${id} while menu ${i} is open`).toBe(false);
    }
    expect(isInert(byId("bg-link"))).toBe(true);
  }
};

type Command = fc.Command<Model, Real>;

const command = (
  name: string,
  run: (model: Model, real: Real) => void,
  canRun: (model: Readonly<Model>) => boolean = () => true
): Command => ({ check: canRun, run, toString: () => name });

const clickToggle = (i: number) =>
  command(
    `click(toggle-${i})`,
    (model) => {
      toggle(i).click();
      if (model.wired[i]) {
        model.open[i] = !model.open[i];
      }
      check(model);
    },
    () => !isInert(toggle(i))
  );

const followLink = (i: number) =>
  command(
    `click(link-${i})`,
    (model) => {
      byId(`link-${i}`).click();
      if (model.wired[i]) {
        model.open[i] = false;
      }
      check(model);
    },
    () => !isInert(byId(`link-${i}`))
  );

const clickChrome = command(
  "click(chrome-0)",
  (model) => {
    byId("chrome-0").click();
    check(model);
  },
  () => !isInert(byId("chrome-0"))
);

const escape = command("Escape", (model) => {
  const closing = [0, 1].filter((i) => model.open[i] && model.wired[i]);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
  );
  for (const i of closing) {
    model.open[i] = false;
  }
  check(model);
  const [only] = closing;
  if (closing.length === 1 && only !== undefined) {
    expectFocusOn(toggle(only));
  }
});

const init = (i: number) =>
  command(`initBurger(toggle-${i})`, (model, real) => {
    const teardown = real.initBurger(toggle(i));
    if (!model.wired[i]) {
      real.teardowns[i] = teardown;
    }
    // Wiring a toggle that is already wired changes nothing.
    model.wired[i] = true;
    check(model);
  });

const tearDown = (i: number) =>
  command(
    `teardown(toggle-${i})`,
    (model, real) => {
      const current = real.teardowns[i];
      current?.();
      if (current) {
        real.stale.push(current);
      }
      real.teardowns[i] = null;
      // Teardown closes the menu: once its listeners are gone nothing else could.
      model.open[i] = false;
      model.wired[i] = false;
      check(model);
    },
    (model) => model.wired[i] === true
  );

// Calling a teardown again, after the toggle was wired afresh, must not unwire
// the new wiring.
const staleTeardowns = command(
  "call every stale teardown again",
  (model, real) => {
    for (const stale of real.stale) {
      stale();
    }
    check(model);
  }
);

const index = fc.constantFrom(0, 1);
const commands = fc.commands(
  [
    index.map(clickToggle),
    index.map(followLink),
    fc.constant(clickChrome),
    fc.constant(escape),
    index.map(init),
    index.map(tearDown),
    fc.constant(staleTeardowns),
  ],
  { maxCommands: 40 }
);

describe("model-based: any sequence of user and page actions", () => {
  it("keeps aria-expanded, aria-label, inert and focus consistent", async () => {
    await fc.assert(
      fc.asyncProperty(commands, async (cmds) => {
        document.body.innerHTML = "";
        vi.resetModules();
        const { initAllBurgers, initBurger } = await import("./burger.ts");
        document.body.innerHTML = HTML;
        const [first, second] = initAllBurgers();
        const real: Real = {
          initBurger,
          stale: [],
          teardowns: [first ?? null, second ?? null],
        };
        const model: Model = { open: [false, false], wired: [true, true] };
        fc.modelRun(() => ({ model, real }), cmds);
        for (const teardown of real.teardowns) {
          teardown?.();
        }
      }),
      { numRuns: 300 }
    );
  });
});
