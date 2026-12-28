import "./style.css";
import path from "./path.json";
import { FrameStore } from "./frameStore";
import { DRINKS } from "./content";
import { coverRect, createIntro, SIGN, type Format } from "./intro";
import { createLoops } from "./loops";
import { createOverlays } from "./overlays";
import { createHeader } from "./page/header";
import { createPage, THROUGH } from "./page/page";
import { createSeatView, type SeatView } from "./seatView";
import { at, coverFov, cropAt, FRAME_COUNT, lookFreedom, progressOfDrink, progressOfScene, SCENES, smoothstep, STILLS, TOTAL_SCREENS, type SceneId } from "./timeline";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const track = $("track");
const stage = $("stage");
const film = $<HTMLCanvasElement>("film");
const seatCanvas = $<HTMLCanvasElement>("seat");
const seen = $("seen");
const hint = $("hint");
const ctx = film.getContext("2d", { alpha: false })!;
const base = import.meta.env.BASE_URL;

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
const stills = () => calm.matches || saveData;

/** Fertige Bilder der fünf Stationen, sie liegen genau über den gleichen Bildern der Fahrt. */
type Station = { image: ImageBitmap; since: number };
const stations = new Map<SceneId, Station>();
let stationsRun = 0;

let format: Format = "quer";
let store: FrameStore<Blob, ImageBitmap>;
let previous: FrameStore<Blob, ImageBitmap> | null = null; // zeigt weiter, bis der neue Speicher ein Bild hat
let seat: SeatView | null = null;
let seatLoading = false;
let seatTries = 0;
let seatRetryAt = 0;
let target = 0; // Scrollposition von 0 bis 1
let shown = 0; // geglättet, das ist zu sehen
let drag = { yaw: 0, pitch: 0 };
let dirty = true;
let labelled = ""; // Station, Getränk und Sprache der letzten Ansage
let turned = false; // hat sich am Platz schon selbst umgesehen, der Hinweis ist dann überflüssig
let width = 0;
let height = 0;
let crop = 0.5; // siehe cropAt()
let drop = 0; // so weit rückt das Bild nach unten, in Bildpunkten der Leinwand
let intro: ReturnType<typeof createIntro> | null = null;
const loops = createLoops(base);

/** So viele Bilder müssen da sein, damit der Weg hinein flüssig aussieht. Der Rest lädt unterwegs nach. */
const ENOUGH = 0.3;
const readyToWalk = () => Math.min(store.loaded / (stills() ? 1 : ENOUGH), 1);

const overlays = createOverlays(stage, $("header"), base, {
  toScene: (scene) => jump(progressOfScene(scene)),
  toDrink: (index) => jump(progressOfDrink(index)),
  enter: () => travel(progressOfScene(2), 5000),
  take(id) {
    seat?.setCup(id);
    travel(progressOfScene(4), 7000);
  },
  through: () => scrollTo({ top: walkLength() + height * THROUGH, behavior: stills() ? "instant" : "smooth" }),
});
/** So weit scrollt man durch den Laden, in Pixeln. Danach geht es durch den Spiegel. */
const walkLength = () => Math.round(height * TOTAL_SCREENS);
let mirrorShown = 0;
const page = createPage({
  base,
  root: $("page"),
  end: walkLength,
  mirror: overlays.mirror,
  strength: () => mirrorShown,
  calm,
  toStart: () => jump(0),
  drink: overlays.drink,
  mark: (id, reading) => head.mark(id, reading),
});
const head = createHeader($("header"), base, page.go);

const wantedFormat = (): Format => (height > width ? "hoch" : "quer");

function openStore(next: Format): void {
  if (store?.size) {
    previous?.dispose();
    previous = store;
  } else store?.dispose();
  format = next;
  store = new FrameStore<Blob, ImageBitmap>({
    count: FRAME_COUNT,
    radius: 10,
    ...(stills() ? { only: Object.values(STILLS) } : {}),
    load: async (i) => {
      const r = await fetch(`${base}frames/${next}/${String(i + 1).padStart(3, "0")}.webp`);
      if (!r.ok || !r.headers.get("content-type")?.startsWith("image/")) throw new Error(`Bild ${i + 1}: ${r.status}`);
      return r.blob();
    },
    decode: (blob) => createImageBitmap(blob),
    onChange: () => { dirty = true; },
  });
  store.focus(Math.round(at(shown).frame));
  const opened = store;
  void (intro?.ready ?? Promise.resolve()).then(() => {
    if (opened !== store) return; // inzwischen gedreht
    opened.start();
    void loadStations(next);
  });
  labelled = "";
}

async function loadStations(next: Format): Promise<void> {
  const run = ++stationsRun;
  for (const s of stations.values()) s.image.close();
  stations.clear();
  const here = at(shown).scene;
  for (const id of [...SCENES].sort((a, b) => Math.abs(a - here) - Math.abs(b - here))) {
    try {
      const r = await fetch(`${base}stationen/${next}/${id}.webp`);
      if (!r.ok || !r.headers.get("content-type")?.startsWith("image/")) continue; // dann bleibt es beim Bild der Fahrt
      const image = await createImageBitmap(await r.blob());
      if (run !== stationsRun) return image.close();
      stations.set(id, { image, since: performance.now() });
      dirty = true;
    } catch {
      if (run !== stationsRun) return;
    }
  }
}

function readScroll(): number {
  const room = walkLength();
  return room > 0 ? Math.min(Math.max(scrollY / room, 0), 1) : 0;
}

function scrollToProgress(p: number): void {
  scrollTo({ top: p * walkLength(), behavior: "instant" });
}

/** Geht von selbst weiter, zum Beispiel mit dem Getränk zum Tisch. Jede eigene Eingabe hält an. */
let trip: { from: number; to: number; start: number; ms: number } | null = null;
function travel(to: number, ms: number): void {
  if (stills()) return jump(to);
  trip = { from: target, to, start: performance.now(), ms };
}
function jump(to: number): void {
  trip = null;
  scrollToProgress(to);
}
for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
  addEventListener(type, () => { trip = null; }, { passive: true, capture: true });
}

/** Wo das ganze Bild auf der Bühne liegt. Die Texte im Bild richten sich danach. */
function placeLayers(): void {
  const [w, h] = path.size[format] as [number, number];
  const scale = Math.max(width / w, height / h);
  const set = (name: string, px: number) => stage.style.setProperty(name, `${px.toFixed(1)}px`);
  set("--bild-b", w * scale);
  set("--bild-h", h * scale);
  set("--bild-x", (width - w * scale) / 2);
  set("--bild-y", (height - h * scale) / 2);
  stage.dataset.format = format;
}

function layout(): void {
  const keep = target;
  const back = page.anchor(); // hinter dem Spiegel bleibt der Abschnitt stehen, nicht die Stelle im Laden
  width = stage.clientWidth;
  height = stage.clientHeight;
  track.style.height = `${walkLength() + Math.round(height * (THROUGH + 1))}px`;
  const ratio = Math.min(devicePixelRatio, 2, 1920 / width);
  film.width = Math.round(width * ratio);
  film.height = Math.round(height * ratio);
  seat?.resize(width, height, ratio);
  page.resize(width, height);
  if (back) back();
  else scrollToProgress(keep); // Szene behalten, wenn das Handy gedreht wird
  target = shown = keep;
  if (!store || wantedFormat() !== format) openStore(wantedFormat());
  placeLayers();
  dirty = true;
}

/** Im Querformat hängt das Leuchtschild dicht am oberen Bildrand. Am Eingang rückt das Bild deshalb unter die Kopfzeile. */
const DARK = "#1e0708";
const bar = $("header");
const dropAt = (frame: number): number => format === "quer" ? bar.offsetHeight * (1 - 2 * cropAt(frame)) : 0;

/** Wo ein Bild dieser Größe auf der Leinwand liegt, wenn es sie ganz füllt. */
function cover(w0: number, h0: number): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(film.width / w0, film.height / h0);
  const w = w0 * scale;
  const h = h0 * scale;
  return { x: (film.width - w) / 2, y: (film.height - h) * crop + drop, width: w, height: h };
}

function paint(image: ImageBitmap, alpha: number): void {
  const { x, y, width: w, height: h } = cover(image.width, image.height);
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, x, y, w, h);
}

function paintFilm(frame: number): void {
  store.focus(Math.round(frame));
  if (store.size && previous) {
    previous.dispose();
    previous = null;
  }
  const source = previous ?? store;
  const low = source.nearest(Math.floor(frame));
  const high = source.nearest(Math.ceil(frame));
  if (!low) return; // Noch gar nichts geladen: Der Hintergrund der Bühne bleibt stehen.
  if (drop > 0) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, film.width, Math.ceil(drop) + 1);
  }
  paint(low, 1);
  if (high && high !== low) paint(high, frame % 1);
}

/** Legt das fertige Bild der Station darüber. Gerade erst geladene Bilder erscheinen weich. */
function paintStation(scene: SceneId, real: number): void {
  const station = stations.get(scene);
  if (!station || real <= 0) return;
  const fresh = calm.matches ? 1 : Math.min((performance.now() - station.since) / 400, 1);
  if (fresh < 1) dirty = true;
  paint(station.image, real * fresh);
}

function startSeat(): void {
  if (seat || seatLoading || seatTries >= 4 || performance.now() < seatRetryAt) return;
  seatLoading = true;
  seatTries++;
  let view: SeatView | null = null;
  const show = (ok: boolean) => {
    seat = ok ? view : null;
    seat?.resize(width, height, Math.min(devicePixelRatio, 2, 1920 / width));
    dirty = true;
  };
  void createSeatView(seatCanvas, base, show).then((created) => {
    view = created;
    view?.setCup(overlays.drink);
    // Nach einem Fehler später erneut versuchen, nach Entzug der Grafik meldet sich show().
    if (created) seatTries = Infinity;
    seatLoading = false;
    seatRetryAt = performance.now() + 5000;
    show(created !== null);
  });
}

function label(scene: SceneId, real: number, canLook: boolean): void {
  const t = overlays.t();
  const share = readyToWalk();
  // Höchstens eine kurze Zeile, und nur solange sie hilft.
  const words = store.busy && share < 1 ? `${t.loading} ${Math.floor(share * 100)}\u202f%`
    : scene === 1 ? (calm.matches ? t.calm : saveData ? t.saving : "")
    : real < 0.5 ? ""
    : scene === 2 ? t.pickDrink
    : canLook && !turned ? t.lookAround : "";
  if (words) hint.textContent = words; // beim Verschwinden bleibt der Text stehen, bis er ausgeblendet ist
  hint.classList.toggle("on", words !== "");
  const key = `${scene}${overlays.drink}`;
  if (key === labelled) return;
  labelled = key;
  seen.textContent = t.seen(scene, DRINKS.find((d) => d.id === overlays.drink)!.name);
  film.setAttribute("aria-label", t.film);
  seatCanvas.setAttribute("aria-label", t.seat);
}

function draw(resting: boolean): void {
  const s = at(shown);
  if (s.frame > 60) startSeat(); // Spätestens hier, falls es vorher keine ruhige Phase gab
  let frame = stills() ? STILLS[s.scene] : resting ? Math.round(s.frame) : s.frame;
  const real = stills() ? 1 : s.real;
  const showSeat = s.seat !== null && seat !== null;
  // Am Ende des Umsehens liegt darunter schon das erste Spiegelbild, dorthin wird übergeblendet.
  if (s.seat && !stills()) frame += smoothstep(0.7, 0.9, s.seat.t);
  crop = cropAt(frame);
  drop = dropAt(frame) * (film.height / height);
  if (s.seat && seat) {
    const image = path.size[format];
    const free = lookFreedom(s.seat.t);
    const look = stills() ? { ...path.seat, wide: 0 } : s.seat;
    const fov = coverFov(path.fov[format] + 14 * look.wide, image[0]! / image[1]!, width / height);
    seat.render(look.yaw + drag.yaw * free, Math.min(Math.max(look.pitch + drag.pitch * free, -80), 80), fov);
    seatCanvas.style.opacity = String(real);
    if (real < 1) paintFilm(frame);
    else store.focus(Math.round(frame));
  } else {
    if (!s.seat) drag = { yaw: 0, pitch: 0 };
    paintFilm(frame);
    paintStation(s.scene, real);
    loops.paint(ctx, cover(...(path.size[format] as [number, number])));
  }
  seatCanvas.hidden = !showSeat;
  stage.classList.toggle("look", showSeat);
  overlays.update(s, real);
  mirrorShown = s.scene === 5 ? real : 0;
  label(s.scene, real, showSeat);
}

/** Mit den Pfeiltasten umsehen, wer nicht ziehen kann. */
addEventListener("keydown", (e) => {
  const step = { ArrowLeft: -12, ArrowRight: 12 }[e.key];
  if (!step || !stage.classList.contains("look") || e.altKey || e.ctrlKey || e.metaKey) return;
  drag.yaw += step;
  dirty = turned = true;
  e.preventDefault();
});

let last = performance.now();
let still = 0;
function tick(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  intro?.update(now, readyToWalk());
  if (trip) {
    const t = Math.min((now - trip.start) / trip.ms, 1);
    const p = trip.from + (trip.to - trip.from) * smoothstep(0, 1, t);
    scrollToProgress(p);
    target = p; // genauer als die auf ganze Pixel gerundete Scrollposition
    if (t === 1) trip = null;
  }
  const gap = target - shown;
  if (gap !== 0) {
    // Weite Sprünge (Leiste oben, Ziehen am Rollbalken) nicht im Zeitraffer abfahren.
    shown = Math.abs(gap) > 0.15 || Math.abs(gap) < 0.00005 || stills() ? target : shown + gap * (1 - Math.exp(-dt * 11));
    dirty = true;
    still = 0;
  } else still++;
  // Den Rundumblick im Stillstand vorbereiten: Mitten in der Fahrt würde das kurz ruckeln.
  if (still >= 20 && store.loaded > 0.2) startSeat();
  if (store.loaded > 0.95 || at(shown).scene > 3) page.prepare(); // die Becherbilder erst, wenn die Fahrt da ist
  if (still === 1) dirty = true; // Zum Stillstand ein scharfes Bild statt einer Überblendung
  // Bleibt jemand an einer Station stehen, bewegen sich die Leute dort weiter.
  const here = at(shown);
  const stay = still >= 8 && !page.covers && !intro && !stills() && !document.hidden && here.real === 1 && stations.has(here.scene);
  if (loops.update(format, stay ? here.scene : null, dt)) dirty = true;
  if (seat?.live(here.seat !== null && !stills() && !document.hidden, dt)) dirty = true;
  if (dirty) {
    dirty = false;
    draw(gap === 0);
  }
  page.update(dt);
  requestAnimationFrame(tick);
}

let grab: { x: number; y: number; id: number } | null = null;
stage.addEventListener("pointerdown", (e) => {
  if (!stage.classList.contains("look") || (e.target as Element).closest("button, a")) return;
  grab = { x: e.clientX, y: e.clientY, id: e.pointerId };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  const perPixel = path.fov[format] / height;
  drag.yaw -= (e.clientX - grab.x) * perPixel;
  drag.pitch += (e.clientY - grab.y) * perPixel;
  grab = { ...grab, x: e.clientX, y: e.clientY };
  dirty = turned = true;
});
for (const type of ["pointerup", "pointercancel"] as const) stage.addEventListener(type, () => { grab = null; });

addEventListener("scroll", () => { if (!trip) target = readScroll(); }, { passive: true });
addEventListener("resize", () => {
  // Die Bühne ist in lvh bemessen, die ein- und ausfahrende Adressleiste ändert sie also nicht.
  if (stage.clientWidth !== width || stage.clientHeight !== height) layout();
});
addEventListener("online", () => {
  store.revive();
  if (stations.size < SCENES.length) void loadStations(format);
  seatRetryAt = 0;
});
calm.addEventListener("change", () => {
  openStore(format);
  dirty = true;
});

// Nach dem Neuladen an derselben Stelle weitermachen. Der Browser kann das nicht selbst, die Länge der Seite steht erst jetzt fest.
const PLACE = "haven-stelle";
history.scrollRestoration = "manual";
let behind = 0; // so viele Bildschirmhöhen hinter dem Spiegel
try {
  target = shown = Math.min(Math.max(Number(sessionStorage.getItem(PLACE)) || 0, 0), 1);
  behind = Math.max(Number(sessionStorage.getItem(`${PLACE}-dahinter`)) || 0, 0);
} catch { /* Speicher gesperrt: dann eben von vorn */ }

/** Das Intro läuft nur am Eingang. Wer mitten im Laden neu lädt, macht dort weiter. */
const AT_DOOR = 0.002;
function startIntro(): void {
  const root = $("intro");
  if (target > AT_DOOR) return root.remove();
  const below = [bar, track, $("page")];
  for (const e of below) e.inert = true;
  const { loading, skip } = overlays.t();
  intro = createIntro(root, {
    base,
    format: innerHeight > innerWidth ? "hoch" : "quer",
    still: stills(),
    calm: calm.matches,
    words: { loading, skip },
    sign() {
      if (target > AT_DOOR) return null;
      const r = coverRect(stage.getBoundingClientRect(), path.size[format] as [number, number], SIGN[format], cropAt(0));
      return { ...r, y: r.y + dropAt(0) };
    },
    onDone() {
      for (const e of below) e.inert = false;
      intro = null;
      dirty = true;
    },
  });
}
startIntro();
addEventListener("pagehide", () => {
  try {
    sessionStorage.setItem(PLACE, String(target));
    sessionStorage.setItem(`${PLACE}-dahinter`, String(Math.max(page.past / height, 0)));
  } catch { /* dito */ }
});
layout();
if (target === 1 && behind > 0) scrollTo({ top: walkLength() + behind * height, behavior: "instant" });
void document.fonts.ready.then(page.written); // die große Schrift neu malen, sobald sie geladen ist
requestAnimationFrame(tick);
