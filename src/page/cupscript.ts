/**
 * Das Drehbuch des Bechers. Er füllt sich in vier Schritten: Eis, Milch, Kaffee oder Matcha, Deckel. Das Scrollen löst jeden Schritt nur aus,
 * danach läuft er in seinem eigenen, gleichmäßigen Tempo ab. Hinge die Bewegung direkt am Finger, liefe sie so ruckweise wie der Finger.
 *
 * Hier wird nur gerechnet: welche Schicht des Bechers wann wo liegt. Ein ganzer Schritt steht fest, bevor er beginnt. cup.ts gibt ihn dann
 * auf einmal an den Browser ab, der ihn ohne die Seite abspielt.
 */
import { smoothstep } from "../timeline";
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

export const SIZE = { width: 600, height: 844 };
// Aus der Kamera in becher_fuellen.py gerechnet: wo der vordere Rand der Oberfläche liegt und wie breit sie dort halb ist
export const front = (level: number) => 768.3 - 347.1 * level - 6.1 * level * level;
const wide = (level: number) => 112.1 + 51.4 * level;
export const BASE = 772; // darunter bewegt sich nichts mehr
export const FLOATS = 20; // ab dieser Füllhöhe (Nummer in pegel) schwimmt das Eis, dann steigt alles gemeinsam
export const LEVELS = parts.pegel.length;
export const MILK = 26; // so viele Füllhöhen liegen auf dem Bogen der Milch, die übrigen auf dem des Getränks
/** Zeile, an der eine Füllhöhe geteilt ist: Darüber rücken Oberfläche und Eis als Ganzes, darunter dehnt sich das Getränk mit. */
export const cutOf = (index: number) => Math.round(front(parts.pegel[index]!)) + 6;
/** Der Strahl beginnt über dem Bild und taucht so weit über dem vorderen Rand ein. Sein Bild ist LONG hoch und endet DIP unter dieser Stelle. */
export const TOP = -14;
export const SINKS = 19;
export const DIP = 9;
export const LONG = 800;

/** Wie eine Schicht gerade liegt: Deckkraft, nach unten geschoben (Pixel im Bild), gedehnt, gedreht. */
export type Pose = { o: number; y: number; sx: number; sy: number; turn: number };
const pose = (o: number, y = 0, sx = 1, sy = 1, turn = 0): Pose => ({ o, y, sx, sy, turn });
const HIDDEN = pose(0);

/** Wie hoch die Beschriftung neben dem Becher steht, als Anteil seiner halben Höhe. Sie folgt dem, was gerade hineinkommt. */
const labelAt = (at: number): number =>
  at < 23 ? 0.1 : at < 51 ? 0.05 + 0.5 * smoothstep(20, 50, at) : at < 75 ? 0.55 + 0.4 * smoothstep(50, 75, at) : 1.2;

/** Alle beweglichen Schichten an einer Stelle. Was hier fehlt (Glas, vordere Wand), liegt immer still. */
export function posesAt(at: number): Record<string, Pose> {
  const [, iced, , whole] = RESTS;
  const all: Record<string, Pose> = {};
  const level = levelAt(at);
  all.foot = pose(smoothstep(0, 0.06, level)); // mit Getränk ist der Glasboden dunkler, ebenso der Schatten

  for (let k = 0; k < parts.eis.length; k++) {
    const c = at < iced + 0.4 ? iceAt(k, at) : null;
    all[`ice${k}`] = c ? pose(1, -c.up * SIZE.height, 1, 1, c.turn) : HIDDEN;
  }

  // Der Inhalt: Die niedrigere Füllhöhe deckt ganz, die höhere blendet darüber ein. Die vorige bleibt noch einen Moment darunter liegen,
  // sonst schiene für einen Augenblick der Hintergrund durch.
  const share = smoothstep(iced - 1.4, iced, at);
  const { low, high, mix } = between(level);
  for (let i = 0; i < LEVELS; i++) {
    const o = i === low || (i === low - 1 && mix < 0.15) ? share : i === high ? mix * share : 0;
    if (i < FLOATS) {
      all[`level${i}`] = pose(o);
      continue;
    }
    const own = parts.pegel[i]!;
    const shift = o > 0 && level > parts.pegel[FLOATS]! ? front(level) - front(own) : 0;
    const scale = shift ? wide(level) / wide(own) : 1;
    const cut = cutOf(i);
    all[`body${i}`] = pose(o, 0, (1 + scale) / 2, (BASE - cut - shift) / (BASE - cut));
    all[`level${i}`] = pose(o, shift, scale);
  }

  const s = streamAt(at);
  const hit = front(level) - SINKS;
  for (const second of [false, true]) {
    const name = second ? "2" : "1";
    const on = s?.second === second ? s : null;
    const deep = !on ? 0 : on.tail > 0 ? TOP + (hit - TOP) * on.tail + LONG - DIP - hit : (on.tip - 1) * (hit - TOP);
    all[`path${name}`] = on ? pose(1, front(level) - front(0)) : HIDDEN; // steigt mit der Oberfläche
    all[`stream${name}`] = on ? pose(1, deep) : HIDDEN; // fällt darin herunter
    all[`mouth${name}`] = pose(on && on.tip === 1 && on.tail < 0.7 ? 1 : 0); // wo er eintaucht, ist er breiter
  }

  all.full = pose(smoothstep(whole - 1.2, whole, at));
  all.lid = at > whole ? pose(1, -lidAt(at) * SIZE.height) : HIDDEN;
  all.closed = pose(smoothstep(LAST - 4, LAST, at));
  all.label = pose(1, -0.58 * labelAt(at) * SIZE.height);
  return all;
}

export const RATE = 60; // so viele Stützstellen je Sekunde hat ein Weg, dazwischen geht es gerade weiter
/** Alle Stellen auf dem Weg von hier bis zum Ziel, RATE je Sekunde. */
export function wayTo(from: Motion, to: number): Motion[] {
  const way = [from];
  for (let m = from; m.at !== to && way.length < 1200; way.push(m)) m = pour(pour(m, to, 0.5 / RATE), to, 0.5 / RATE);
  return way;
}

export type Key = Pose & { t: number };
const EXACT = { o: 0.004, y: 0.06, sx: 0.0003, sy: 0.0003, turn: 0.001 } as const; // so weit darf eine gerade Strecke danebenliegen
const FIELDS = Object.keys(EXACT) as (keyof Pose)[];
/** Macht aus den Lagen einer Schicht (alle 1/RATE Sekunden eine) möglichst wenige Stützstellen. null: Sie bewegt sich nicht. */
export function keysOf(poses: readonly Pose[]): Key[] | null {
  const n = poses.length;
  let seen = poses.find((p) => p.o > 0);
  if (!seen || poses.every((p) => FIELDS.every((f) => p[f] === poses[0]![f]))) return null;
  // Unsichtbar bleibt eine Schicht dort, wo sie auftaucht oder verschwunden ist
  const held = poses.map((p) => (p.o > 0 ? (seen = p) : { ...seen!, o: 0 }));
  const moving = FIELDS.filter((f) => held.some((p) => p[f] !== held[0]![f]));
  const keep = new Set([0, n - 1]);
  const split = (a: number, b: number): void => {
    let worst = 1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const u = (i - a) / (b - a);
      for (const f of moving) {
        const off = Math.abs(held[i]![f] - held[a]![f] - (held[b]![f] - held[a]![f]) * u) / EXACT[f];
        if (off > worst) [worst, at] = [off, i];
      }
    }
    if (at < 0) return;
    keep.add(at);
    split(a, at);
    split(at, b);
  };
  split(0, n - 1);
  return [...keep].sort((a, b) => a - b).map((i) => ({ ...held[i]!, t: i / (n - 1) }));
}
