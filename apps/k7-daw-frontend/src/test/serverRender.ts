// What a server render of the shell needs in node: the browser globals its modules and first
// renders read. No effects run in a server render, so these are never more than answers.

import { vi } from "vitest";

export function stubBrowser(mobile = false): void {
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  const element = () => ({ style: {}, classList: { add() {}, remove() {} } });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("document", {
    addEventListener() {},
    removeEventListener() {},
    createElement: element,
    documentElement: element(),
    head: { appendChild() {} },
    body: element(),
  });
  vi.stubGlobal("window", {
    location: { pathname: "/", search: "", href: "http://127.0.0.1/" },
    matchMedia: () => ({
      matches: mobile,
      addEventListener() {},
      removeEventListener() {},
    }),
    addEventListener() {},
    removeEventListener() {},
    history: { state: null, pushState() {}, replaceState() {} },
    localStorage: storage,
    sessionStorage: storage,
    innerWidth: 1280,
    innerHeight: 800,
  });
}
