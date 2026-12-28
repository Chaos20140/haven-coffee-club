/**
 * Die Seite hinter dem Spiegel. Der mittlere Spiegel am Ende der Fahrt wird zum Fenster: Darin blubbert schon die Lavalampe,
 * beim Weiterscrollen wächst das Fenster auf den ganzen Bildschirm. Danach Becher, Speisekarte, Besuch, Bewertungen, Fußzeile.
 */
import "./page.css";
import { DRINKS, INSTAGRAM, type DrinkId } from "../content";
import { button, el, image, outside } from "../dom";
import { smoothstep } from "../timeline";
import { DAYS, HOURS, IMPRINT, MAPS, MENU, OPENED, parisNow, POUR, PRIVACY, RATING, REVIEWS, type MenuItem } from "./content";
import { createCup, LAST, stepAt } from "./cup";
import type { PageId } from "./header";
import { BLOBS, createLava, type Blob } from "./lava";
import { createMenuCup, onCup } from "./menucup";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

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
  mark(id: PageId | "", reading: boolean): void;
};

/** Eine Szene legt für jede Kugel fest, wo sie sein will. */
type Scene = { box: HTMLElement; text?: boolean; ground: () => readonly number[]; blobs: (i: number, t: number) => Blob; stiff: number };
const NONE: Blob = { x: 0, y: 0, r: 0, tone: 0.5 };
const hex = (c: string): number[] => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));

export function createPage(host: Host) {
  const { base, root } = host;
  const still = () => host.calm.matches;
  const narrow = matchMedia("(max-width: 899px) and (orientation: portrait), (max-width: 620px)"); // wie in page.css
  let width = 1;
  let height = 1;

  // ---- Start: Begrüßung vor der Lavalampe ----
  const lava = el("canvas");
  lava.id = "lava";
  lava.setAttribute("aria-hidden", "true");
  const hello = el("h2", "huge", el("span", "", "Schön, dass"), " ", el("span", "", "du da bist."));
  const intro = el("div", "intro", el("p", "", "Kaffee, Matcha und ein Platz für dich. Bald in Paris."),
    el("div", "actions", button("pill", () => go("karte"), "Speisekarte ansehen"), button("pill light", () => go("besuch"), "So findest du uns")));
  const hold = el("div", "hold", hello, intro);
  const start = el("section", "", hold);
  start.id = "start";

  // ---- Der Becher füllt sich ----
  let drink: DrinkId = host.drink;
  const cupCanvas = el("canvas");
  cupCanvas.width = 600;
  cupCanvas.height = 844;
  cupCanvas.setAttribute("role", "img");
  const cup = createCup(cupCanvas, base);
  const taste = el("p", "flavor");
  const choices = DRINKS.map((d) => {
    const b = button("", () => pick(d.id), POUR[d.id].short);
    b.setAttribute("role", "radio");
    b.value = d.id;
    return b;
  });
  const choice = el("div", "choice", ...choices);
  choice.setAttribute("role", "radiogroup");
  choice.setAttribute("aria-label", "Getränk");
  choice.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (DRINKS.findIndex((d) => d.id === drink) + step + DRINKS.length) % DRINKS.length;
    pick(DRINKS[next]!.id);
    choices[next]!.focus();
  });
  const step = el("div", "step", el("strong"), el("span"));
  const glass = el("div", "glass", cupCanvas, step);
  const pour = el("section", "", el("div", "hold", el("div", "ask", el("h2", "", "Was trinkst du heute?"), choice, taste), glass));
  pour.id = "becher";
  let shownStep = "";

  function pick(id: DrinkId): void {
    cup.pick(id, still());
    drink = id;
    const d = DRINKS.find((x) => x.id === id)!;
    const text = d.text.de;
    taste.replaceChildren(text.taste, el("br"), `${text.ingredients}. Enthält ${text.allergens.replace(", ", " und ")}.`);
    cupCanvas.setAttribute("aria-label", `Ein Becher ${d.name}, der sich beim Scrollen füllt`);
    choices.forEach((b) => {
      const on = b.value === id;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    shownStep = "";
  }

  // ---- Speisekarte mit dem Becher ----
  const menuCanvas = el("canvas");
  menuCanvas.setAttribute("aria-hidden", "true");
  const menuCup = createMenuCup(menuCanvas, base);
  const tags = el("ul", "tags");
  const orb = el("div", "orb", el("div", "mug", menuCanvas, tags));
  const rows: { item: MenuItem; row: HTMLButtonElement }[] = [];
  const groups = MENU.map((g) => el("div", "group", el("h3", "", g.group), el("ul", "", ...g.items.map((item) => {
    const row = button("", () => serve(item), el("span", "name", item.name), el("span", "price", `${item.price} €`),
      el("span", "what", item.what + (item.allergens ? `. Enthält ${item.allergens.replace(", ", " und ")}.` : ".")));
    row.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") serve(item); });
    row.addEventListener("focus", () => { if (row.matches(":focus-visible")) serve(item); });
    rows.push({ item, row });
    return el("li", "", row);
  }))));
  const menu = el("section", "", el("div", "head", el("h2", "", "Speisekarte"), el("p", "", "Der Becher zeigt dir, was drin ist.")),
    el("div", "cols", el("div", "list", ...groups, el("p", "note", "Beispielkarte. Getränke, Preise und Allergene trägt das Café noch ein.")), orb));
  menu.id = "karte";
  let served: MenuItem | null = null;

  function serve(item: MenuItem): void {
    if (item === served) return;
    served = item;
    rows.forEach((r) => {
      if (r.item === item) r.row.setAttribute("aria-current", "true");
      else r.row.removeAttribute("aria-current");
    });
    menuCup.show(item.cup);
    tags.replaceChildren(...item.layers.map(([name, level]) => {
      const li = el("li", "", name);
      const { side, up } = onCup(level);
      li.style.setProperty("--up", up.toFixed(3));
      li.style.setProperty("--side", side.toFixed(3));
      return li;
    }));
  }

  // ---- Not far from Haven: Schrift, dann wird eine Kugel zur Karte ----
  const slogan = el("h2", "huge", el("span", "", "Not far"), " ", el("span", "", "from Haven."));
  slogan.lang = "en";
  const pin = el("div", "pin", image(`${base}h-zeichen.svg`));
  const plan = image(`${base}seite/karte.svg`, "Stadtplan von Paris mit der Seine", "plan");
  const credit = outside("credit", "https://www.openstreetmap.org/copyright", "© OpenStreetMap-Mitwirkende");
  const map = el("div", "map", el("div", "sheet", plan, pin), credit);
  const clock = el("p", "clock");
  const days = el("dl");
  const google = button("pill light", loadGoogle, "Google-Karte laden");
  const card = el("div", "card", el("h3", "", "Haven Coffee Club"), el("p", "", "Paris. Die genaue Adresse folgt, der Punkt auf der Karte ist ein Beispiel."), clock, days,
    el("div", "actions", outside("pill", MAPS, "Route planen"), google), el("p", "note", "Öffnungszeiten sind Beispiele. Google erfährt erst von dir, wenn du die Karte lädst."));
  const visit = el("section", "", el("div", "hold", slogan, map, card));
  visit.id = "besuch";

  /** Erst auf Wunsch, denn damit geht die IP-Adresse an Google. */
  function loadGoogle(): void {
    if (import.meta.env.VITE_ENTWURF === "ja") { // im privaten Link sind fremde Seiten gesperrt
      google.textContent = "Geht erst auf der echten Seite";
      return;
    }
    const frame = el("iframe");
    frame.title = "Google-Karte";
    frame.referrerPolicy = "no-referrer";
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups");
    frame.src = "https://www.google.com/maps?q=Paris&ll=48.8606,2.3376&z=14&output=embed";
    map.firstElementChild!.replaceWith(frame);
    credit.remove();
    google.remove();
  }
  function tellTime(): void {
    const now = parisNow(new Date());
    clock.textContent = `In Paris ist es ${now.clock} Uhr${OPENED ? `, ${now.open ? `offen bis ${now.until} Uhr` : "gerade geschlossen"}.` : ". Wir eröffnen bald."}`;
    clock.classList.toggle("now-open", OPENED && now.open);
    days.replaceChildren(...DAYS.map((d, i) => {
      const row = el("div", i === now.day ? "today" : "", el("dt", "", d), el("dd", "", `${HOURS[i]![0]} bis ${HOURS[i]![1]} Uhr`));
      return row;
    }));
  }
  tellTime();
  setInterval(tellTime, 20_000);

  // ---- Bewertungen ----
  const verdict = el("p", "verdict", "Noch keine Bewertung. Wir öffnen ja erst.");
  verdict.setAttribute("aria-live", "polite");
  const stars = el("div", "stars", ...RATING.map((text, i) => {
    const b = button("", () => rate(i), el("i"));
    b.setAttribute("aria-label", `${i + 1} von 5: ${text}`);
    b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") fill(i); });
    return b;
  }));
  stars.addEventListener("pointerleave", () => fill(rated));
  let rated = -1;
  function fill(n: number): void {
    [...stars.children].forEach((b, i) => b.classList.toggle("full", i <= n));
    verdict.textContent = n < 0 ? "Noch keine Bewertung. Wir öffnen ja erst." : `${RATING[n]}.`;
  }
  function rate(n: number): void {
    rated = n;
    fill(n);
    verdict.textContent = `${RATING[n]}. Nach der Eröffnung bringt dich dieser Tipp direkt zu Google.`;
  }
  const reviews = el("section", "", el("div", "head", el("h2", "", "Wie war dein Kaffee?"), stars, verdict),
    el("ul", "voices", ...REVIEWS.map((text, i) => el("li", "", el("p", "", text), el("div", "who", el("i"), el("span", "", `Name des Gasts ${i + 1}`), el("span", "from", "Beispiel für Google"))))));
  reviews.id = "bewertungen";

  // ---- Fußzeile ----
  const imprint = dialog("Impressum", IMPRINT);
  const privacy = dialog("Datenschutz", PRIVACY);
  const jump = (id: PageId, text: string) => {
    const a = el("a", "", text);
    a.href = `#${id}`;
    a.addEventListener("click", (e) => { e.preventDefault(); go(id); });
    return a;
  };
  const column = (title: string, ...lines: Node[]) => el("div", "", el("h3", "", title), el("ul", "", ...lines.map((n) => el("li", "", n))));
  const foot = el("footer", "",
    el("p", "bye", "Bis gleich im Haven."),
    el("div", "columns",
      column("Besuch", el("span", "", "Paris, Adresse folgt"), ...(OPENED ? ["Montag bis Freitag 8 bis 20 Uhr", "Samstag 9 bis 20, Sonntag 9 bis 19 Uhr"] : ["Wir eröffnen bald", "Öffnungszeiten folgen"]).map((x) => el("span", "", x)), outside("", MAPS, "In Google Maps öffnen")),
      column("Seite", jump("rundgang", "Rundgang"), jump("karte", "Speisekarte"), jump("besuch", "Besuch"), jump("bewertungen", "Bewertungen")),
      column("Kontakt", outside("", INSTAGRAM, "Instagram"), el("span", "", "E-Mail folgt")),
      column("Rechtliches", button("text", () => imprint.showModal(), "Impressum"), button("text", () => privacy.showModal(), "Datenschutz"))),
    el("div", "sign", image(`${base}wortmarke.svg`, "Haven Coffee Club")),
    el("div", "last", el("span", "", "© 2026 Haven Coffee Club"), button("text", () => go("rundgang"), "Zurück zum Eingang")));

  function dialog(title: string, rows2: [string, string][]): HTMLDialogElement {
    const d = el("dialog", "", el("h2", "", title), el("dl", "", ...rows2.map(([k, v]) => el("div", "", el("dt", "", k), el("dd", "", v)))));
    const close = button("pill", () => d.close(), "Schließen");
    d.append(close);
    d.setAttribute("aria-label", title);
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
  /** Kleine Kugeln am Rand, damit Text lesbar bleibt. */
  let free = 20; // Rand der Seite: So weit dürfen sie ins Bild
  const edge = (i: number, t: number, box: HTMLElement): Blob => {
    if (i < 1 || i > 5) return { ...lamp(i, t), r: 0 };
    const [, r, phase, speed, tone] = FLOAT[i]!;
    const b = box.getBoundingClientRect();
    const right = i % 2 === 1;
    const y = b.top + b.height * (0.12 + 0.17 * i) + 40 * Math.sin(phase + t * speed * 2);
    const size = Math.min(unit() * r * 0.62, free * 1.5);
    const out = Math.max(size - free * 0.62, size * 0.12) + 5 * Math.sin(t * speed * 3 + i);
    return { x: right ? width + out : -out, y, r: size, tone };
  };
  const visitAt = () => progress(visit);
  const target = () => { // Mitte und Größe der Kugel, die zur Karte wird
    const q = visitAt();
    const open = smoothstep(0.44, 0.76, q);
    const far = Math.hypot(width, height) * 0.62;
    const from = Math.max(1.18, 1.03 + (unit() * 0.2) / width); // am Anfang ganz draußen, sonst läge sie auf den Preisen
    return { q, open, x: width * mix(mix(from, 0.5, smoothstep(0, 0.44, q)), 0.5, open), y: height * mix(0.6, 0.5, open), r: mix(unit() * 0.2, far, open * open) };
  };
  const scenes: Scene[] = [
    { box: start, ground: () => hex("#fff7e8"), stiff: 0, blobs: lamp },
    {
      box: pour, ground: () => hex(POUR[drink].ground), stiff: 0.35,
      blobs(i, t) {
        const g = cupCanvas.getBoundingClientRect();
        if (i === 0) return { x: g.left + g.width / 2, y: g.top + g.height * 0.56 + 10 * Math.sin(t * 0.7), r: Math.min(g.height * 0.41, width * 0.42), tone: POUR[drink].ball };
        if (i > 3) return { ...lamp(i, t), r: 0 };
        // Drei kleine lösen sich links und oben aus der großen und sinken wieder hinein. Rechts steht der Text.
        const a = [0, 2.75, 3.95, 4.9][i]! + 0.16 * Math.sin(t * 0.21 + i * 2);
        const big = Math.min(g.height * 0.41, width * 0.42);
        const far = big * (1.12 + 0.24 * Math.sin(t * (0.3 + 0.05 * i) + i * 2.1));
        const r = big * [0, 0.17, 0.11, 0.14][i]!;
        const y = g.top + g.height * 0.56 + Math.sin(a) * far;
        return { x: g.left + g.width / 2 + Math.cos(a) * far, y: narrow.matches ? Math.max(y, g.top + r + 6) : y, r, tone: [0, 0.5, 0.72, 0.62][i]! }; // hochkant steht über dem Becher Text
      },
    },
    { box: menu, text: true, ground: () => hex("#fbeace"), stiff: 0.6, blobs: (i, t) => edge(i, t, menu) },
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
    { box: reviews, text: true, ground: () => hex("#fff7e8"), stiff: 0.6, blobs: (i, t) => edge(i, t, reviews) },
    {
      box: foot, ground: () => hex("#fff7e8"), stiff: 0.8,
      blobs(i, t) { // steigen aus dem Kaffeesee auf und sinken zurück
        const [x, r, phase, speed] = FLOAT[i]!;
        const up = Math.sin(phase + t * speed * 2.2);
        return { x: width * x, y: foot.getBoundingClientRect().top + 40 - up * unit() * 0.14, r: unit() * r * 0.55, tone: 0.02 };
      },
    },
  ];
  const blobs: Blob[] = Array.from({ length: BLOBS }, () => ({ ...NONE }));
  const pointer = { x: -1e4, y: -1e4 };
  addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  document.addEventListener("pointerleave", () => { pointer.x = pointer.y = -1e4; });

  function progress(box: HTMLElement): number {
    const r = box.getBoundingClientRect();
    return clamp(-r.top / Math.max(1, r.height - height));
  }

  let clockwork = 0; // Zeit der Lavalampe, steht bei „Bewegung reduzieren“
  let settled = false;
  let slow = 0;
  function pourLava(dt: number): void {
    if (!fluid) return;
    const shares: number[] = scenes.map((s) => {
      const r = s.box.getBoundingClientRect();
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
      const k = settled && !still() ? 1 - Math.exp(-dt * mix(2.2 + 1.6 * (i % 3), 26, stiff)) : 1;
      b.x += (want.x - b.x) * k;
      b.y += (want.y - b.y) * k;
      b.r += (want.r - b.r) * k;
      b.tone += (want.tone - b.tone) * k;
    }
    settled = true;
    const sloganNear = visit.getBoundingClientRect().top < height && !still();
    const helloShown = still() ? 0 : smoothstep(0.62, 0.95, opened());
    fluid.draw(blobs, {
      time: clockwork, pool: foot.getBoundingClientRect().top + 6, back,
      text: sloganNear ? 1 : 0, textAlpha: sloganNear ? 1 - smoothstep(0.62, 0.72, visitAt()) : helloShown, lens: Math.min(26, unit() * 0.026),
    });
    document.documentElement.style.setProperty("--ground", foot.getBoundingClientRect().top < 0 ? "var(--espresso)" : `rgb(${back.map(Math.round).join(" ")})`);
    // Kommt das Gerät dauerhaft nicht mit, wird gröber gerechnet.
    slow = dt > 0.024 ? slow + 1 : Math.max(slow - 1, 0);
    if (slow > 45) {
      slow = 0;
      fluid.slower();
    }
  }

  /** Wie weit das Fenster im Spiegel offen ist, 0 bis 1. */
  const opened = () => clamp((scrollY - host.end()) / (height * THROUGH));

  let clip = "";
  function openWindow(): void {
    const t = opened();
    const seen = t > 0 ? 1 : host.strength();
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

  function sections(): void {
    if (near(pour)) {
      const p = progress(pour);
      cup.update(clamp((p - 0.04) / 0.84) * LAST, tickTime, still());
      const n = stepAt(Math.round(cup.at));
      if (shownStep !== drink + n) {
        shownStep = drink + n;
        const [title, line] = POUR[drink].steps[n]!;
        step.firstElementChild!.textContent = title;
        step.lastElementChild!.textContent = line;
      }
      const f = cup.at;
      const up = f < 23 ? 0.1 : f < 51 ? 0.05 + 0.5 * smoothstep(20, 50, f) : f < 75 ? 0.55 + 0.4 * smoothstep(50, 75, f) : 1.2;
      step.style.setProperty("--up", up.toFixed(3));
      step.classList.toggle("on", f > 3);
    }
    if (near(menu)) {
      menuCup.update(tickTime, still());
      if (narrow.matches && rows.length) { // am Handy wählt das Scrollen: die Zeile knapp unter dem Becher
        const line = orb.getBoundingClientRect().bottom + 70;
        let best = rows[0]!;
        let gap = Infinity;
        for (const r of rows) {
          const b = r.row.getBoundingClientRect();
          const d = Math.abs(b.top + b.height / 2 - line);
          if (d < gap) [best, gap] = [r, d];
        }
        if (gap < 200) serve(best.item);
      }
    }
    if (near(visit)) {
      const { q, open, x, y, r } = target();
      const ring = Math.max(r - unit() * 0.022, 0);
      const shown = still() || !fluid ? 1 : open;
      map.style.visibility = shown > 0 ? "visible" : "hidden";
      map.style.clipPath = shown >= 1 ? "none" : `circle(${ring.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`;
      map.style.setProperty("--zoom", mix(1.7, 1.04, shown).toFixed(4));
      const ready = still() || !fluid || q > 0.8;
      card.classList.toggle("on", ready);
      pin.classList.toggle("on", ready);
      card.inert = !ready;
    }
  }
  const near = (box: HTMLElement) => {
    const r = box.getBoundingClientRect();
    return r.top < height * 1.3 && r.bottom > -height * 0.3;
  };

  function where(): PageId | "" {
    if (opened() < 0.5) return "rundgang";
    const middle = height * 0.5;
    for (const [box, id] of [[menu, "karte"], [visit, "besuch"], [reviews, "bewertungen"]] as const) {
      const r = box.getBoundingClientRect();
      if (r.top <= middle && r.bottom > middle) return id;
    }
    const cupTop = pour.getBoundingClientRect();
    return cupTop.top <= middle && cupTop.bottom > middle ? "karte" : "";
  }

  /** Läuft gerade Text unter der Kopfzeile durch? */
  const underBar = () => opened() >= 1 && [menu, reviews, foot].some((box) => {
    const r = box.getBoundingClientRect();
    return r.top < 40 && r.bottom > 90;
  });

  const topOf = (id: PageId): number => {
    if (id === "rundgang") return 0;
    const box = { karte: menu, besuch: visit, bewertungen: reviews }[id];
    const r = box.getBoundingClientRect();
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

  let tickTime = 0;
  let laidOut = false;
  let prepared = false;
  return {
    go,
    /** Ganz durch den Spiegel, die Bühne darunter ist verdeckt. */
    get covers() { return opened() >= 1; },
    get past() { return scrollY - host.end(); },
    /** Alle Becher holen, zuerst die neun kleinen Bilder der Speisekarte. */
    prepare(): void {
      if (prepared) return;
      prepared = true;
      menuCup.prepare(rows.map((r) => r.item.cup));
      cup.prepare();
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
      free = Number.parseFloat(getComputedStyle(menu).paddingLeft);
    },
    written: () => fluid?.rewrite(),
    update(dt: number): void {
      tickTime = dt;
      openWindow();
      host.mark(where(), underBar());
      if (lava.style.visibility === "hidden" || document.hidden) return;
      if (!still()) clockwork += dt;
      sections();
      pourLava(dt);
    },
  };
}
