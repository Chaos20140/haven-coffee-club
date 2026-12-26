import { DRINKS, INSTAGRAM, isDrink, isLanguage, LANGUAGES, pickLanguage, TEXTS, type DrinkId, type Language } from "./content";
import type { SceneId, State } from "./timeline";

/** Merkt sich Kleinigkeiten nur im Browser. Ist der Speicher gesperrt, geht es ohne weiter. */
const remember = {
  get(key: string): string | null {
    try { return localStorage.getItem(`haven-${key}`); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { localStorage.setItem(`haven-${key}`, value); } catch { /* dann eben nur für diesen Besuch */ }
  },
};

type Child = Node | string;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.append(...children); // Zeichenketten werden zu Text, nie zu HTML
  return e;
}

function button(className: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", className);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

type Actions = {
  toScene(scene: SceneId): void;
  toDrink(index: number): void;
  /** Vom Eingang bis zur Karte gehen. */
  enter(): void;
  /** Getränk gewählt: zum Tisch gehen. */
  take(id: DrinkId): void;
  languageChanged(): void;
};

const LANGUAGE_NAMES: Record<Language, string> = { fr: "Français", en: "English", de: "Deutsch" };

/** Pfeil nach unten, für die Auswahl am Handy und den Knopf am Eingang. */
function arrow(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const line = document.createElementNS(ns, "path");
  line.setAttribute("d", "M5 9l7 7 7-7");
  svg.append(line);
  return svg;
}

/** Alles, was über den Bildern liegt: Kopfzeile, Karte auf den Tafeln, Getränke auf der Theke, Text in den Spiegeln. */
export function createOverlays(stage: HTMLElement, header: HTMLElement, base: string, on: Actions) {
  const saved = remember.get("sprache");
  let language: Language = isLanguage(saved) ? saved : pickLanguage(navigator.languages ?? []);
  const savedDrink = remember.get("getraenk");
  let chosen: DrinkId = isDrink(savedDrink) ? savedDrink : "matcha"; // wer nichts wählt, bekommt den Matcha
  const t = () => TEXTS[language];
  const texts: (() => void)[] = []; // füllt alle Beschriftungen, läuft bei jedem Sprachwechsel neu
  const say = (e: HTMLElement, text: () => string) => texts.push(() => { e.textContent = text(); });

  // Kopfzeile: Schriftzug, der Weg durch den Laden mit fünf Stationen, Sprachen. Am Handy klappen Weg und Sprachen auf.
  const home = button("home", () => go(1));
  const mark = el("img");
  mark.src = `${base}wortmarke.svg`;
  mark.alt = "Haven";
  home.append(mark);
  const here = el("span");
  const open = button("open", () => unfold(!header.classList.contains("unfolded")));
  open.append(here, arrow());
  open.setAttribute("aria-controls", "menu");
  const tabs = ([1, 2, 3, 4, 5] as SceneId[]).map((scene) => {
    const b = button("", () => go(scene));
    say(b, () => t().nav[scene - 1]!);
    return b;
  });
  const route = el("ol", "", ...tabs.map((b) => el("li", "", b)));
  const nav = el("nav", "", route);
  const languages = el("div", "languages", ...LANGUAGES.map((l) => {
    const b = button("", () => {
      language = l;
      remember.set("sprache", l);
      translate();
      on.languageChanged();
      unfold(false);
    });
    b.lang = l;
    b.dataset.language = l;
    b.append(el("span", "short", l.toUpperCase()), el("span", "long", LANGUAGE_NAMES[l]));
    b.setAttribute("aria-label", LANGUAGE_NAMES[l]);
    return b;
  }));
  languages.setAttribute("role", "group");
  const menu = el("div", "menu", nav, languages);
  menu.id = "menu";
  header.append(home, open, menu);

  function go(scene: SceneId): void {
    unfold(false);
    on.toScene(scene);
  }
  function unfold(yes: boolean): void {
    header.classList.toggle("unfolded", yes);
    open.setAttribute("aria-expanded", String(yes));
  }
  unfold(false);
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !header.classList.contains("unfolded")) return;
    unfold(false);
    open.focus();
  });
  // Daneben tippen oder weiterscrollen schließt die Auswahl.
  for (const type of ["pointerdown", "wheel", "touchmove"]) {
    stage.addEventListener(type, () => unfold(false), { passive: true });
  }

  // Station 1: kein Text, nur ein Pfeil. Er verschwindet, sobald man losgeht.
  const enter = button("enter", on.enter);
  enter.append(arrow());

  // Station 2: die Karte steht auf den beiden leuchtenden Tafeln
  const list = el("ul");
  DRINKS.forEach((d, i) => {
    const b = button("", () => on.toDrink(i));
    b.append(el("span", "", d.name), el("span", "price", d.price)); // ohne Preis bleibt die Stelle leer
    list.append(el("li", "", b));
  });
  const more = el("p");
  say(more, () => t().more);
  const sign = el("img");
  sign.src = `${base}h-zeichen.svg`;
  sign.alt = "";
  const boards = el("div", "layer boards", el("div", "board board-1", list), el("div", "board board-2", sign, more));

  // Station 3: die Getränke gleiten von rechts auf die Theke
  const drinks = DRINKS.map((d, i) => {
    const taste = el("p", "taste");
    const facts = el("dl");
    const row = (label: () => string, value: () => string) => {
      const dt = el("dt");
      const dd = el("dd");
      say(dt, label);
      say(dd, value);
      facts.append(el("div", "", dt, dd));
    };
    say(taste, () => d.text[language].taste);
    row(() => t().ingredients, () => d.text[language].ingredients);
    row(() => t().allergens, () => d.text[language].allergens);
    row(() => t().price, () => d.price || t().soon);
    const take = button("main", () => {
      chosen = d.id;
      remember.set("getraenk", d.id);
      on.take(d.id);
    });
    say(take, () => t().take);
    const small = el("p", "small");
    say(small, () => t().takeNote);
    const count = el("p", "count", `${i + 1} / ${DRINKS.length}`);
    const words = el("article", "words", el("div", "name", count, el("h2", "", d.name), taste), el("div", "details", facts, take, small));
    const picture = el("img");
    picture.src = `${base}getraenke/${d.id}.webp`;
    picture.alt = d.name;
    picture.draggable = false;
    picture.decoding = "async";
    return { words, cup: el("div", "cup", picture) };
  });
  const counter = el("div", "layer counter", ...drinks.map((d) => d.cup), ...drinks.map((d) => d.words));

  // Station 5: die drei Spiegel sind das Ende der Seite
  const title = el("h2");
  const invite = el("p");
  const follow = el("a", "main");
  follow.href = INSTAGRAM;
  follow.target = "_blank";
  follow.rel = "noopener noreferrer";
  const share = button("quiet", () => void shareLink());
  const address = el("p");
  const logo = el("img");
  logo.src = `${base}wortmarke.svg`;
  logo.alt = "Haven";
  say(title, () => t().club[0]);
  say(invite, () => t().club[1]);
  say(follow, () => t().follow);
  say(share, () => t().share);
  say(address, () => t().address);
  const mirrors = el("div", "layer mirrors",
    el("div", "mirror mirror-1", logo),
    el("div", "mirror mirror-2", title, invite, follow),
    el("div", "mirror mirror-3", address, share));

  async function shareLink(): Promise<void> {
    const url = location.href.split(/[?#]/)[0]!;
    try {
      if (navigator.share) await navigator.share({ title: "Haven Coffee Club", text: t().shareText, url });
      else {
        await navigator.clipboard.writeText(url);
        share.textContent = t().copied;
        setTimeout(() => { share.textContent = t().share; }, 2500);
      }
    } catch { /* abgebrochen */ }
  }

  stage.append(boards, counter, mirrors, enter);

  function translate(): void {
    document.documentElement.lang = language;
    document.title = t().page;
    languages.setAttribute("aria-label", t().language);
    nav.setAttribute("aria-label", t().stations);
    enter.setAttribute("aria-label", t().enter);
    for (const b of languages.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.language === language));
    for (const fill of texts) fill();
    nameStation();
  }
  let scene: SceneId = 1;
  function nameStation(): void {
    here.textContent = t().nav[scene - 1]!;
    open.setAttribute("aria-label", `${t().stations}: ${here.textContent}`);
  }
  translate();

  /** Sichtbar und bedienbar nur an der eigenen Station, genau so stark wie das fertige Bild. */
  function show(layer: HTMLElement, strength: number): void {
    const s = strength.toFixed(3);
    if (layer.dataset.strength === s) return;
    layer.dataset.strength = s;
    layer.style.opacity = s;
    layer.style.visibility = strength > 0 ? "visible" : "hidden";
    layer.inert = strength < 0.5;
  }

  return {
    t,
    get drink(): DrinkId {
      return chosen;
    },
    update(s: State, real: number): void {
      header.style.setProperty("--route", s.route.toFixed(3));
      show(enter, 1 - Math.min(s.route / 0.06, 1));
      show(home, Math.min(s.route / 0.3, 1)); // am Eingang hängt der Schriftzug schon über der Tür
      show(boards, s.scene === 2 ? real : 0);
      show(counter, s.scene === 3 ? real : 0);
      show(mirrors, s.scene === 5 ? real : 0);
      // Vor der Theke warten alle Becher rechts, erst beim Ankommen gleitet der erste herein.
      const active = s.drink !== null && real > 0.6 ? s.drink : s.scene > 3 ? DRINKS.length : -1;
      drinks.forEach((d, i) => {
        const place = i === active ? "here" : i < active ? "gone" : "next";
        if (d.cup.dataset.place === place) return;
        d.cup.dataset.place = d.words.dataset.place = place;
        d.words.inert = place !== "here";
      });
      if (s.scene !== scene || !route.dataset.at) {
        scene = s.scene;
        route.dataset.at = String(scene);
        nameStation();
        tabs.forEach((b, i) => {
          b.toggleAttribute("data-passed", i + 1 <= scene);
          if (i + 1 === scene) b.setAttribute("aria-current", "step");
          else b.removeAttribute("aria-current");
        });
      }
    },
  };
}
