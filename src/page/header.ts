import { INSTAGRAM, LANGUAGES, TEXTS, type Language } from "../content";
import { button, el, image, outside } from "../dom";
import { language, onLanguage, say } from "../language";
import { PAGE } from "./content";

export type PageId = "rundgang" | "karte" | "besuch" | "bewertungen";
/** Die Abschnitte der Seite, auch für die Fußzeile. */
export const LINKS = [["rundgang", "tour"], ["karte", "menu"], ["besuch", "visit"], ["bewertungen", "reviews"]] as const;
const LANGUAGE_NAMES: Record<Language, string> = { fr: "Français", en: "English", de: "Deutsch" };

/** Kopfzeile der ganzen Seite: eine helle Kaffeeleiste, die auf jedem Hintergrund gleich aussieht. Am Handy klappt sie auf. */
export function createHeader(header: HTMLElement, base: string, go: (to: PageId) => void, speak: (l: Language) => void) {
  const t = () => PAGE[language()].nav;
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
  const mark = image(`${base}wortmarke.svg`);
  const home = link("rundgang", mark);
  home.className = "home";
  const links = LINKS.map(([id, key]) => say(link(id), () => t()[key]));
  const nav = el("nav", "", ...links);
  // Sprachen: in der Leiste kurz, im aufgeklappten Menü ausgeschrieben
  const tongues = LANGUAGES.map((l) => {
    const b = button("", () => { if (l !== language()) speak(l); }, el("span", "short", l.toUpperCase()), el("span", "long", LANGUAGE_NAMES[l]));
    b.lang = l;
    b.setAttribute("aria-label", LANGUAGE_NAMES[l]);
    return b;
  });
  const languages = el("div", "languages", ...tongues);
  languages.setAttribute("role", "group");
  const open = button("open", () => unfold(!header.classList.contains("unfolded")), el("span"), el("i"));
  open.setAttribute("aria-controls", "menu");
  const menu = el("div", "menu", nav, languages, outside("follow", INSTAGRAM, "Instagram"));
  menu.id = "menu";
  const walked = el("i");
  header.append(el("div", "panel", home, menu, open, el("i", "way", walked)));

  const outsideTouch = (e: Event) => { if (!header.contains(e.target as Node)) unfold(false); };
  function unfold(yes: boolean): void {
    header.classList.toggle("unfolded", yes);
    // Nur solange das Menü offen ist, muss jede Wischbewegung hier ankommen. Sonst bremst das am Handy jedes Scrollen.
    for (const type of ["pointerdown", "wheel", "touchmove"]) {
      if (yes) addEventListener(type, outsideTouch, { passive: true });
      else removeEventListener(type, outsideTouch);
    }
    open.setAttribute("aria-expanded", String(yes));
    open.firstElementChild!.textContent = yes ? t().close : t().open;
  }
  onLanguage(() => {
    mark.alt = t().home;
    nav.setAttribute("aria-label", t().label);
    languages.setAttribute("aria-label", TEXTS[language()].language);
    tongues.forEach((b, i) => b.setAttribute("aria-pressed", String(LANGUAGES[i] === language())));
    unfold(false);
  });
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !header.classList.contains("unfolded")) return;
    unfold(false);
    open.focus();
  });

  let current = "";
  return {
    /** Der Strich in der Leiste (nur am Handy): wie weit man im Laden schon ist, 0 bis 1. */
    walk(share: number): void { walked.style.transform = `translateX(${(share * 100 - 100).toFixed(1)}%)`; },
    /** Welcher Abschnitt gerade zu sehen ist, ob unter der Leiste Text durchläuft und ob sie Platz machen soll. */
    mark(id: PageId | "", reading: boolean, away: boolean): void {
      header.classList.toggle("reading", reading);
      header.classList.toggle("away", away);
      if (id === current) return;
      current = id;
      links.forEach((a, i) => {
        if (LINKS[i]![0] === id) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    },
  };
}
