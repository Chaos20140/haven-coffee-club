/**
 * Die Seite hinter dem Spiegel. Der mittlere Spiegel am Ende der Fahrt wird zum Fenster: Darin blubbert schon die Lavalampe,
 * beim Weiterscrollen wächst das Fenster auf den ganzen Bildschirm. Danach Becher, Speisekarte, Besuch, Bewertungen, Fußzeile.
 */
import "./page.css";
import { contains, DRINKS, INSTAGRAM, type DrinkId } from "../content";
import { button, el, image, outside } from "../dom";
import { language, onLanguage, say } from "../language";
import { smoothstep } from "../timeline";
import { euros, HOURS, MAPS, MENU, OPENED, PAGE, parisNow, POUR, weekOf, type MenuItem } from "./content";
import { createCup } from "./cup";
import { createCupFilm } from "./cupfilm";
import { stepAt } from "./cupscript";
import { LINKS, type PageId } from "./header";
import { BLOBS, createLava, type Blob } from "./lava";
import { createMenuCup, onCup, onPhoto, PHOTO } from "./menucup";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Papier hinter dem fotografierten Becher. Rundherum geht es in derselben Farbe weiter. */
const PAPER = "#f5dab1";

/** So viele Bildschirmhöhen dauert der Weg durch den Spiegel. */
export const THROUGH = 1.25;

export type Rect = { x: number; y: number; w: number; h: number; r: number };
/** Das Fenster im Spiegel: bei 0 genau das Glas, bei 1 der ganze Bildschirm. */
export function windowAt(glass: Rect, width: number, height: number, t: number): Rect {
  const s = smoothstep(0, 1, t);
  return { x: mix(glass.x, 0, s), y: mix(glass.y, 0, s), w: mix(glass.w, width, s), h: mix(glass.h, height, s), r: glass.r * (1 - s) + 60 * s * (1 - s) };
}

type Host = {
  base: string;
  root: HTMLElement;
  /** Scrollposition, an der die Fahrt durch den Laden zu Ende ist. */
  end(): number;
  /** Der mittlere Spiegel auf der Bühne und wie deutlich er gerade zu sehen ist. */
  mirror: HTMLElement;
  strength(): number;
  calm: MediaQueryList;
  /** Zum Anfang der Fahrt. */
  toStart(): void;
  drink: DrinkId;
  mark(id: PageId | "", reading: boolean, away: boolean): void;
  /** Die Kopfzeile, sie blendet Text in der Farbe des Grunds aus. */
  bar: HTMLElement;
};

/** Eine Szene legt für jede Kugel fest, wo sie sein will. */
type Scene = { box: HTMLElement; text?: boolean; ground: () => readonly number[]; blobs: (i: number, t: number) => Blob; stiff: number };
const NONE: Blob = { x: 0, y: 0, r: 0, tone: 0.5 };
const hex = (c: string): number[] => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
const DARK = hex("#2a120a"); // der Kaffee der Fußzeile, wie --espresso in page.css

export function createPage(host: Host) {
  const { base, root } = host;
  const t = () => PAGE[language()];
  const still = () => host.calm.matches;
  const narrow = matchMedia("(max-width: 899px) and (orientation: portrait), (max-width: 620px) and (min-height: 421px)"); // wie in page.css
  // Am Handy ist der Becher ein Film in Fotoqualität, bildschirmbreit. Entschieden wird das einmal beim Laden. Safari nennt da manchmal noch eine
  // Breite von 980 Pixeln, die Größe des Geräts selbst stimmt immer.
  const phone = narrow.matches || (screen.width < 900 && innerHeight > innerWidth);
  root.classList.toggle("phone", phone);
  let width = 1;
  let height = 1;

  // ---- Start: Begrüßung vor der Lavalampe ----
  const lava = el("canvas");
  lava.id = "lava";
  lava.setAttribute("aria-hidden", "true");
  const hello = el("h2", "huge", say(el("span"), () => t().hello[0]), " ", say(el("span"), () => t().hello[1]));
  const intro = el("div", "intro", say(el("p"), () => t().lead),
    el("div", "actions", say(button("pill", () => go("karte")), () => t().toMenu), say(button("pill light", () => go("besuch")), () => t().toVisit)));
  const hold = el("div", "hold", hello, intro);
  const start = el("section", "", hold);
  start.id = "start";

  // ---- Der Becher füllt sich ----
  let drink: DrinkId = host.drink;
  const step = el("div", "step", el("strong"), el("span"));
  const film = phone ? createCupFilm(base) : null;
  const cup = film ? null : createCup(base, step);
  const cupBox = (film ?? cup)!.element;
  cupBox.setAttribute("role", "img");
  const taste = el("p", "flavor");
  const choices = DRINKS.map((d) => {
    const b = button("", () => pick(d.id), POUR[d.id].short);
    b.setAttribute("role", "radio");
    b.value = d.id;
    return b;
  });
  const choice = el("div", "choice", ...choices);
  choice.setAttribute("role", "radiogroup");
  choice.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (DRINKS.findIndex((d) => d.id === drink) + step + DRINKS.length) % DRINKS.length;
    pick(DRINKS[next]!.id);
    choices[next]!.focus();
  });
  // Rutscht der Finger beim Tippen etwas, macht der Browser daraus ein Scrollen und der Knopf bekommt nichts mit. Kurze Tipper zählen trotzdem.
  let tap = { at: -Infinity, y: 0, x: 0, button: null as HTMLButtonElement | null };
  choice.addEventListener("touchstart", (e) => {
    const { clientX: x, clientY: y } = e.changedTouches[0]!;
    tap = { at: e.timeStamp, x, y, button: (e.target as Element).closest("button") };
  }, { passive: true });
  choice.addEventListener("touchend", (e) => {
    const { clientX: x, clientY: y } = e.changedTouches[0]!;
    if (tap.button && e.timeStamp - tap.at < 350 && Math.hypot(x - tap.x, y - tap.y) < 32) pick(tap.button.value as DrinkId);
  }, { passive: true });
  const ask = say(el("h2"), () => t().ask);
  const pour = el("section", "", film
    ? el("div", "hold", el("div", "glass", cupBox), ask, el("div", "told", step, choice)) // die Auswahl liegt unten, in Reichweite des Daumens
    : el("div", "hold", el("div", "ask", ask, choice, taste), el("div", "glass", cupBox, step)));
  pour.id = "becher";
  let shownStep = "";

  function pick(id: DrinkId): void {
    (film ?? cup)!.pick(id, still());
    drink = id;
    describe();
    choices.forEach((b) => {
      const on = b.value === id;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
  }
  /** Was neben dem Becher steht. */
  function describe(): void {
    const d = DRINKS.find((x) => x.id === drink)!;
    const text = d.text[language()];
    taste.replaceChildren(text.taste, el("br"), `${text.ingredients}. ${contains(language(), d.contains)}`);
    cupBox.setAttribute("aria-label", t().filling(d.name));
    choice.setAttribute("aria-label", t().drink);
    shownStep = "";
  }
  onLanguage(describe);

  // ---- Speisekarte mit dem Becher ----
  const menuCup = phone ? createMenuCup(`${base}seite/foto/`, PHOTO) : createMenuCup(`${base}seite/becher/`);
  menuCup.element.setAttribute("aria-hidden", "true");
  const tags = el("ul", "tags");
  const orb = el("div", "orb", el("i", "haze"), el("div", "mug", menuCup.element, tags));
  const rows: { item: MenuItem; row: HTMLButtonElement }[] = [];
  const groups = MENU.map((g) => el("div", "group", say(el("h3"), () => t().groups[g.id]), el("ul", "", ...g.items.map((item) => {
    const row = button("", () => { tappedAt = scrollY; serve(item); }, say(el("span", "name"), () => t().items[item.id][0]), say(el("span", "price"), () => euros(language(), item.price)),
      say(el("span", "what"), () => `${t().items[item.id][1]}. ${contains(language(), item.contains)}`.trim()));
    row.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") serve(item); });
    row.addEventListener("focus", () => { if (row.matches(":focus-visible")) serve(item); });
    rows.push({ item, row });
    return el("li", "", row);
  }))));
  const menu = el("section", "", el("div", "head", say(el("h2"), () => t().menu), say(el("p"), () => t().menuHint)),
    el("div", "cols", el("div", "list", ...groups, say(el("p", "note"), () => t().menuNote)), orb));
  menu.id = "karte";
  let served: MenuItem | null = null;
  let tappedAt = NaN; // Was angetippt wurde, bleibt stehen, bis wieder ein Stück gescrollt ist. Sonst wechselt die Zeile neben dem Becher es sofort zurück.

  function serve(item: MenuItem): void {
    if (item === served) return;
    served = item;
    rows.forEach((r) => {
      if (r.item === item) r.row.setAttribute("aria-current", "true");
      else r.row.removeAttribute("aria-current");
    });
    menuCup.show(pictureOf(item), still());
    tagIt();
  }
  const pictureOf = (item: MenuItem) => (phone ? item.id : item.cup);
  /** Schreibt an, was im Becher ist. */
  function tagIt(): void {
    tags.replaceChildren(...(served?.layers ?? []).map(([part, level]) => {
      const li = el("li", "", t().parts[part]);
      const { side, up } = phone ? onPhoto(level) : onCup(level);
      li.style.setProperty("--up", up.toFixed(3));
      li.style.setProperty("--side", side.toFixed(3));
      return li;
    }));
  }
  onLanguage(tagIt);

  // ---- Not far from Haven: Schrift, dann wird eine Kugel zur Karte ----
  const slogan = el("h2", "huge", el("span", "", "Not far"), " ", el("span", "", "from Haven."));
  slogan.lang = "en";
  const pin = el("div", "pin", image(`${base}h-zeichen.svg`));
  const plan = image(`${base}seite/karte.svg`, "", "plan");
  const credit = say(outside("credit", "https://www.openstreetmap.org/copyright"), () => t().credit);
  const sheet = el("div", "sheet", plan, pin);
  const map = el("div", "map", sheet, credit);
  const clock = el("p", "clock");
  const days = el("dl");
  const google = say(button("pill light", loadGoogle), () => t().loadMap);
  const week = say(button("text week", () => {
    days.classList.add("all");
    week.remove();
  }), () => t().allHours);
  const card = el("div", "card", el("h3", "", "Haven Coffee Club"), say(el("p"), () => t().where), clock, days, ...(phone ? [week] : []),
    el("div", "actions", say(outside("pill", MAPS), () => t().route), google), say(el("p", "note"), () => t().visitNote));
  const visit = el("section", "", el("div", "hold", slogan, map, card));
  visit.id = "besuch";

  /** Erst auf Wunsch, denn damit geht die IP-Adresse an Google. */
  function loadGoogle(): void {
    if (import.meta.env.VITE_ENTWURF === "ja") { // im privaten Link sind fremde Seiten gesperrt
      google.textContent = "Geht erst auf der echten Seite";
      return;
    }
    const frame = el("iframe");
    onLanguage(() => { frame.title = t().mapTitle; });
    frame.referrerPolicy = "no-referrer";
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups");
    frame.src = `https://www.google.com/maps?q=Paris&ll=48.8606,2.3376&z=14&output=embed&hl=${language()}`;
    sheet.replaceWith(frame);
    credit.remove();
    google.remove();
  }
  function tellTime(): void {
    const now = parisNow(new Date());
    clock.textContent = t().now(t().time(now.hour, now.minute)) + (!OPENED ? t().soon : now.open ? t().openUntil(now.until) : t().closed);
    clock.classList.toggle("now-open", OPENED && now.open);
    days.replaceChildren(...HOURS.map((h, i) => el("div", i === now.day ? "today" : "", el("dt", "", t().days[i]!), el("dd", "", t().hours(...h)))));
  }
  onLanguage(tellTime);
  onLanguage(() => { plan.alt = t().plan; });
  setInterval(tellTime, 20_000);

  // ---- Bewertungen ----
  const verdict = el("p", "verdict");
  verdict.setAttribute("aria-live", "polite");
  const stars = el("div", "stars", ...t().rating.map((_, i) => {
    const b = button("", () => rate(i), el("i"));
    onLanguage(() => b.setAttribute("aria-label", t().star(i + 1, t().rating[i]!)));
    b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") fill(i); });
    return b;
  }));
  stars.addEventListener("pointerleave", () => fill(rated));
  let rated = -1;
  let told = false; // hat schon getippt und liest, wie es nach der Eröffnung weitergeht
  function fill(n: number): void {
    [...stars.children].forEach((b, i) => b.classList.toggle("full", i <= n));
    told = false;
    comment(n);
  }
  function comment(n: number): void {
    verdict.textContent = n < 0 ? t().noRating : `${t().rating[n]}.${told ? ` ${t().afterRating}` : ""}`;
  }
  function rate(n: number): void {
    rated = n;
    fill(n);
    told = true;
    comment(n);
  }
  onLanguage(() => comment(rated));
  const reviews = el("section", "", el("div", "head", say(el("h2"), () => t().howWas), stars, verdict),
    el("ul", "voices", ...t().voices.map((_, i) => el("li", "", say(el("p"), () => t().voices[i]!), el("div", "who", el("i"), say(el("span"), () => t().guest(i + 1)), say(el("span", "from"), () => t().example))))));
  reviews.id = "bewertungen";

  // ---- Fußzeile ----
  const imprint = dialog(() => t().imprint, () => t().imprintRows);
  const privacy = dialog(() => t().privacy, () => t().privacyRows);
  const jump = ([id, key]: (typeof LINKS)[number]) => {
    const a = say(el("a"), () => t().nav[key]);
    a.href = `#${id}`;
    a.addEventListener("click", (e) => { e.preventDefault(); go(id); });
    return a;
  };
  const line = (text: () => string) => say(el("span"), text);
  const column = (title: () => string, ...lines: Node[]) => el("div", "", say(el("h3"), title), el("ul", "", ...lines.map((n) => el("li", "", n))));
  const lakeCanvas = el("canvas", "lake");
  lakeCanvas.setAttribute("aria-hidden", "true");
  const bye = say(el("p", "bye"), () => t().bye);
  const foot = el("footer", "",
    lakeCanvas,
    bye,
    el("div", "columns",
      column(() => t().nav.visit, line(() => t().address),
        ...(OPENED ? weekOf(HOURS).map(([a, b, h]) => line(() => `${a === b ? t().days[a]! : t().fromTo(t().days[a]!, t().days[b]!)}, ${t().hours(...h)}`)) : [line(() => t().opening), line(() => t().hoursFollow)]),
        say(outside("", MAPS), () => t().maps)),
      column(() => t().site, ...LINKS.map(jump)),
      column(() => t().contact, outside("", INSTAGRAM, "Instagram"), line(() => t().mail)),
      column(() => t().legal, say(button("text", () => imprint.showModal()), () => t().imprint), say(button("text", () => privacy.showModal()), () => t().privacy))),
    el("div", "sign", image(`${base}wortmarke.svg`, "Haven Coffee Club")),
    el("div", "last", el("span", "", `© ${new Date().getFullYear()} Haven Coffee Club`), say(button("text", () => go("rundgang")), () => t().back)));

  function dialog(title: () => string, lines: () => [string, string][]): HTMLDialogElement {
    const list = el("dl");
    const head = say(el("h2"), title);
    head.tabIndex = -1;
    head.autofocus = true; // sonst springt das Fenster beim Öffnen nach unten zum Knopf
    const d = el("dialog", "", head, list, say(button("pill", () => d.close()), () => t().nav.close));
    onLanguage(() => {
      list.replaceChildren(...lines().map(([k, v]) => el("div", "", el("dt", "", k), el("dd", "", v))));
      d.setAttribute("aria-label", title());
    });
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    return d;
  }

  const cover = el("div", "cover");
  root.append(start, pour, menu, visit, reviews, foot);
  root.before(lava);
  root.after(imprint, privacy, cover);
  pick(drink);
  serve(MENU[1]!.items[1]!);

  // ---- Lavalampe: Wo die Kugeln in jedem Abschnitt sind ----
  const fluid = createLava(lava);
  document.documentElement.classList.toggle("dry", fluid === null);
  fluid?.addWords(hello, [...hello.children] as HTMLElement[]);
  fluid?.addWords(slogan, [...slogan.children] as HTMLElement[]);
  const unit = () => Math.sqrt(width * height);
  /** Eine Bewegung, die ruckweise ankommt, weich nachziehen. Weite Sprünge gehen sofort. */
  const glide = (from: number, to: number, far: number) => still() || Math.abs(to - from) > far || Math.abs(to - from) < 0.0004 ? to : from + (to - from) * (1 - Math.exp(-tickTime * 13));

  // ---- Wo alles liegt: einmal gemessen, beim Scrollen nur noch gerechnet. In jedem Bild neu zu messen hält Handys auf. ----
  type Place = { top: number; height: number };
  const places = new Map<HTMLElement, Place>();
  /** Teile, die mit ihrem Abschnitt stehen bleiben: Lage im angehefteten Kasten. */
  const parts = new Map<HTMLElement, { section: HTMLElement; sticky: boolean; off: number; box: number; x: number; y: number; w: number; h: number }>();
  let scrolled = 0;
  let rowsAt: number[] = []; // Mitte jeder Zeile der Speisekarte, ab Anfang des Abschnitts
  let orbAt = { top: 0, stick: 0, height: 0, last: 0 }; // last: tiefer als bis hierhin rutscht der Becher am Handy nicht mit
  /** Was am Handy hinter dem Becher verschwindet, mit der Oberkante seiner Schrift, ab Anfang des Abschnitts. */
  const passers = [...menu.querySelectorAll<HTMLElement>(".group h3, .group button, .note")].map((e) => ({ e, top: 0, seen: 1 }));
  let byeAt = Infinity; // So weit unter dem Anfang der Fußzeile beginnt ihr Gruß, falls er am Ende der Seite unter der Kopfzeile läge
  let barAt = 0; // Höhe der Kopfzeile
  let free = 20; // Rand der Seite: So weit dürfen Kugeln neben Text ins Bild
  function measure(): void {
    const y = scrollY;
    for (const box of [start, pour, menu, visit, reviews, foot]) {
      const r = box.getBoundingClientRect();
      places.set(box, { top: r.top + y, height: r.height });
    }
    for (const [part, section] of [[hello, start], [cupBox, pour], [slogan, visit]] as const) {
      const holder = section.firstElementChild as HTMLElement;
      const h = holder.getBoundingClientRect();
      const r = part.getBoundingClientRect();
      parts.set(part, { section, sticky: getComputedStyle(holder).position === "sticky", off: h.top + y - places.get(section)!.top, box: h.height, x: r.left, y: r.top - h.top, w: r.width, h: r.height });
    }
    const from = places.get(menu)!.top;
    rowsAt = rows.map(({ row }) => { const r = row.getBoundingClientRect(); return r.top + r.height / 2 + y - from; });
    orbAt = { top: orb.parentElement!.getBoundingClientRect().top + y - from, stick: Number.parseFloat(getComputedStyle(orb).top) || 0, height: orb.offsetHeight, last: orb.parentElement!.getBoundingClientRect().bottom + y - from };
    for (const p of passers) p.top = p.e.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(p.e).paddingTop) + y - from;
    free = Number.parseFloat(getComputedStyle(menu).paddingLeft);
    const end = foot.getBoundingClientRect();
    const greeting = bye.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(bye).paddingTop) - end.top;
    barAt = host.bar.offsetHeight;
    byeAt = height - end.height + greeting < barAt ? greeting : Infinity;
  }
  /** Lage eines Abschnitts im Fenster. */
  const at = (box: HTMLElement) => {
    const p = places.get(box)!;
    const top = p.top - scrolled;
    return { top, bottom: top + p.height, height: p.height };
  };
  /**
   * Wo ein Teil im Fenster steht, solange sein Abschnitt angeheftet ist. Die Leinwand zeichnet immer an diese Stelle, auch während der
   * Abschnitt herein- oder hinausscrollt: Das Handy scrollt sofort, die Leinwand erst ein paar Bilder später. Was mitlaufen soll, wackelt also.
   */
  const partAt = (part: HTMLElement) => {
    const p = parts.get(part)!;
    return { x: p.x, y: p.y + (p.sticky ? 0 : at(p.section).top + p.off), w: p.w, h: p.h };
  };
  /** Wie weit ein Abschnitt schon da ist und wie weit er schon wieder hinaus ist, je 0 bis 1. */
  const come = (box: HTMLElement) => clamp(1 - at(box).top / height);
  const left = (box: HTMLElement) => clamp(1 - at(box).bottom / height);
  // Anteil der Breite, Größe, Startpunkt, Tempo, Farbe
  const FLOAT: [number, number, number, number, number][] = [
    [0.74, 0.165, 0.4, 0.13, 0.42], [0.24, 0.125, 2.6, 0.11, 0.3], [0.52, 0.1, 4.4, 0.15, 0.56], [0.9, 0.09, 3.3, 0.17, 0.7], [0.08, 0.075, 5.4, 0.16, 0.6],
    [0.62, 0.055, 1.3, 0.22, 0.24], [0.38, 0.05, 0.2, 0.2, 0.74], [0.82, 0.045, 5.8, 0.24, 0.16], [0.16, 0.035, 1.9, 0.27, 0.45], [0.46, 0.03, 3.9, 0.29, 0.62],
  ];
  const lamp = (i: number, t: number): Blob => {
    const [x, big, phase, speed, tone] = FLOAT[i]!;
    const r = height > width ? big * 0.82 : big;
    const a = phase + t * speed;
    return { x: width * (x + 0.035 * Math.sin(a * 2.3 + i)), y: height * (0.52 - 0.6 * Math.cos(a)), r: unit() * r * (1 + 0.07 * Math.sin(a * 3.1)), tone };
  };
  /** Kleine Kugeln am Rand, damit Text lesbar bleibt. Sie schweben im Fenster, der Text zieht an ihnen vorbei. */
  const edge = (i: number, t: number): Blob => {
    if (i < 1 || i > 4) return { ...lamp(i, t), r: 0 };
    const [, r, phase, speed, tone] = FLOAT[i]!;
    const right = i % 2 === 1;
    const y = height * (0.02 + 0.22 * i + 0.05 * Math.sin(phase + t * speed * 1.6));
    const size = Math.min(unit() * r * 0.62, free * 1.5);
    const out = Math.max(size - free * 0.62, size * 0.12) + 5 * Math.sin(t * speed * 3 + i);
    return { x: right ? width + out : -out, y, r: size, tone };
  };
  let visitAt = 0; // wie weit die Karte ist, weich nachgezogen
  const target = () => { // Mitte und Größe der Kugel, die zur Karte wird
    const q = visitAt;
    const open = smoothstep(0.44, 0.76, q);
    const far = Math.hypot(width, height) * 0.62;
    const from = Math.max(1.18, 1.03 + (unit() * 0.2) / width); // am Anfang ganz draußen, sonst läge sie auf den Preisen
    return { q, open, x: width * mix(mix(from, 0.5, smoothstep(0, 0.44, q)), 0.5, open), y: height * mix(0.6, 0.5, open), r: mix(unit() * 0.2, far, open * open) };
  };
  const scenes: Scene[] = [
    { box: start, ground: () => hex("#fff7e8"), stiff: 0, blobs: lamp },
    {
      box: pour, ground: () => hex(film ? PAPER : POUR[drink].ground), stiff: 0.35,
      blobs(i, t) {
        if (film) return { ...lamp(i, t), r: 0 }; // am Handy füllt das Foto den Bildschirm
        const g = partAt(cupBox);
        if (i === 0) return { x: g.x + g.w / 2, y: g.y + g.h * 0.56 + 10 * Math.sin(t * 0.7), r: Math.min(g.h * 0.41, width * 0.42) * (1 - smoothstep(0, 0.42, left(pour))), tone: POUR[drink].ball };
        if (i > 3) return { ...lamp(i, t), r: 0 };
        // Drei kleine lösen sich links und oben aus der großen und sinken wieder hinein. Rechts steht der Text.
        const a = [0, 2.75, 3.95, 4.9][i]! + 0.16 * Math.sin(t * 0.21 + i * 2);
        const big = Math.min(g.h * 0.41, width * 0.42);
        const far = big * (1.12 + 0.24 * Math.sin(t * (0.3 + 0.05 * i) + i * 2.1));
        const r = big * [0, 0.17, 0.11, 0.14][i]!;
        const y = g.y + g.h * 0.56 + Math.sin(a) * far;
        return { x: g.x + g.w / 2 + Math.cos(a) * far, y: narrow.matches ? Math.max(y, g.y + r + 6) : y, r, tone: [0, 0.5, 0.72, 0.62][i]! }; // hochkant steht über dem Becher Text
      },
    },
    { box: menu, text: true, ground: () => hex(phone ? PAPER : "#fbeace"), stiff: 0.6, blobs: edge },
    {
      box: visit, ground: () => hex("#f6ddb5"), stiff: 0.7,
      blobs(i, t) {
        const { q, open, x, y, r } = target();
        if (i === 0) return { x, y, r: q > 0.82 ? 0 : r, tone: 0.3 };
        const gone = 1 - smoothstep(0, 0.5, open);
        if (i === 1) return { x: width * (-0.12 + 0.62 * smoothstep(0.02, 0.4, q)), y: height * (0.4 + 0.05 * Math.sin(t * 0.6)), r: unit() * 0.13 * gone, tone: 0.5 };
        if (i > 5) return { ...lamp(i, t), r: lamp(i, t).r * gone };
        return { ...lamp(i, t), r: lamp(i, t).r * 0.62 * gone };
      },
    },
    { box: reviews, text: true, ground: () => hex("#fff7e8"), stiff: 0.6, blobs: edge },
    { box: foot, ground: () => hex("#fff7e8"), stiff: 0.6, blobs: (i, t) => ({ ...lamp(i, t), r: 0 }) }, // hier ist der See, er hat seine eigene Leinwand
  ];

  // ---- Der Kaffeesee der Fußzeile ----
  const lake = fluid && createLava(lakeCanvas, 90);
  const LAKE = { height: 440, level: 306 }; // wie .lake in page.css
  const drops: Blob[] = FLOAT.map(() => ({ ...NONE }));
  /** Kugeln steigen langsam aus dem Kaffee auf und sinken zurück. Hängt nur von der Zeit ab, nie vom Scrollen. */
  function pourLake(): void {
    FLOAT.forEach(([x, big, phase, speed], i) => {
      const r = Math.min(unit(), 900) * big * 0.55;
      const up = Math.sin(phase + clockwork * speed * 1.5);
      drops[i] = { x: width * (x + 0.02 * Math.sin(clockwork * speed + i)), y: LAKE.level + 34 - up * Math.min(unit() * 0.13, 110), r, tone: 0.02 };
    });
    lake?.draw(drops, { time: clockwork, pool: LAKE.level, back: hex("#fff7e8"), text: null, lens: 0 });
  }
  const blobs: Blob[] = Array.from({ length: BLOBS }, () => ({ ...NONE }));
  const pointer = { x: -1e4, y: -1e4 };
  if (matchMedia("(any-hover: hover)").matches) addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  document.addEventListener("pointerleave", () => { pointer.x = pointer.y = -1e4; });

  function progress(box: HTMLElement): number {
    const r = at(box);
    return clamp(-r.top / Math.max(1, r.height - height));
  }

  let clockwork = 0; // Zeit der Lavalampe, steht bei „Bewegung reduzieren“
  let settled = false;
  let tint = "";
  // Kommt das Gerät nicht mit, wird gröber gerechnet. Bringt das nichts (Stromsparen erlaubt nur 30 Bilder), gilt wieder volle Schärfe.
  const pace = { sum: 0, count: 0, before: 0, tries: 0 };
  // Die Zeichenfläche umzustellen hält die Seite kurz auf und leert sie. Deshalb erst, wenn nichts mehr scrollt, und gleich danach wird neu gezeichnet.
  let share = 1;
  let wish = 1;
  let calm = 0; // so lange steht die Seite schon still, Sekunden
  function sharpen(): void {
    if (wish === share || calm < 0.2) return;
    share = wish;
    fluid?.setQuality(share);
    lake?.setQuality(share);
  }
  /** Farbe unter Kopfleiste und Becher. Nur dort setzen, wo sie gebraucht wird, und nur wenn sie sich ändert: Sonst rechnet der Browser die ganze Seite neu. */
  // Als eigene Teile und nicht als Variable für ::before: Dort zeichnet Safari den Verlauf in der alten Farbe weiter.
  host.bar.prepend(el("i", "haze"));
  const hazes = [host.bar, orb].map((e) => e.querySelector<HTMLElement>(".haze")!);
  const colour = (next: string) => {
    if (next !== tint) for (const e of hazes) e.style.backgroundColor = tint = next;
  };
  function watchPace(dt: number): void {
    if (!fluid || pace.tries > 3 || wish !== share) return;
    pace.sum += dt;
    if (++pace.count < 30) return;
    const mean = pace.sum / pace.count;
    pace.sum = pace.count = 0;
    if (mean < 0.021) return;
    if (pace.before && mean > pace.before * 0.93) {
      pace.tries = 9;
      wish = 1;
      return;
    }
    pace.before = mean;
    pace.tries++;
    wish = 0.78 ** pace.tries;
  }
  let skipped = 0; // Zeit seit dem letzten Zeichnen
  let restless = 0; // so weit waren die Kugeln zuletzt noch von ihrem Platz weg, Pixel
  function pourLava(dt: number): void {
    if (!fluid) return;
    // Ganz verdeckt von Stadtplan oder Fußzeile: nichts zu zeichnen
    const v = at(visit);
    const f = at(foot);
    // Am Ende der Seite schaut am iPhone unter der Leiste des Browsers hervor, was dahinter liegt. Dort soll es dunkel weitergehen.
    lava.classList.toggle("done", f.bottom < height + 8 && f.top < -140);
    if (f.top < -140) colour("var(--espresso)");
    if (f.top < -140 || (v.top <= 0 && v.bottom >= height && target().open >= 1)) {
      settled = false;
      return;
    }
    const shares: number[] = scenes.map((s) => {
      const r = at(s.box);
      return clamp((Math.min(r.bottom, height) - Math.max(r.top, 0)) / height);
    });
    if (!shares.some((v) => v > 0)) shares[0] = 1; // noch im Spiegel
    const sum = shares.reduce((a, b) => a + b, 0);
    const back = [0, 0, 0];
    let stiff = 0;
    scenes.forEach((s, k) => {
      const g = s.ground();
      for (let c = 0; c < 3; c++) back[c]! += (g[c]! * shares[k]!) / sum;
      stiff += (s.stiff * shares[k]!) / sum;
    });
    // Neben Text wandern die Kugeln nicht hinüber, sonst lägen sie auf der Schrift: Sie schrumpfen und wachsen am neuen Ort wieder.
    const beside = scenes.some((s, k) => s.text && shares[k]! > 0);
    const main = shares.indexOf(Math.max(...shares));
    // Neben Text ziehen die Kugeln so langsam, dass jedes zweite Bild reicht. Das lässt dem Handy Luft zum Scrollen.
    // Wandern sie gerade in den nächsten Abschnitt, zählt aber jedes Bild, sonst sieht man sie springen.
    skipped += dt;
    if (scenes[main]!.text && skipped < 0.03 && restless < 6) return;
    restless = 0;
    dt = skipped;
    skipped = 0;
    const other = scenes.findIndex((s, k) => !s.text && shares[k]! > 0);
    const grown = beside ? smoothstep(0.08, 0.75, Math.abs((2 * shares[main]!) / sum - 1)) : 1;
    for (let i = 0; i < BLOBS; i++) {
      const want = { x: 0, y: 0, r: 0, tone: 0 };
      scenes.forEach((s, k) => {
        // Die größte Kugel gehört zum Becher oder zur Karte und bleibt bei ihnen
        const w = beside ? Number(k === (i === 0 && other >= 0 ? other : main)) : shares[k]! / sum;
        if (w <= 0) return;
        const b = s.blobs(i, clockwork);
        want.x += b.x * w;
        want.y += b.y * w;
        want.r += b.r * w;
        want.tone += b.tone * w;
      });
      if (i > 0) want.r *= grown;
      // Ohne Bewegung liegt die Schrift fest über den Kugeln, dann sind sie hell genug zum Lesen
      if (still() && scenes[main]!.box !== foot) want.tone = Math.max(want.tone, 0.86);
      if (want.r < 5) want.r = 0;
      // Die Maus schiebt die Kugeln sanft beiseite
      const dx = want.x - pointer.x;
      const dy = want.y - pointer.y;
      const far = Math.hypot(dx, dy);
      const reach = want.r + 150;
      if (far < reach && far > 1 && i !== 0) {
        const push = (1 - far / reach) * 90;
        want.x += (dx / far) * push;
        want.y += (dy / far) * push;
      }
      const b = blobs[i]!;
      if (want.r > 0) restless = Math.max(restless, Math.abs(want.x - b.x), Math.abs(want.y - b.y));
      const k = settled && !still() ? 1 - Math.exp(-dt * mix(2.2 + 1.6 * (i % 3), 26, stiff)) : 1;
      b.x += (want.x - b.x) * k;
      b.y += (want.y - b.y) * k;
      b.r += (want.r - b.r) * k;
      b.tone += (want.tone - b.tone) * k;
    }
    settled = true;
    const sloganNear = v.top < height && !still();
    const helloShown = still() ? 0 : smoothstep(0.62, 0.95, seenOpen) * smoothstep(-0.03, 0.1, at(start).bottom / height - 1); // weg, bevor sich der Text darunter darüberschiebt
    const sloganShown = smoothstep(0.62, 0.95, come(visit)) * (1 - smoothstep(0.62, 0.72, visitAt));
    const words = partAt(sloganNear ? slogan : hello);
    sharpen();
    fluid.draw(blobs, {
      time: clockwork, pool: Infinity, back,
      text: { index: Number(sloganNear), x: words.x, y: words.y, alpha: sloganNear ? sloganShown : helloShown }, lens: Math.min(26, unit() * 0.026),
    });
    const under = 1 - smoothstep(40, 100, f.top); // so weit liegt der Kaffeesee schon unter der Kopfleiste
    colour(`rgb(${back.map((c, i) => Math.round(mix(c, DARK[i]!, under))).join(" ")})`);
    if (!scenes[main]!.text) watchPace(dt);
  }

  /** Wie weit das Fenster im Spiegel offen ist, 0 bis 1. */
  const opened = () => clamp((scrolled - host.end()) / (height * THROUGH));
  let seenOpen = 0; // dasselbe, weich nachgezogen: So weit ist es zu sehen

  let clip = "";
  let windowed = "";
  function openWindow(): void {
    const t = seenOpen = glide(seenOpen, opened(), 0.6);
    const seen = t > 0 ? 1 : host.strength();
    const key = `${t} ${seen} ${width} ${height}`;
    if (key === windowed) return;
    windowed = key;
    lava.style.visibility = seen > 0 ? "visible" : "hidden";
    lava.style.opacity = seen.toFixed(3);
    hold.style.visibility = t > 0.25 ? "visible" : "hidden";
    intro.style.opacity = hello.style.opacity = smoothstep(0.62, 0.95, t).toFixed(3);
    hold.inert = t < 0.9;
    let next = "none";
    if (t < 1 && seen > 0) {
      const m = host.mirror.getBoundingClientRect();
      const w = windowAt({ x: m.left, y: m.top, w: m.width, h: m.height, r: m.width * 0.075 }, width, height, t);
      next = `inset(${w.y.toFixed(1)}px ${(width - w.x - w.w).toFixed(1)}px ${(height - w.y - w.h).toFixed(1)}px ${w.x.toFixed(1)}px round ${w.r.toFixed(1)}px)`;
    }
    if (next !== clip) lava.style.clipPath = hold.style.clipPath = clip = next;
  }

  let row = -1;
  let passing = 0;
  let before = 0; // Scrollposition im Bild davor
  /** Becher, die gerade weit weg sind, aus dem Bild nehmen. Sonst zeichnet der Browser ihre vielen Schichten auf der ganzen Seite mit. */
  let cupsAway = "";
  function restCups(): void {
    const away = `${!near(pour)} ${!near(menu)}`;
    if (away === cupsAway) return;
    cupsAway = away;
    (film ?? cup)!.rest(!near(pour));
    orb.style.visibility = near(menu) ? "" : "hidden";
  }
  function sections(): void {
    if (near(pour)) {
      const { top, height: long } = at(pour);
      const way = -top / Math.max(1, long - height);
      film?.update(way, still());
      cup?.update(way, tickTime, still());
      const n = film ? Math.max(film.shown - 1, 0) : stepAt(Math.round(cup!.at));
      if (shownStep !== drink + n) {
        shownStep = drink + n;
        const [title, text] = t().steps[POUR[drink].steps[n]!];
        const d = DRINKS.find((x) => x.id === drink)!;
        step.firstElementChild!.textContent = title;
        step.lastElementChild!.textContent = film && n === 3 ? `${d.text[language()].taste} ${contains(language(), d.contains)}` : text;
        if (film && !still()) step.animate({ opacity: [0, 1] }, { duration: 500, easing: "ease-out" });
      }
      step.classList.toggle("on", film ? film.shown > 0 : cup!.at > 3);
    }
    if (near(menu)) {
      if (narrow.matches && rows.length) { // am Handy wählt das Scrollen: die Zeile knapp unter dem Becher
        if (Math.abs(scrollY - tappedAt) >= 60) tappedAt = NaN;
        const { top } = at(menu);
        const line = Math.max(top + orbAt.top, orbAt.stick) + orbAt.height + 70;
        // Zeilen blenden als Ganzes aus, kurz bevor sie den Becher erreichen. Sonst schnitte er mitten durch die Buchstaben.
        const edge = Math.min(line - 70, top + orbAt.last);
        for (const p of passers) {
          const seen = Math.round(smoothstep(-20, 0, top + p.top - edge) * 50) / 50;
          if (seen !== p.seen) p.e.style.opacity = seen === 1 ? "" : String(seen);
          p.seen = seen;
        }
        let best = 0;
        let gap = Infinity;
        rowsAt.forEach((middle, i) => {
          const d = Math.abs(top + middle - line);
          if (d < gap) [best, gap] = [i, d];
        });
        // Erst wechseln, wenn die Zeile einen Moment stehen bleibt. Beim schnellen Wischen huschen sonst alle neun Getränke durch.
        passing = best === row ? passing + tickTime : 0;
        row = best;
        // Mitten in einer schnellen Wischbewegung bleibt der Becher, wie er ist. Er wechselt, wenn sie ausläuft.
        const slow = Math.abs(scrolled - before) < height * tickTime * 0.9;
        if (Number.isNaN(tappedAt) && gap < 200 && ((passing > 0.09 && slow) || passing > 0.5 || still())) serve(rows[best]!.item);
      } else for (const p of passers) if (p.seen !== 1) { // Fenster wurde breit gezogen: Becher und Liste stehen nebeneinander
        p.seen = 1;
        p.e.style.opacity = "";
      }
    }
    visitAt = glide(visitAt, progress(visit), 0.4);
    if (near(visit)) {
      const { q, open, x, y, r } = target();
      const ring = Math.max(r - unit() * 0.022, 0);
      const shown = still() || !fluid ? 1 : open;
      map.style.visibility = shown > 0 ? "visible" : "hidden";
      if (shown > 0) {
        if (phone) map.style.opacity = Math.min(shown / 0.12, 1).toFixed(3); // die Karte erscheint in der Kugel, statt auf einmal da zu sein
        map.style.clipPath = shown >= 1 ? "none" : `circle(${ring.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`;
        sheet.style.scale = mix(1.7, 1.04, shown).toFixed(4);
      }
      const ready = still() || !fluid || q > 0.8;
      card.classList.toggle("on", ready);
      pin.classList.toggle("on", ready);
      card.inert = !ready;
    }
  }
  const near = (box: HTMLElement) => {
    const r = at(box);
    return r.top < height * 1.3 && r.bottom > -height * 0.3;
  };

  function where(): PageId | "" {
    if (opened() < 0.5) return "rundgang";
    const middle = height * 0.5;
    for (const [box, id] of [[menu, "karte"], [visit, "besuch"], [reviews, "bewertungen"]] as const) {
      const r = at(box);
      if (r.top <= middle && r.bottom > middle) return id;
    }
    const cupTop = at(pour);
    return cupTop.top <= middle && cupTop.bottom > middle ? "karte" : "";
  }

  /** Läuft gerade Text unter der Kopfzeile durch? */
  const underBar = () => opened() >= 1 && [menu, reviews, foot].some((box) => {
    const r = at(box);
    return r.top < 40 && r.bottom > 90;
  });

  /** Am Ende der Seite macht die Kopfzeile Platz, wenn die Fußzeile sonst nicht ganz zu sehen wäre. */
  const yields = () => at(foot).top + byeAt < barAt;

  const topOf = (id: PageId): number => {
    if (id === "rundgang") return 0;
    const box = { karte: menu, besuch: visit, bewertungen: reviews }[id];
    const r = box.getBoundingClientRect();
    // Am Handy beginnt der Abschnitt knapp über der Überschrift, sie soll frei unter der Kopfzeile stehen
    if (phone && id === "karte") return scrollY + box.querySelector("h2")!.getBoundingClientRect().top - barAt - 14;
    return scrollY + r.top + (id === "besuch" && !still() ? (r.height - height) * 0.86 : 0);
  };

  /** Kurze Wege rollen, lange (aus dem Laden heraus oder zurück) werden kurz mit Kaffee überdeckt. */
  function go(id: PageId): void {
    const to = topOf(id);
    const jumpNow = () => (id === "rundgang" ? host.toStart() : scrollTo({ top: to, behavior: "instant" }));
    if (still()) return jumpNow();
    if (id !== "rundgang" && Math.abs(to - scrollY) < height * 3.2) return scrollTo({ top: to, behavior: "smooth" });
    cover.classList.add("on");
    setTimeout(() => {
      jumpNow();
      settled = false;
      setTimeout(() => cover.classList.remove("on"), 90);
    }, 380);
  }

  new ResizeObserver(() => { if (laidOut) measure(); }).observe(root); // etwa wenn die Schrift geladen ist
  let tickTime = 0;
  let laidOut = false;
  let prepared = false;
  return {
    go,
    /** Ganz durch den Spiegel, die Bühne darunter ist verdeckt. */
    get covers() { return seenOpen >= 1; },
    get past() { return scrollY - host.end(); },
    /** Alle Becher holen, zuerst die neun kleinen Bilder der Speisekarte. */
    prepare(): void {
      if (prepared) return;
      prepared = true;
      menuCup.prepare(rows.map((r) => pictureOf(r.item)));
      (film ?? cup)!.prepare();
    },
    /** Merkt sich, welcher Abschnitt oben steht, und stellt ihn nach dem Drehen des Geräts wieder her. */
    anchor(): (() => void) | null {
      if (!laidOut || opened() < 1) return null;
      const box = scenes.map((s) => s.box).find((b) => b.getBoundingClientRect().bottom > 0) ?? start;
      const r = box.getBoundingClientRect();
      const part = -r.top / r.height;
      return () => {
        const n = box.getBoundingClientRect();
        scrollTo({ top: scrollY + n.top + n.height * part, behavior: "instant" });
      };
    },
    resize(w: number, h: number): void {
      width = w;
      height = h;
      laidOut = true;
      settled = false;
      fluid?.resize(w, h);
      lake?.resize(w, LAKE.height);
      measure();
      pourLake(); // schon fertig, bevor jemand unten ankommt
    },
    /** Text hat sich geändert (Schrift geladen, andere Sprache): neu messen und die große Schrift neu malen. */
    written(): void {
      if (!laidOut) return;
      measure();
      fluid?.rewrite();
    },
    /** y: Scrollposition. Sie hier selbst zu lesen, nachdem schon etwas verändert wurde, ließe den Browser alles doppelt berechnen. */
    update(dt: number, y: number): void {
      tickTime = dt;
      before = scrolled;
      scrolled = y;
      calm = y === before ? calm + dt : 0;
      openWindow();
      host.mark(where(), underBar(), yields());
      restCups();
      if (lava.style.visibility === "hidden" || document.hidden) return;
      if (!still()) clockwork += dt;
      sections();
      pourLava(dt);
      if (at(foot).top < height + 320) pourLake();
    },
  };
}
