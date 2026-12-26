import "./style.css";
import path from "./path.json";
import { FrameStore } from "./frameStore";
import { createSeatView, type SeatView } from "./seatView";
import { at, coverFov, cropAt, FRAME_COUNT, lookFreedom, progressOfScene, SCENES, smoothstep, STILLS, TOTAL_SCREENS, type SceneId } from "./timeline";

type Format = "quer" | "hoch";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const track = $("track");
const stage = $("stage");
const film = $<HTMLCanvasElement>("film");
const seatCanvas = $<HTMLCanvasElement>("seat");
const readout = $("readout");
const title = $("title");
const text = $("text");
const nav = $("nav");
const note = $("note");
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
let labelled = ""; // was gerade im Textfeld steht
let width = 0;
let height = 0;
let crop = 0.5; // siehe cropAt()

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
  store.start();
  void loadStations(next);
  labelled = "";
}

async function loadStations(next: Format): Promise<void> {
  const run = ++stationsRun;
  for (const s of stations.values()) s.image.close();
  stations.clear();
  const here = at(shown).scene;
  for (const { id } of [...SCENES].sort((a, b) => Math.abs(a.id - here) - Math.abs(b.id - here))) {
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

/** Die Bühne beginnt unter der Kopfzeile, ab hier klebt sie fest. */
const startOfTrack = () => track.offsetTop - parseFloat(getComputedStyle(stage).top);

function readScroll(): number {
  const room = track.offsetHeight - stage.offsetHeight;
  return room > 0 ? Math.min(Math.max((scrollY - startOfTrack()) / room, 0), 1) : 0;
}

function scrollToProgress(p: number): void {
  scrollTo({ top: startOfTrack() + p * (track.offsetHeight - stage.offsetHeight), behavior: "instant" });
}

function layout(): void {
  const keep = target;
  width = stage.clientWidth;
  height = stage.clientHeight;
  track.style.height = `${Math.round(height * (TOTAL_SCREENS + 1))}px`;
  const ratio = Math.min(devicePixelRatio, 2, 1920 / width);
  film.width = Math.round(width * ratio);
  film.height = Math.round(height * ratio);
  seat?.resize(width, height, ratio);
  scrollToProgress(keep); // Szene behalten, wenn das Handy gedreht wird
  target = shown = keep;
  if (!store || wantedFormat() !== format) openStore(wantedFormat());
  dirty = true;
}

function paint(image: ImageBitmap, alpha: number): void {
  const scale = Math.max(film.width / image.width, film.height / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, (film.width - w) / 2, (film.height - h) * crop, w, h);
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
    // Nach einem Fehler später erneut versuchen, nach Entzug der Grafik meldet sich show().
    if (created) seatTries = Infinity;
    seatLoading = false;
    seatRetryAt = performance.now() + 5000;
    show(created !== null);
  });
}

function hint(scene: SceneId): string {
  if (calm.matches) return "Auf diesem Gerät ist „Bewegung reduzieren“ an. Du siehst Standbilder statt der Fahrt.";
  if (saveData) return "Auf diesem Gerät ist der Datensparmodus an. Du siehst Standbilder statt der Fahrt.";
  return scene === 1 ? "Vorschau: Unterwegs siehst du noch das graue Rohmodell, an den Stationen schon das fertige Bild." : "";
}

function label(scene: SceneId, canLook: boolean): void {
  readout.textContent = store.busy ? `Lädt ${Math.floor(store.loaded * 100)} %` : "";
  const key = `${scene}${canLook}`;
  if (key === labelled) return;
  labelled = key;
  const s = SCENES[scene - 1]!;
  title.textContent = s.title;
  text.textContent = canLook ? "Zieh das Bild zur Seite und sieh dich um." : s.text;
  note.textContent = hint(scene);
  for (const b of nav.querySelectorAll("button")) {
    if (Number(b.dataset.scene) === scene) b.setAttribute("aria-current", "true");
    else b.removeAttribute("aria-current");
  }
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
  }
  seatCanvas.hidden = !showSeat;
  stage.classList.toggle("look", showSeat);
  label(s.scene, showSeat);
}

/** Mit den Pfeiltasten umsehen, wer nicht ziehen kann. */
addEventListener("keydown", (e) => {
  const step = { ArrowLeft: -12, ArrowRight: 12 }[e.key];
  if (!step || !stage.classList.contains("look") || e.altKey || e.ctrlKey || e.metaKey) return;
  drag.yaw += step;
  dirty = true;
  e.preventDefault();
});

let last = performance.now();
let still = 0;
function tick(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const gap = target - shown;
  if (gap !== 0) {
    // Weite Sprünge (Leiste oben, Ziehen am Rollbalken) nicht im Zeitraffer abfahren.
    shown = Math.abs(gap) > 0.15 || Math.abs(gap) < 0.00005 || stills() ? target : shown + gap * (1 - Math.exp(-dt * 11));
    dirty = true;
    still = 0;
  } else still++;
  // Den Rundumblick im Stillstand vorbereiten: Mitten in der Fahrt würde das kurz ruckeln.
  if (still >= 20 && store.loaded > 0.2) startSeat();
  if (still === 1) dirty = true; // Zum Stillstand ein scharfes Bild statt einer Überblendung
  if (dirty) {
    dirty = false;
    draw(gap === 0);
  }
  requestAnimationFrame(tick);
}

for (const s of SCENES) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = s.name;
  b.dataset.scene = String(s.id);
  b.addEventListener("click", () => scrollToProgress(progressOfScene(s.id)));
  nav.append(b);
}

let grab: { x: number; y: number; id: number } | null = null;
stage.addEventListener("pointerdown", (e) => {
  if (!stage.classList.contains("look") || (e.target as Element).closest("button")) return;
  grab = { x: e.clientX, y: e.clientY, id: e.pointerId };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  const perPixel = path.fov[format] / height;
  drag.yaw -= (e.clientX - grab.x) * perPixel;
  drag.pitch += (e.clientY - grab.y) * perPixel;
  grab = { ...grab, x: e.clientX, y: e.clientY };
  dirty = true;
});
for (const type of ["pointerup", "pointercancel"] as const) stage.addEventListener(type, () => { grab = null; });

addEventListener("scroll", () => { target = readScroll(); }, { passive: true });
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
try {
  target = shown = Math.min(Math.max(Number(sessionStorage.getItem(PLACE)) || 0, 0), 1);
} catch { /* Speicher gesperrt: dann eben von vorn */ }
addEventListener("pagehide", () => {
  try { sessionStorage.setItem(PLACE, String(target)); } catch { /* dito */ }
});
layout();
requestAnimationFrame(tick);
