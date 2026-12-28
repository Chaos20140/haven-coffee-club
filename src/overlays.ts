import { DRINKS, isDrink, TEXTS, type DrinkId, type Language } from "./content";
import { arrow, button, el } from "./dom";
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

type Actions = {
  toScene(scene: SceneId): void;
  toDrink(index: number): void;
  /** Vom Eingang bis zur Karte gehen. */
  enter(): void;
  /** Getränk gewählt: zum Tisch gehen. */
  take(id: DrinkId): void;
  /** Durch den Spiegel zur Seite dahinter. */
  through(): void;
};

/** Alles, was über den Bildern liegt: Weg durch den Laden, Karte auf den Tafeln, Getränke auf der Theke, Text in den Spiegeln. */
export function createOverlays(stage: HTMLElement, base: string, on: Actions) {
  // Entwurf 3 zeigt den neuen Teil nur auf Deutsch, deshalb hier auch. Danach wieder Auswahl mit pickLanguage().
  const language: Language = "de";
  const savedDrink = remember.get("getraenk");
  let chosen: DrinkId = isDrink(savedDrink) ? savedDrink : "matcha"; // wer nichts wählt, bekommt den Matcha
  const t = () => TEXTS[language];
  const texts: (() => void)[] = []; // füllt alle Beschriftungen, läuft bei jedem Sprachwechsel neu
  const say = (e: HTMLElement, text: () => string) => texts.push(() => { e.textContent = text(); });

  // Der Weg durch den Laden: eine Linie mit fünf Stationen am rechten Rand. Am Handy läuft sie als Strich in der Kopfzeile.
  const tabs = ([1, 2, 3, 4, 5] as SceneId[]).map((scene) => {
    const name = el("span");
    say(name, () => t().nav[scene - 1]!);
    return button("", () => on.toScene(scene), name);
  });
  const line = el("li", "line");
  line.setAttribute("aria-hidden", "true");
  const route = el("ol", "", ...tabs.map((b) => el("li", "", b)), line);
  const rail = el("nav", "rail", route);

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

  // Station 5: im mittleren Spiegel blubbert schon die Seite dahinter (page.ts), der untere Spiegel führt hin
  const logo = el("img");
  logo.src = `${base}wortmarke.svg`;
  logo.alt = "Haven";
  const through = button("through", on.through, "Weiter scrollen", arrow());
  const mirrors = el("div", "layer mirrors", el("div", "mirror mirror-1", logo), el("div", "mirror mirror-2"), el("div", "mirror mirror-3", through));

  stage.append(boards, counter, mirrors, enter, rail);

  function translate(): void {
    document.documentElement.lang = language;
    document.title = t().page;
    rail.setAttribute("aria-label", t().stations);
    enter.setAttribute("aria-label", t().enter);
    for (const fill of texts) fill();
  }
  let scene: SceneId = 1;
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
    /** Der mittlere Spiegel, durch ihn geht es weiter. */
    mirror: mirrors.children[1] as HTMLElement,
    get drink(): DrinkId {
      return chosen;
    },
    update(s: State, real: number): void {
      line.style.transform = `scaleY(${(s.route / 4).toFixed(3)})`;
      show(enter, 1 - Math.min(s.route / 0.06, 1));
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
        tabs.forEach((b, i) => {
          b.toggleAttribute("data-passed", i + 1 <= scene);
          if (i + 1 === scene) b.setAttribute("aria-current", "step");
          else b.removeAttribute("aria-current");
        });
      }
    },
  };
}
