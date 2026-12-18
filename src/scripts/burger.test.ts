import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * These cover the JavaScript contract only.
 *
 * The other half of the component is CSS: the wash, the scroll lock, the bars
 * folding into a cross, and the closed nav dropping out of the tab order all come
 * from `:has()` selectors keyed on aria-expanded. jsdom implements neither
 * `:has()` nor visibility inheritance, so none of that can be asserted here and
 * nothing below pretends to. It is verified in a real browser instead.
 */

// The toggle sits inside a <header> on purpose. Inerting only <body>'s children
// would leave that header's siblings — the <main> full of links — focusable.
const HTML = `
  <header id="site-header">
    <div class="b-container">
      <button
        class="b-menu"
        type="button"
        aria-expanded="false"
        aria-controls="b-nav"
        aria-label="Open menu"
      >
        <span class="b-bun b-bun--top"></span>
      </button>
      <a href="/" class="b-brand">Burger</a>
    </div>
  </header>
  <nav class="b-nav" id="b-nav" aria-label="Main">
    <ul>
      <li><a class="b-link" href="#one">One</a></li>
      <li><a class="b-link" href="#two">Two</a></li>
    </ul>
  </nav>
  <main id="page"><a href="#bg" id="bg-link">Background</a></main>
  <aside id="page-inerted" inert></aside>
`;

const TWO_MENUS = `
  <div class="b-container">
    <button class="b-menu" id="first" aria-expanded="false" aria-controls="nav-a"></button>
  </div>
  <nav class="b-nav" id="nav-a"></nav>
  <div class="b-container">
    <button class="b-menu" id="second" aria-expanded="false" aria-controls="nav-b"></button>
  </div>
  <nav class="b-nav" id="nav-b"></nav>
`;

/** Throws rather than handing back null, so a broken fixture names itself. */
const query = <T extends HTMLElement = HTMLElement>(
  selector: string,
  within: ParentNode = document
): T => {
  const element = within.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Fixture is missing ${selector}`);
  }
  return element;
};

const dom = () => ({
  brand: query(".b-brand"),
  header: query("#site-header"),
  nav: query("#b-nav"),
  navLink: query(".b-nav .b-link"),
  page: query("#page"),
  pageLink: query("#bg-link"),
  preInerted: query("#page-inerted"),
  toggle: query("#site-header .b-menu"),
});

/** Fresh module evaluation, so the import-time initAllBurgers() wires this DOM. */
const load = async () => {
  vi.resetModules();
  return await import("./burger.ts");
};

/**
 * Import against an empty body so the module's own initAllBurgers() finds
 * nothing, then install the markup. Loading with markup already in place and
 * calling initBurger again wires each toggle twice, and two listeners cancel.
 */
const loadUnwired = async (html: string) => {
  document.body.innerHTML = "";
  const module = await load();
  document.body.innerHTML = html;
  return module;
};

const pressEscape = () =>
  document.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
  );

const expanded = (element: HTMLElement) =>
  element.getAttribute("aria-expanded");

beforeEach(() => {
  document.body.innerHTML = HTML;
});

describe("toggling", () => {
  it("wires every .b-menu on import", async () => {
    await load();
    const { toggle } = dom();

    expect(expanded(toggle)).toBe("false");
    toggle.click();
    expect(expanded(toggle)).toBe("true");
  });

  it("flips aria-expanded and aria-label together", async () => {
    await load();
    const { toggle } = dom();

    toggle.click();
    expect(expanded(toggle)).toBe("true");
    expect(toggle.getAttribute("aria-label")).toBe("Close menu");

    toggle.click();
    expect(expanded(toggle)).toBe("false");
    expect(toggle.getAttribute("aria-label")).toBe("Open menu");
  });

  it("honours markup that starts open", async () => {
    query("#site-header .b-menu").setAttribute("aria-expanded", "true");
    await load();
    const { toggle, page } = dom();

    expect(toggle.getAttribute("aria-label")).toBe("Close menu");
    expect(page.hasAttribute("inert")).toBe(true);
  });

  it("wires two menus independently", async () => {
    const { initAllBurgers } = await loadUnwired(TWO_MENUS);

    expect(initAllBurgers()).toHaveLength(2);

    const first = query("#first");
    const second = query("#second");
    first.click();

    expect(expanded(first)).toBe("true");
    expect(expanded(second)).toBe("false");
  });
});

describe("escape", () => {
  it("closes and returns focus to the toggle", async () => {
    await load();
    const { toggle, navLink } = dom();

    toggle.click();
    navLink.focus();
    pressEscape();

    expect(expanded(toggle)).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("does nothing while closed", async () => {
    await load();
    const { toggle, pageLink } = dom();

    pageLink.focus();
    pressEscape();

    expect(expanded(toggle)).toBe("false");
    // Focus is left where it was rather than yanked to a menu nobody opened.
    expect(document.activeElement).toBe(pageLink);
  });

  it("ignores every other key", async () => {
    await load();
    const { toggle } = dom();

    toggle.click();
    for (const key of ["Tab", "Enter", " ", "ArrowDown", "Esc"]) {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key })
      );
    }

    expect(expanded(toggle)).toBe("true");
  });
});

describe("closing on navigation", () => {
  it("closes when a link inside the nav is clicked", async () => {
    await load();
    const { toggle, navLink } = dom();

    toggle.click();
    navLink.click();

    expect(expanded(toggle)).toBe("false");
  });

  it("stays open when the nav's own chrome is clicked", async () => {
    await load();
    const { toggle, nav } = dom();

    toggle.click();
    query("ul", nav).click();

    expect(expanded(toggle)).toBe("true");
  });
});

describe("focus containment", () => {
  it("inerts content outside the menu while open", async () => {
    await load();
    const { toggle, page } = dom();

    expect(page.hasAttribute("inert")).toBe(false);
    toggle.click();
    expect(page.hasAttribute("inert")).toBe(true);
  });

  it("stops at <body> and never touches <head>", async () => {
    await load();
    const { toggle } = dom();

    toggle.click();
    expect(document.head.hasAttribute("inert")).toBe(false);
    expect(document.body.hasAttribute("inert")).toBe(false);
  });

  it("reaches siblings of the toggle's ancestors, not just body children", async () => {
    await load();
    const { toggle, header, page } = dom();

    toggle.click();
    // The header holds the toggle, so it stays live while its sibling does not.
    expect(header.hasAttribute("inert")).toBe(false);
    expect(page.hasAttribute("inert")).toBe(true);
  });

  it("leaves the menu's own parts interactive", async () => {
    await load();
    const { toggle, nav, brand } = dom();

    toggle.click();

    expect(nav.hasAttribute("inert")).toBe(false);
    expect(brand.hasAttribute("inert")).toBe(false);
    expect(toggle.hasAttribute("inert")).toBe(false);
  });

  it("releases everything it inerted on close", async () => {
    await load();
    const { toggle, page } = dom();

    toggle.click();
    toggle.click();

    expect(page.hasAttribute("inert")).toBe(false);
  });

  it("does not clear an inert the page set itself", async () => {
    await load();
    const { toggle, preInerted } = dom();

    toggle.click();
    toggle.click();

    expect(preInerted.hasAttribute("inert")).toBe(true);
  });
});

describe("teardown", () => {
  it("closes an open menu, removes every listener and releases inert", async () => {
    const { initBurger } = await loadUnwired(HTML);
    const { toggle, navLink, page } = dom();

    const teardown = initBurger(toggle);
    toggle.click();
    expect(expanded(toggle)).toBe("true");

    teardown();
    // Nothing could close the menu once its listeners are gone, so teardown
    // closes it rather than leave an overlay up that nothing dismisses.
    expect(expanded(toggle)).toBe("false");
    expect(toggle.getAttribute("aria-label")).toBe("Open menu");
    expect(page.hasAttribute("inert")).toBe(false);

    // Every listener is gone, so the attribute stays where teardown left it.
    toggle.click();
    expect(expanded(toggle)).toBe("false");
    toggle.setAttribute("aria-expanded", "true");

    pressEscape();
    expect(expanded(toggle)).toBe("true");

    navLink.click();
    expect(expanded(toggle)).toBe("true");
  });
  it("returns focus to the toggle when focus was inside the nav", async () => {
    const { initBurger } = await loadUnwired(HTML);
    const { toggle, navLink } = dom();

    const teardown = initBurger(toggle);
    toggle.click();
    navLink.focus();
    expect(document.activeElement).toBe(navLink);

    teardown();
    expect(expanded(toggle)).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("leaves focus alone when it was outside the nav", async () => {
    const { initBurger } = await loadUnwired(HTML);
    const { toggle, brand } = dom();

    const teardown = initBurger(toggle);
    toggle.click();
    brand.focus();

    teardown();
    expect(document.activeElement).toBe(brand);
  });
});

describe("wiring twice", () => {
  it("works when initBurger is called after the import already wired it", async () => {
    // The README's own example: import (which wires every .b-menu), then wire
    // the toggle yourself. Two sets of listeners would cancel each click.
    const { initBurger } = await load();
    const { toggle } = dom();

    initBurger(toggle);
    toggle.click();
    expect(expanded(toggle)).toBe("true");
  });

  it("wires once when two copies of the module load on one page", async () => {
    // The CDN build and the npm build on the same page are two module
    // instances. Each wires on import; both wiring the same toggle would flip
    // it twice per click, so the menu would never open.
    vi.resetModules();
    const first = await import("./burger.ts");
    vi.resetModules();
    const second = await import("./burger.ts");
    expect(second).not.toBe(first);

    const { toggle } = dom();
    toggle.click();
    expect(expanded(toggle)).toBe("true");

    // Either copy hands back the one teardown, and it unwires for both.
    const teardown = first.initBurger(toggle);
    expect(second.initBurger(toggle)).toBe(teardown);
    teardown();
    expect(expanded(toggle)).toBe("false");
    toggle.click();
    expect(expanded(toggle)).toBe("false");
  });

  it("returns the same teardown, and an old teardown cannot unwire a new one", async () => {
    const { initBurger } = await loadUnwired(HTML);
    const { toggle } = dom();

    const first = initBurger(toggle);
    expect(initBurger(toggle)).toBe(first);

    first();
    const second = initBurger(toggle);
    expect(second).not.toBe(first);

    first();
    toggle.click();
    expect(expanded(toggle)).toBe("true");
    // The stale teardown left the new wiring registered, so wiring again is
    // still a no-op rather than a second, cancelling set of listeners.
    expect(initBurger(toggle)).toBe(second);
    toggle.click();
    expect(expanded(toggle)).toBe("false");
  });
});

describe("markup tolerance", () => {
  it("tears down a toggle that has no nav", async () => {
    const { initBurger } = await loadUnwired(`
      <div class="b-container">
        <button class="b-menu" id="lonely" aria-expanded="false"></button>
      </div>
    `);

    const teardown = initBurger(query("#lonely"));
    expect(() => teardown()).not.toThrow();
  });

  it("wires a nav whose id is not a valid CSS selector", async () => {
    document.body.innerHTML = `
      <div class="b-container">
        <button class="b-menu" id="digit" aria-expanded="false" aria-controls="1nav"></button>
      </div>
      <nav id="1nav"><a class="b-link" href="#x">X</a></nav>
    `;
    await load();
    const toggle = query("#digit");

    toggle.click();
    expect(expanded(toggle)).toBe("true");
    query("#\\31 nav a").click();
    expect(expanded(toggle)).toBe("false");
  });

  it("works without a nav to control", async () => {
    document.body.innerHTML = `
      <div class="b-container">
        <button class="b-menu" id="lonely" aria-expanded="false"></button>
      </div>
      <main id="page"></main>
    `;
    await load();
    const toggle = query("#lonely");

    expect(() => toggle.click()).not.toThrow();
    expect(expanded(toggle)).toBe("true");
    expect(query("#page").hasAttribute("inert")).toBe(true);
  });
});
