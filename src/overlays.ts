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
  /** Getränk gewählt: zum Tisch gehen. */
  take(id: DrinkId): void;
  languageChanged(): void;
};

/** Alles, was über den Bildern liegt: Kopfzeile, Karte auf den Tafeln, Getränke auf der Theke, Text in den Spiegeln. */
export function createOverlays(stage: HTMLElement, nav: HTMLElement, tools: HTMLElement, base: string, on: Actions) {
  const saved = remember.get("sprache");
  let language: Language = isLanguage(saved) ? saved : pickLanguage(navigator.languages ?? []);
  const savedDrink = remember.get("getraenk");
  let chosen: DrinkId = isDrink(savedDrink) ? savedDrink : "matcha"; // wer nichts wählt, bekommt den Matcha
  const t = () => TEXTS[language];
  const texts: (() => void)[] = []; // füllt alle Beschriftungen, läuft bei jedem Sprachwechsel neu
  const say = (e: HTMLElement, text: () => string) => texts.push(() => { e.textContent = text(); });

  // Kopfzeile
  const tag = el("span", "tag");
  say(tag, () => t().preview);
  const select = el("select");
  for (const l of LANGUAGES) select.append(new Option(l.toUpperCase(), l));
  select.value = language;
  select.addEventListener("change", () => {
    if (!isLanguage(select.value)) return;
    language = select.value;
    remember.set("sprache", language);
    translate();
    on.languageChanged();
  });
  tools.append(tag, select);
  const tabs = ([1, 2, 3, 4, 5] as SceneId[]).map((scene) => {
    const b = button("", () => on.toScene(scene));
    say(b, () => t().nav[scene - 1]!);
    return b;
  });
  nav.append(...tabs);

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

  stage.append(boards, counter, mirrors);

  function translate(): void {
    document.documentElement.lang = language;
    document.title = t().page;
    select.setAttribute("aria-label", t().language);
    nav.setAttribute("aria-label", t().stations);
    for (const fill of texts) fill();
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
      tabs.forEach((b, i) => {
        if (i + 1 === s.scene) b.setAttribute("aria-current", "true");
        else b.removeAttribute("aria-current");
      });
    },
  };
}
