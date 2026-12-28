import { INSTAGRAM } from "../content";
import { button, el, image, outside } from "../dom";

export type PageId = "rundgang" | "karte" | "besuch" | "bewertungen";
const LINKS: [PageId, string][] = [["rundgang", "Rundgang"], ["karte", "Speisekarte"], ["besuch", "Besuch"], ["bewertungen", "Bewertungen"]];

/** Kopfzeile der ganzen Seite: eine helle Kaffeeleiste, die auf jedem Hintergrund gleich aussieht. Am Handy klappt sie auf. */
export function createHeader(header: HTMLElement, base: string, go: (to: PageId) => void) {
  const link = (id: PageId, ...inside: (Node | string)[]) => {
    const a = el("a", "", ...inside);
    a.href = `#${id}`;
    a.addEventListener("click", (e) => {
      e.preventDefault();
      unfold(false);
      go(id);
    });
    return a;
  };
  const home = link("rundgang", image(`${base}wortmarke.svg`, "Haven, zum Anfang"));
  home.className = "home";
  const links = LINKS.map(([id, text]) => link(id, text));
  const nav = el("nav", "", ...links);
  nav.setAttribute("aria-label", "Seite");
  const open = button("open", () => unfold(!header.classList.contains("unfolded")), el("span", "", "Menü"), el("i"));
  open.setAttribute("aria-controls", "menu");
  const menu = el("div", "menu", nav, outside("follow", INSTAGRAM, "Instagram"));
  menu.id = "menu";
  header.append(el("div", "panel", home, menu, open, el("i", "way")));

  function unfold(yes: boolean): void {
    header.classList.toggle("unfolded", yes);
    open.setAttribute("aria-expanded", String(yes));
    open.firstElementChild!.textContent = yes ? "Schließen" : "Menü";
  }
  unfold(false);
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !header.classList.contains("unfolded")) return;
    unfold(false);
    open.focus();
  });
  for (const type of ["pointerdown", "wheel", "touchmove"]) {
    addEventListener(type, (e) => { if (!header.contains(e.target as Node)) unfold(false); }, { passive: true });
  }

  let current = "";
  return {
    /** Welcher Abschnitt gerade zu sehen ist, und ob unter der Leiste Text durchläuft. */
    mark(id: PageId | "", reading: boolean): void {
      header.classList.toggle("reading", reading);
      if (id === current) return;
      current = id;
      links.forEach((a, i) => {
        if (LINKS[i]![0] === id) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    },
  };
}
