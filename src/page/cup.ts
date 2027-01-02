/**
 * Der Becher auf der Seite. Er besteht aus vielen Schichten, die fest übereinander liegen: hinten das Glas, dann Eis, jede gerenderte
 * Füllhöhe, der Strahl, die vordere Wand mit dem Aufdruck, der Deckel. Zum Füllen werden sie nur verschoben und ein- und ausgeblendet.
 *
 * Das ist der Punkt: Solche Bewegungen spielt der Browser selbst ab, neben der Seite her und genau im Takt des Bildschirms. Ein ganzer
 * Schritt wird einmal ausgerechnet (cupscript.ts) und abgegeben. Vorher hat die Seite den Becher 60 Mal in der Sekunde neu gemalt, und
 * jedes Mal, wenn sie nebenbei etwas anderes tun musste, stand er still.
 *
 * Damit Safari das wirklich selbst abspielt, dürfen nur opacity und transform vorkommen, immer vorwärts und in normalem Tempo.
 */
import type { DrinkId } from "../content";
import { el } from "../dom";
import { onGraphicsBack } from "../shader";
import { fetchImage, unpack } from "../unpack";
import parts from "./becher.json";
import { BASE, cutOf, DIP, FLOATS, front, keysOf, LEVELS, LONG, MILK, posesAt, RATE, RESTS, SINKS, SIZE, wanted, wayTo, type Motion, type Pose } from "./cupscript";

const WAIT = 4; // so viele Sekunden wartet ein Schritt auf fehlende Bilder, dann geht es ohne weiter
const BEHIND = [1, 2, 0, 6, 3, 5, 4]; // Eiswürfel von hinten nach vorn
const OVERLAP = 4; // so weit reicht das gedehnte Stück unter das darüber, sonst blitzt dazwischen der Hintergrund durch
const [CX, CY, CW, CH] = parts.zelle as [number, number, number, number];
type Box = readonly [number, number, number, number];

/** Der Strahl im Querschnitt: heller Rand, Lichtstreifen links, dunkler Kern, heller Rand. */
const ACROSS = [0, 0.14, 0.32, 0.46, 0.74, 0.9, 1] as const;
const COFFEE = ["#94683f", "#784b2c", "#96673f", "#7a4d2d", "#633a20", "#6e4427", "#8e6440"] as const;
const STREAM: Record<string, readonly string[]> = {
  "inhalt-milch": ["#f0e7d3", "#f7efdc", "#fffaf0", "#fbf3e2", "#f3e8d3", "#ede0ca", "#f1e6d1"], "inhalt-milch-sesam": ["#dccdb7", "#e3d5bf", "#f0e4d2", "#e7d9c4", "#d9cab3", "#d2c2ab", "#dccdb7"],
  "inhalt-matcha": ["#b9c56f", "#9aa94f", "#b6c36c", "#9cab50", "#84923a", "#8d9b42", "#b0bc65"], "inhalt-latte": COFFEE, "inhalt-sesam": COFFEE,
};
const WAVE = 300; // Abstand der Wellen im Strahl, Pixel
const PHASES = 3; // so viele Bilder des Strahls wechseln sich ab, dadurch laufen die Wellen nach unten
const HURRY = 0.7; // so viel kürzer dauert ein Schritt, wenn schon der nächste wartet
const FLOW = 0.36; // Sekunden, bis alle einmal dran waren
const ROOM = 60; // so breit ist das Bild des Strahls
const MOUTH = 41; // so hoch das Stück, wo er eintaucht

/** Welche Dateien ein Getränk braucht. Die Milch teilen sich Matcha und Latte. */
export const filesOf = (drink: DrinkId) => ({
  back: "hinten", foot: "fuss", wall: "vorn", ice: "eis", lid: "deckel",
  milk: drink === "sesam" ? "inhalt-milch-sesam" : "inhalt-milch", fill: `inhalt-${drink}`, full: `voll-${drink}`, closed: `zu-${drink}`,
});
type Slot = keyof ReturnType<typeof filesOf>;
/** Was da sein muss, bevor ein Schritt beginnt. */
const NEEDS: readonly (readonly Slot[])[] = [["back", "wall", "ice"], ["milk", "foot"], ["fill", "full"], ["lid", "closed"]];

/** Malt den Strahl. phase: wie weit die Wellen schon gewandert sind. mouth: nur das Ende, dort wird er breiter. */
function pourStream(pen: CanvasRenderingContext2D, colours: readonly string[], phase: number, mouth: boolean): void {
  const { width, height } = pen.canvas;
  const end = height - DIP;
  const half = (y: number): number => {
    const up = end - y;
    const r = 8 + up / 160 + 0.55 * Math.sin(((y - phase) * 2 * Math.PI) / WAVE) + 0.3 * Math.sin(((y - phase) * 4 * Math.PI) / WAVE + 1);
    if (mouth) return r + 9 * Math.max(1 - up / 32, 0) ** 2;
    return r * Math.sqrt(Math.max(Math.min(up / 16, 1), 0)) * Math.sqrt(Math.min(y / 60, 1)); // beide Enden rund wie ein Tropfen
  };
  const rows: number[] = [];
  for (let y = 0; y < end; y += 5) rows.push(y);
  rows.push(end);
  const x = width / 2;
  pen.clearRect(0, 0, width, height);
  pen.beginPath();
  rows.forEach((y) => pen.lineTo(x - half(y), y));
  if (mouth) pen.quadraticCurveTo(x, height, x + half(end), end);
  rows.reverse().forEach((y) => pen.lineTo(x + half(y), y));
  const paint = pen.createLinearGradient(x - 11, 0, x + 11, 0);
  colours.forEach((c, i) => paint.addColorStop(ACROSS[i]!, c));
  pen.fillStyle = paint;
  pen.fill();
}

const styleOf = (p: Pose) => ({ opacity: String(+p.o.toFixed(4)), transform: `translateY(${p.y.toFixed(2)}px) rotate(${p.turn.toFixed(4)}rad) scale(${p.sx.toFixed(5)}, ${p.sy.toFixed(5)})` });

/** label: die Beschriftung daneben. Sie steigt mit, also gehört sie zum selben Ablauf. */
export function createCup(base: string, label: HTMLElement) {
  const stage = el("div");
  const element = el("div", "beaker", stage);
  const layers = new Map<string, HTMLElement>([["label", label]]);
  const pens = new Map<string, CanvasRenderingContext2D>();
  let drink: DrinkId = "matcha";
  let size = 1; // Pixel der Seite je Pixel im Bild

  /** Eine Schicht an ihrem festen Platz. middle: der Punkt, um den sie sich dreht und dehnt, im Bild gemessen. */
  function put(name: string, [x, y, w, h]: Box, into: HTMLElement = stage, middle: readonly [number, number] = [x + w / 2, y + h / 2]): HTMLCanvasElement {
    const c = Object.assign(el("canvas"), { width: w, height: h });
    pens.set(name, c.getContext("2d")!);
    place(c, name, [x, y, w, h], middle);
    into.append(c);
    return c;
  }
  function place(e: HTMLElement, name: string, [x, y, w, h]: Box, middle: readonly [number, number]): void {
    Object.assign(e.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, transformOrigin: `${middle[0] - x}px ${middle[1] - y}px` });
    layers.set(name, e);
  }
  const spot = (name: keyof typeof parts) => parts[name] as unknown as Box;

  // ---- Alle Schichten von hinten nach vorn ----
  put("back", spot("hinten"));
  put("foot", spot("fuss"));
  for (const k of BEHIND) put(`ice${k}`, parts.eis[k]!.ort as unknown as Box);
  const low = 590; // darüber ist bei den stehenden Füllhöhen nichts
  for (let i = 0; i < LEVELS; i++) {
    if (i < FLOATS) put(`level${i}`, [CX, low, CW, CY + CH - low]);
    else {
      const cut = cutOf(i);
      put(`body${i}`, [CX, cut - OVERLAP, CW, CY + CH - cut + OVERLAP], stage, [SIZE.width / 2, BASE]);
      put(`level${i}`, [CX, CY, CW, cut - CY], stage, [SIZE.width / 2, cut]);
    }
  }
  const x = 330 - ROOM / 2;
  const bottom = front(0) - SINKS + DIP;
  for (const n of ["1", "2"]) {
    const path = el("div", "path"); // schneidet ab, was unter der Oberfläche läge
    place(path, `path${n}`, [x, bottom - LONG, ROOM, LONG], [x, bottom]);
    const stream = el("div");
    place(stream, `stream${n}`, [0, 0, ROOM, LONG], [0, 0]);
    for (let p = 0; p < PHASES; p++) put(`wave${n}${p}`, [0, 0, ROOM, LONG], stream);
    path.append(stream);
    put(`mouth${n}`, [0, LONG - MOUTH, ROOM, MOUTH], path);
    stage.append(path);
  }
  for (const [name, file] of [["wall", "vorn"], ["full", "voll-matcha"], ["lid", "deckel"], ["closed", "zu-matcha"]] as const) put(name, spot(file));

  // ---- Bilder holen und auf die Schichten malen ----
  const files = new Map<string, Promise<Blob>>();
  const shown = new Map<Slot, string>(); // was gerade auf den Schichten ist
  const coming = new Map<Slot, string>();
  let jobs: (() => void)[] = []; // Schichten malen
  let sums: (() => void)[] = []; // Abläufe ausrechnen, siehe plan()
  let working = false;

  /** Ein wenig je Bild des Bildschirms, alles auf einmal hielte die Seite kurz auf. */
  function work(): void {
    const start = performance.now();
    jobs.splice(0, 5).forEach((job) => job());
    do sums.shift()?.(); while (sums.length && performance.now() - start < 4);
    working = jobs.length + sums.length > 0;
    if (working) requestAnimationFrame(work);
  }
  function wake(): void {
    if (!working) requestAnimationFrame(work);
    working = true;
  }

  function copy(name: string, image: ImageBitmap, sx: number, sy: number): void {
    const pen = pens.get(name)!;
    const { width, height } = pen.canvas;
    pen.clearRect(0, 0, width, height);
    pen.drawImage(image, sx, sy, width, height, 0, 0, width, height);
  }
  function painting(slot: Slot, file: string, image: ImageBitmap): (() => void)[] {
    if (slot === "ice") return parts.eis.map((e, k) => () => copy(`ice${k}`, image, e.blatt, 0));
    if (slot !== "milk" && slot !== "fill") {
      return [() => { // Lage und Größe gehören zur Datei, je Getränk ein wenig anders
        const box = spot(file as keyof typeof parts);
        const c = pens.get(slot)!.canvas;
        if (c.width !== box[2]) c.width = box[2];
        if (c.height !== box[3]) c.height = box[3];
        place(c, slot, box, [box[0] + box[2] / 2, box[1] + box[3] / 2]);
        copy(slot, image, 0, 0);
      }];
    }
    const [from, to] = slot === "milk" ? [0, MILK] : [MILK, LEVELS];
    const all: (() => void)[] = [];
    for (let i = from; i < to; i++) {
      const left = ((i - from) % parts.spalten) * CW;
      const top = Math.floor((i - from) / parts.spalten) * CH - CY;
      if (i < FLOATS) all.push(() => copy(`level${i}`, image, left, top + low));
      else all.push(() => copy(`level${i}`, image, left, top + CY), () => copy(`body${i}`, image, left, top + cutOf(i) - OVERLAP));
    }
    const n = slot === "milk" ? "1" : "2";
    const colours = STREAM[file]!;
    for (let p = 0; p < PHASES; p++) all.push(() => pourStream(pens.get(`wave${n}${p}`)!, colours, (p * WAVE) / PHASES, false));
    all.push(() => pourStream(pens.get(`mouth${n}`)!, colours, 0, true));
    return all;
  }
  function load(slot: Slot, tries = 4): void {
    const file = filesOf(drink)[slot];
    if (shown.get(slot) === file || coming.get(slot) === file) return;
    coming.set(slot, file);
    shown.delete(slot);
    let blob = files.get(file);
    if (!blob) files.set(file, blob = fetchImage(`${base}seite/becher/${file}.webp`));
    const current = () => coming.get(slot) === file;
    blob.then(unpack).then((image) => {
      if (!current()) return image.close(); // inzwischen ein anderes Getränk gewählt
      jobs.push(...painting(slot, file, image).map((job) => () => { if (current()) job(); }), () => {
        image.close();
        if (!current()) return;
        coming.delete(slot);
        shown.set(slot, file);
      });
      wake();
    }).catch(() => {
      files.delete(file);
      setTimeout(() => {
        if (!current()) return;
        coming.delete(slot); // später fragt sonst niemand mehr danach
        if (tries > 1) load(slot, tries - 1);
      }, 6000 / tries);
    });
  }
  const loadAll = () => (Object.keys(filesOf(drink)) as Slot[]).forEach((slot) => load(slot));
  onGraphicsBack.add(() => {
    if (!shown.size && !coming.size) return;
    jobs = [];
    shown.clear();
    coming.clear();
    loadAll();
  });
  /** Ist alles da, um diesen Schritt zu zeigen? */
  const ready = (step: number): boolean => {
    const names = filesOf(drink);
    const missing = NEEDS[step]!.filter((slot) => shown.get(slot) !== names[slot]);
    missing.forEach((slot) => load(slot));
    return missing.length === 0;
  };

  // ---- Bewegung ----
  /** Ein fertig vorbereiteter Schritt, vorwärts oder rückwärts. Zum Abspielen genügt dann ein Startbefehl. */
  type Look = Record<string, ReturnType<typeof styleOf>>;
  type Plan = { way: Motion[]; to: number; all: Animation[]; end: Look };
  const plans = new Map<string, Plan>();
  const worn: Look = {}; // was die Schichten gerade tragen, wenn sie ruhen
  let planned = false;
  let run: Plan | null = null;
  let started = 0;
  let length = 0; // Dauer des laufenden Schritts, ms
  let rest = 0; // hier steht er, wenn nichts läuft, immer an einem Haltepunkt
  let done = 0; // so viele Schritte sollen fertig sein
  let waited = 0;

  /** Lage auf der Seite. Die Beschriftung liegt außerhalb der verkleinerten Bühne, sie braucht echte Pixel. */
  const scaled = (name: string, p: Pose): Pose => (name === "label" ? { ...p, y: p.y * size } : p);

  const lookAt = (at: number): Look => Object.fromEntries(Object.entries(posesAt(at)).map(([name, p]) => [name, styleOf(scaled(name, p))]));
  /** Rechnet alle Schritte aus, in kleinen Stücken. Auf einmal hielte das ein langsames Handy bis zu einer Viertelsekunde auf. */
  function plan(): void {
    planned = true;
    plans.clear();
    sums = [];
    const steps = RESTS.slice(1).map((_, i) => [i, i + 1]);
    for (const [a, b] of [...steps, ...steps.map(([a, b]) => [b, a])] as [number, number][]) {
      const way = wayTo({ at: RESTS[a]!, speed: 0 }, RESTS[b]!);
      const duration = ((way.length - 1) / RATE) * 1000;
      const poses: Record<string, Pose>[] = [];
      const all: Animation[] = [];
      const add = (name: string, keys: Keyframe[], timing: KeyframeEffectOptions = { duration }) => all.push(new Animation(new KeyframeEffect(layers.get(name)!, keys, timing), document.timeline));
      const pieces: (() => void)[] = [];
      for (let i = 0; i < way.length; i += 8) pieces.push(() => way.slice(i, i + 8).forEach((m) => poses.push(posesAt(m.at))));
      for (const name of Object.keys(posesAt(0))) {
        pieces.push(() => {
          const keys = keysOf(poses.map((p) => scaled(name, p[name]!)));
          if (!keys) return;
          add(name, keys.map((k) => {
            const { opacity, transform } = styleOf(k);
            return name === "label" ? { offset: k.t, transform } : { offset: k.t, opacity, transform };
          }));
        });
      }
      for (const n of ["1", "2"]) {
        pieces.push(() => {
          if (!poses.some((p) => p[`path${n}`]!.o > 0)) return;
          // Drei Bilder des Strahls lösen sich ab: 1 blendet über 0 ein, 2 über 1, dann gibt 2 den Blick auf 0 wieder frei
          const turns = { duration: FLOW * 1000, iterations: Math.ceil(duration / FLOW / 1000) };
          add(`wave${n}1`, [{ opacity: 0 }, { opacity: 1, offset: 1 / 3 }, { opacity: 1, offset: 2 / 3 }, { opacity: 0, offset: 0.68 }, { opacity: 0 }], turns);
          add(`wave${n}2`, [{ opacity: 0 }, { opacity: 0, offset: 1 / 3 }, { opacity: 1, offset: 2 / 3 }, { opacity: 0 }], turns);
        });
      }
      pieces.push(() => plans.set(`${a}-${b}`, { way, to: RESTS[b]!, all, end: lookAt(RESTS[b]!) }));
      sums.push(...pieces);
    }
    wake();
  }

  /** Wo der Becher gerade ist. Gefragt wird die Uhr, nach der der Browser ihn abspielt. */
  function now(): number {
    if (!run) return rest;
    const clock = run.all[0];
    const time = clock ? Number(clock.currentTime ?? 0) : performance.now() - started;
    const i = (time / length) * (run.way.length - 1);
    const a = run.way[Math.floor(i)];
    const b = run.way[Math.floor(i) + 1];
    if (!a || !b || clock?.playState === "finished") return run.to;
    return a.at + (b.at - a.at) * (i - Math.floor(i));
  }
  function settle(at: number, look = lookAt(at)): void {
    run?.all.forEach((a) => a.cancel());
    run = null;
    rest = at;
    for (const [name, { opacity, transform }] of Object.entries(look)) { // nur anfassen, was sich ändert
      const style = layers.get(name)!.style;
      if (name !== "label" && worn[name]?.opacity !== opacity) style.opacity = opacity;
      if (worn[name]?.transform !== transform) style.transform = transform;
      worn[name] = look[name]!;
    }
  }
  /** hurry: Es warten schon weitere Schritte, dann geht es etwas schneller. */
  function play(next: Plan, hurry: boolean): void {
    settle(next.to, next.end); // so liegt alles, wenn die Bewegung zu Ende ist
    length = ((next.way.length - 1) / RATE) * 1000 * (hurry ? HURRY : 1);
    for (const a of next.all) {
      if (a.effect!.getTiming().iterations === 1) a.effect!.updateTiming({ duration: length });
      a.play();
    }
    started = performance.now();
    run = next;
  }

  new ResizeObserver(([e]) => {
    const now = e!.contentRect.width / SIZE.width;
    if (!now || Math.abs(now - size) < 0.001) return;
    size = now;
    stage.style.transform = `scale(${size})`;
    settle(run?.to ?? rest);
    if (planned) plan();
  }).observe(element);
  settle(0);

  return {
    element,
    /** Weit weg vom Bildschirm: nicht mitzeichnen, es sind über 70 Schichten. */
    rest: (away: boolean): void => void (element.style.visibility = away ? "hidden" : ""),
    get at() { return now(); },
    /** Bilder schon holen, bevor der Becher zu sehen ist. */
    prepare(): void {
      loadAll();
      if (!planned) plan();
    },
    pick(id: DrinkId, still: boolean): void {
      if (id === drink) return;
      drink = id;
      if (!still && now() > RESTS[1]) settle(RESTS[1]); // das Eis bleibt, der Rest läuft neu ein
      if (shown.size || coming.size) loadAll();
    },
    /** progress: wie weit der Abschnitt gescrollt ist, 0 bis 1. */
    update(progress: number, dt: number, still: boolean): void {
      done = wanted(progress, done);
      if (run && now() === run.to) settle(run.to, run.end);
      if (still) {
        if (run || rest !== RESTS[done]) settle(RESTS[done]!);
        loadAll();
        return;
      }
      if (run) return; // Ein Schritt läuft immer zu Ende, danach geht es weiter oder zurück
      const here = (RESTS as readonly number[]).indexOf(rest);
      if (here === done) return;
      if (!planned) plan();
      const next = plans.get(`${here}-${here + Math.sign(done - here)}`);
      // Vorwärts erst, wenn alle Bilder des Schritts da sind. Danach kann nichts mehr stocken.
      if (done > here) waited = ready(here) ? 0 : waited + dt;
      if (next && (done < here || waited === 0 || waited > WAIT)) play(next, Math.abs(done - here) > 1);
    },
  };
}
