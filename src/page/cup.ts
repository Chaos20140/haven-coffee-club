/**
 * Der Becher füllt sich in vier Schritten: Eis, Milch, Kaffee oder Matcha, Deckel. Das Scrollen löst jeden Schritt nur aus, danach
 * läuft er in seinem eigenen, gleichmäßigen Tempo ab. Hinge die Bewegung direkt am Finger, liefe sie so ruckweise wie der Finger.
 *
 * Es gibt keine fertige Bildfolge, sondern Einzelteile: das leere Glas dahinter, der Inhalt, die vordere Wand mit dem Aufdruck. Der Inhalt
 * ist in einigen Füllhöhen gerendert (PEGEL in blender/ideen/becher_fuellen.py) und wird dazwischen verschoben statt überblendet. Den Strahl
 * malt die Seite selbst. So ist jedes der 60 Bilder in der Sekunde ein eigenes. Vorher waren es 20, und der Rand sprang jedes Mal um 9 Pixel.
 *
 * Gezeichnet wird direkt auf der Seite und nicht im Helfer: Nur so erscheint jedes Bild genau im Takt des Bildschirms, siehe film.ts.
 */
import type { DrinkId } from "../content";
import { onGraphicsBack } from "../shader";
import { smoothstep } from "../timeline";
import { fetchImage, unpack } from "../unpack";
import parts from "./becher.json";

export const LAST = 90;
/** Ab diesen Bildern beginnt ein neuer Schritt: Eis, Milch, Kaffee oder Matcha, Deckel. */
export const STEPS = [0, 23, 51, 75] as const;
/** Hier ist ein Schritt fertig und der Becher steht ruhig: leer, mit Eis, mit Milch, voll, mit Deckel. */
export const RESTS = [0, 22, 50, 74, LAST] as const;
/** Ab diesem Anteil des Abschnitts beginnt der jeweilige Schritt. Der erste, kurz bevor der Becher ganz oben angekommen ist. */
export const STARTS = [-0.03, 0.17, 0.37, 0.57] as const;
const BACK = 0.07; // so weit muss man zurückscrollen, damit ein Schritt rückwärts läuft. Sonst flackert es an der Grenze
const SPEED = [15.5, 18, 16, 15] as const; // so schnell läuft jeder Schritt, je Sekunde
const WAIT = 4; // so viele Sekunden wartet ein Schritt auf fehlende Bilder, dann geht es ohne weiter

export const stepAt = (n: number): number => STEPS.findLastIndex((first) => n >= first);

/** Wie viele Schritte an dieser Stelle fertig sein sollen. done: wie viele es bisher waren. */
export function wanted(progress: number, done: number): number {
  const forth = STARTS.filter((s) => progress >= s).length;
  const back = STARTS.filter((s) => progress >= s - BACK).length;
  return Math.min(Math.max(done, forth), back);
}

export type Motion = { at: number; speed: number };
/** Ein Stück weiter zum Ziel: läuft weich an, bleibt gleichmäßig und läuft weich aus. Liegt mehr als ein Schritt davor, geht es schneller. */
export function pour({ at, speed }: Motion, to: number, dt: number): Motion {
  const gap = to - at;
  if (gap === 0) return { at, speed: 0 };
  const far = Math.abs(gap);
  const most = SPEED[Math.max(stepAt(Math.min(at, LAST)), 0)]! * (1 + Math.max(far - 30, 0) / 22) * (gap < 0 ? 1.7 : 1);
  const want = Math.sign(gap) * Math.min(most, 1.2 + far * 5);
  const next = speed + (want - speed) * (1 - Math.exp(-dt * 12));
  const there = at + next * dt;
  return Math.sign(to - there) === Math.sign(gap) ? { at: there, speed: next } : { at: to, speed: 0 };
}

const HALF = parts.pegel[25]!; // bis hier reicht die Milch
const FALLS = 2; // so lange fällt der Anfang oder das Ende eines Strahls
/** Zufluss: setzt weich ein, bleibt gleichmäßig, hört weich auf. */
function flow(t: number): number {
  const soft = 0.12;
  const u = Math.min(Math.max(t, 0), 1);
  if (u > 1 - soft) return 1 - (1 - u) ** 2 / (2 * soft * (1 - soft));
  return (u < soft ? u ** 2 / (2 * soft) : u - soft / 2) / (1 - soft);
}
/** Füllhöhe, 0 Boden bis 1 voll. Sie steigt, solange der Strahl unten ankommt. */
export function levelAt(at: number): number {
  const [, iced, milky, full] = RESTS;
  return at < milky ? HALF * flow((at - iced - FALLS) / (milky - iced - FALLS - 0.5)) : HALF + (1 - HALF) * flow((at - milky - FALLS) / (full - milky - FALLS - 0.5));
}
/** Der Strahl: wie weit sein Anfang und sein Ende schon gefallen sind, je 0 bis 1. null: Es fließt gerade nichts. */
export function streamAt(at: number): { second: boolean; tip: number; tail: number } | null {
  const [, iced, milky, full] = RESTS;
  const second = at > milky;
  const [from, to] = second ? [milky, full] : [iced, milky];
  if (at <= from || at >= to) return null;
  const fall = (t: number) => Math.min(Math.max(t, 0), 1) ** 1.6;
  return { second, tip: fall((at - from) / FALLS), tail: fall((at - to + FALLS + 0.4) / FALLS) };
}
/** Zwischen welchen beiden gerenderten Füllhöhen es gerade steht und wie weit es zur zweiten ist. */
export function between(level: number): { low: number; high: number; mix: number } {
  const high = parts.pegel.findIndex((p) => p >= level - 1e-6);
  const low = Math.max(high - (parts.pegel[high]! - level > 1e-6 ? 1 : 0), 0);
  const gap = parts.pegel[high]! - parts.pegel[low]!;
  return { low, high, mix: gap ? (level - parts.pegel[low]!) / gap : 0 };
}

const EVERY = 1.6; // Abstand zwischen zwei Eiswürfeln, in Bildern
const FALL = 9;
const BOUNCE = 2.4;
/** Wo ein Eiswürfel gerade ist: Höhe über seinem Platz (Anteil des Bildes) und Drehung. null: noch nicht unterwegs. */
export function iceAt(cube: number, at: number): { up: number; turn: number } | null {
  const t = at - cube * EVERY;
  if (t <= 0) return null;
  if (t < FALL) {
    const fallen = (t / FALL) ** 1.8;
    return { up: 0.98 * (1 - fallen), turn: (cube % 2 ? -1 : 1) * (0.7 + 0.12 * cube) * (1 - fallen) };
  }
  const b = Math.min((t - FALL) / BOUNCE, 1);
  return { up: 0.016 * 4 * b * (1 - b), turn: 0 };
}
/** Wie hoch der Deckel noch über dem Becher schwebt. */
export const lidAt = (at: number): number => 0.46 * (1 - Math.min(Math.max((at - RESTS[3]) / 14, 0), 1)) ** 2.6;

const BEHIND = [1, 2, 0, 6, 3, 5, 4]; // Eiswürfel von hinten nach vorn

export const SIZE = { width: 600, height: 844 };
// Aus der Kamera in becher_fuellen.py gerechnet: wo der vordere Rand der Oberfläche liegt und wie breit sie dort halb ist
const front = (level: number) => 768.3 - 347.1 * level - 6.1 * level * level;
const wide = (level: number) => 112.1 + 51.4 * level;
const BASE = 772; // darunter bewegt sich nichts mehr
const FLOATS = 0.25; // ab dieser Füllhöhe schwimmt das Eis, dann steigt alles gemeinsam
const SLICES = 8;
const MILK = 26; // so viele Füllhöhen liegen auf dem Bogen der Milch, die übrigen auf dem des Getränks
const [CX, CY, CW, CH] = parts.zelle as [number, number, number, number];

/** Der Strahl im Querschnitt: heller Rand, Lichtstreifen links, dunkler Kern, heller Rand. */
const ACROSS = [0, 0.14, 0.32, 0.46, 0.74, 0.9, 1] as const;
const COFFEE = ["#94683f", "#784b2c", "#96673f", "#7a4d2d", "#633a20", "#6e4427", "#8e6440"] as const;
const STREAM: Record<string, readonly string[]> = {
  milk: ["#f0e7d3", "#f7efdc", "#fffaf0", "#fbf3e2", "#f3e8d3", "#ede0ca", "#f1e6d1"], "milk-sesam": ["#dccdb7", "#e3d5bf", "#f0e4d2", "#e7d9c4", "#d9cab3", "#d2c2ab", "#dccdb7"],
  matcha: ["#b9c56f", "#9aa94f", "#b6c36c", "#9cab50", "#84923a", "#8d9b42", "#b0bc65"], latte: COFFEE, sesam: COFFEE,
};

/** Welche Dateien ein Getränk braucht. Die Milch teilen sich Matcha und Latte. */
export const filesOf = (drink: DrinkId) => ({
  milk: drink === "sesam" ? "inhalt-milch-sesam" : "inhalt-milch", fill: `inhalt-${drink}`, full: `${drink[0]}74`, closed: `${drink[0]}90`,
});
export const SHARED = ["leer", "nass", "vorn", "eis", "deckel"] as const;

export function createCup(canvas: HTMLCanvasElement, base: string) {
  const { width, height } = Object.assign(canvas, SIZE);
  const pen = canvas.getContext("2d")!;
  const inside = Object.assign(document.createElement("canvas"), SIZE).getContext("2d")!; // Inhalt und Strahl, davor die vordere Wand
  const images = new Map<string, HTMLCanvasElement | null>(); // null: unterwegs
  const files = new Map<string, Blob>();
  let drink: DrinkId = "matcha";
  let now: Motion = { at: 0, speed: 0 };
  let done = 0; // so viele Schritte sollen fertig sein
  let waited = 0;
  let time = 0;
  let painted = "";
  let changed = true;

  /** Ein Bild, sobald es da ist. Beim ersten Mal wird es geholt. */
  function get(name: string, tries = 4): HTMLCanvasElement | null {
    const known = images.get(name);
    if (known !== undefined) return known;
    images.set(name, null);
    const file = files.get(name);
    (file ? Promise.resolve(file) : fetchImage(`${base}seite/becher/${name}.webp`)).then((f) => {
      files.set(name, f);
      return unpack(f);
    }).then((image) => {
      const own = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }); // so bleibt es auf der Grafikkarte
      own.getContext("2d")!.drawImage(image, 0, 0);
      image.close();
      images.set(name, own);
      changed = true;
    }).catch(() => setTimeout(() => {
      images.delete(name); // später fragt sonst niemand mehr danach
      if (tries > 1) get(name, tries - 1);
    }, 6000 / tries));
    return null;
  }
  onGraphicsBack.add(() => {
    const names = [...images.keys()];
    images.clear();
    names.forEach((n) => get(n));
  });
  const fetchAll = (id: DrinkId) => [...SHARED, ...Object.values(filesOf(id))].forEach((n) => get(n));

  /** Eine gerenderte Füllhöhe, auf eine andere geschoben: Oberfläche und Eis rücken als Ganzes, darunter dehnt sich das Getränk mit. */
  function content(index: number, level: number, alpha: number): void {
    const { milk, fill } = filesOf(drink);
    const sheet = get(index < MILK ? milk : fill);
    if (!sheet || alpha <= 0) return;
    const cell = index < MILK ? index : index - MILK;
    const left = (cell % parts.spalten) * CW;
    const top = Math.floor(cell / parts.spalten) * CH - CY;
    inside.globalAlpha = alpha;
    const own = parts.pegel[index]!;
    /** Zeilen des Bildes an andere Zeilen. Unten auf ganze Pixel, sonst sieht man die Naht. */
    const strip = (from: number, to: number, y: number, end: number, scale: number) =>
      inside.drawImage(sheet, left, top + from, CW, to - from, width / 2 + (CX - width / 2) * scale, y, CW * scale, end - y);
    if (own === level || own < FLOATS || level < FLOATS) return strip(CY, CY + CH, CY, CY + CH, 1); // das Eis steht noch, nur der Rand steigt
    const scale = wide(level) / wide(own);
    const to = Math.round(front(level)) + 6;
    const from = to + front(own) - front(level);
    strip(CY, from, CY - (from - to), to, scale);
    let y = to;
    for (let k = 1; k <= SLICES; k++) {
      const end = Math.round(to + ((BASE - to) * k) / SLICES);
      const back = (v: number) => BASE - ((BASE - v) * (BASE - from)) / (BASE - to);
      strip(back(y), back(end), y, end, 1 + (scale - 1) * (1 - (k - 0.5) / SLICES));
      y = end;
    }
    strip(BASE, CY + CH, BASE, CY + CH, 1);
  }

  function stream(level: number): void {
    const s = streamAt(now.at);
    if (!s) return;
    const x = 330;
    const start = -14;
    const hit = front(level) - 19; // hier taucht er ein
    const from = start + (hit - start) * s.tail;
    const to = start + (hit - start) * s.tip;
    if (to - from < 3) return;
    const run = time * 900; // so schnell wandern die Wellen des Strahls nach unten, Pixel je Sekunde
    const half = (y: number): number => {
      let r = 12 - (4 * y) / hit + 0.55 * Math.sin((y - run) * 0.021) + 0.3 * Math.sin((y - run) * 0.047 + 1);
      if (s.tip < 1) r *= Math.sqrt(Math.min((to - y) / 16, 1)); // rund wie ein Tropfen
      else r += 9 * Math.max(1 - (to - y) / 32, 0) ** 2; // wo er eintaucht, wird er breiter
      return s.tail > 0 ? r * Math.sqrt(Math.min((y - from) / 60, 1)) : r;
    };
    const middle = (y: number) => x + 0.9 * Math.sin((y - run) * 0.009) * (1 - y / height);
    const rows: number[] = [];
    for (let y = from; y < to; y += 6) rows.push(y);
    rows.push(to);
    inside.globalAlpha = 1;
    inside.beginPath();
    rows.forEach((y) => inside.lineTo(middle(y) - half(y), y));
    const end = half(to);
    if (s.tip === 1) inside.quadraticCurveTo(middle(to), to + 9, middle(to) + end, to);
    rows.reverse().forEach((y) => inside.lineTo(middle(y) + half(y), y));
    const { milk } = filesOf(drink);
    const paint = inside.createLinearGradient(x - 11, 0, x + 11, 0);
    STREAM[s.second ? drink : milk.replace("inhalt-milch", "milk")]!.forEach((c, i) => paint.addColorStop(ACROSS[i]!, c));
    inside.fillStyle = paint;
    inside.fill();
  }

  function falling(at: number): void {
    const sheet = get("eis");
    if (!sheet) return;
    for (const k of BEHIND) {
      const c = iceAt(k, at);
      if (!c) continue;
      const { ort: [x, y, w, h], blatt } = parts.eis[k] as { ort: [number, number, number, number]; blatt: number };
      inside.setTransform(Math.cos(c.turn), Math.sin(c.turn), -Math.sin(c.turn), Math.cos(c.turn), x + w / 2, y + h / 2 - c.up * height);
      inside.drawImage(sheet, blatt, 0, w, h, -w / 2, -h / 2, w, h);
    }
    inside.resetTransform();
  }

  /** Blendet in dieser Fläche von allem bisher Gezeichneten zu einem fertigen Bild über. */
  function become(image: HTMLCanvasElement | null, share: number, [x, y, w, h]: readonly [number, number, number, number] = [0, 0, width, height]): void {
    if (!image || share <= 0) return;
    pen.globalAlpha = share;
    if (share < 1) {
      pen.globalCompositeOperation = "destination-out";
      pen.fillStyle = "#000";
      pen.fillRect(x, y, w, h);
      pen.globalCompositeOperation = "lighter"; // beides zusammen ergibt wieder genau einen Becher, auch an durchsichtigen Stellen
    } else pen.clearRect(x, y, w, h);
    pen.drawImage(image, x, y);
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "source-over";
  }
  const veil = pen.createLinearGradient(0, 0, 0, 110);
  for (let i = 0; i <= 6; i++) veil.addColorStop(i / 6, `rgb(0 0 0 / ${1 - smoothstep(0, 1, i / 6)})`);

  function paint(at: number): void {
    const [, iced, , whole] = RESTS;
    const { full, closed } = filesOf(drink);
    pen.clearRect(0, 0, width, height);
    if (at >= whole && get(full)) {
      pen.drawImage(get(full)!, 0, 0);
      const lid = get("deckel");
      const [x, y] = parts.deckel as [number, number];
      if (lid && at > whole) pen.drawImage(lid, x, y - lidAt(at) * height);
      become(get(closed), smoothstep(LAST - 4, LAST, at));
    } else {
      const level = levelAt(at);
      const empty = get("leer");
      if (empty) pen.drawImage(empty, 0, 0);
      const wet = smoothstep(0, 0.06, level); // mit Getränk ist der Glasboden dunkler, ebenso der Schatten
      if (wet) become(get("nass"), wet, parts.nass as [number, number, number, number]);
      inside.globalAlpha = 1;
      inside.globalCompositeOperation = "source-over";
      inside.clearRect(0, 0, width, height);
      if (at < iced) falling(at);
      const share = smoothstep(iced - 1.4, iced, at);
      const { low, high, mix } = between(level);
      content(low, level, share * (1 - mix));
      inside.globalCompositeOperation = "lighter";
      if (mix) content(high, level, mix);
      inside.globalCompositeOperation = "source-over";
      stream(level);
      const wall = get("vorn");
      if (wall) {
        inside.globalAlpha = 1;
        inside.globalCompositeOperation = "source-atop"; // nur dort, wo etwas dahinter ist
        inside.drawImage(wall, parts.vorn[0]!, parts.vorn[1]!);
      }
      pen.drawImage(inside.canvas, 0, 0);
      become(get(full), smoothstep(whole - 1.2, whole, at));
    }
    // Oben läuft das Bild weich aus, sonst sähe man, wo der Strahl beginnt
    pen.globalCompositeOperation = "destination-out";
    pen.fillStyle = veil;
    pen.fillRect(0, 0, width, 110);
    pen.globalCompositeOperation = "source-over";
  }

  /** Ist alles da, um von hier aus den nächsten Schritt zu zeigen? */
  function ready(at: number): boolean {
    const { milk, fill, full } = filesOf(drink);
    const [, iced, milky] = RESTS;
    return [at < iced ? "eis" : at < milky ? milk : fill, "leer", "nass", "vorn", ...(at >= milky ? [full] : [])].every((n) => get(n));
  }

  return {
    get at() { return now.at; },
    /** Bilder schon holen, bevor der Becher zu sehen ist. */
    prepare: () => fetchAll(drink),
    pick(id: DrinkId, still: boolean): void {
      if (id === drink) return;
      drink = id;
      if (!still) now = { at: Math.min(now.at, RESTS[1]), speed: 0 }; // das Eis bleibt, der Rest läuft neu ein
      changed = true;
    },
    /** progress: wie weit der Abschnitt gescrollt ist, 0 bis 1. */
    update(progress: number, dt: number, still: boolean): void {
      done = wanted(progress, done);
      const to = RESTS[done]!;
      if (still) now = { at: to, speed: 0 };
      else {
        // Ein Schritt beginnt erst, wenn alle seine Bilder da sind. Danach kann nichts mehr stocken.
        const starts = to > now.at && (RESTS as readonly number[]).includes(now.at) && now.at < RESTS[3];
        waited = starts && !ready(now.at) ? waited + dt : 0;
        if (waited === 0 || waited > WAIT) now = pour(now, to, dt);
      }
      time += dt;
      const key = `${drink}${now.at.toFixed(3)}`;
      if (key === painted && !changed) return;
      painted = key;
      changed = false;
      paint(now.at);
    },
  };
}
