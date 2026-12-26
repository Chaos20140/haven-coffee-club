/**
 * Intro: Das Ende des Werbevideos läuft, der Balken zeigt, wie weit der Laden geladen ist.
 * Danach fliegt der Schriftzug aus dem Video zum Leuchtschild über dem Eingang.
 */
export type Format = "quer" | "hoch";
type Rect = { x: number; y: number; width: number; height: number };
/** Teil eines Bildes in Anteilen von 0 bis 1: linker Rand, senkrechte Mitte, Breite. */
type Part = { x: number; y: number; width: number };

/** Der Schriftzug im letzten Bild des Videos, siehe SCHRIFT in werkzeug/intro.py. */
export const MARK: Record<Format, Part> = {
  quer: { x: 0.3955, y: 0.4766, width: 0.209 },
  hoch: { x: 0.196, y: 0.4766, width: 0.608 },
};
/** Das Leuchtschild im ersten Bild der Fahrt, dort gemessen. */
export const SIGN: Record<Format, Part> = {
  quer: { x: 0.3294, y: 0.1344, width: 0.3412 },
  hoch: { x: 0.1796, y: 0.2693, width: 0.6407 },
};
const VIDEO: Record<Format, [number, number]> = { quer: [1440, 810], hoch: [660, 1080] };

const START_WITHIN = 4000; // so lange darf das Video zum Anlaufen brauchen, sonst reicht das Standbild
const STILL_FOR = 1400; // so lange steht das Standbild mindestens
const GIVE_UP = 25000; // danach geht es auch ohne alle Bilder hinein

/** Wo ein Bildteil liegt, wenn das Bild die Fläche füllt (wie object-fit: cover). align 0 = oben bündig, 0.5 = mittig. */
export function coverRect(box: Rect, [w, h]: [number, number], part: Part, align: number): { x: number; y: number; width: number } {
  const scale = Math.max(box.width / w, box.height / h);
  return {
    x: box.x + (box.width - w * scale) / 2 + part.x * w * scale,
    y: box.y + (box.height - h * scale) * align + part.y * h * scale,
    width: part.width * w * scale,
  };
}

/** Der Balken läuft mit dem Video mit und wartet, falls die Bilder langsamer sind. */
export function barGoal(loaded: number, played: number): number {
  const goal = Math.min(loaded || 0, played || 0, 1);
  return Math.max(goal, 0.03);
}

type Options = {
  base: string;
  format: Format;
  /** Kein Video, nur ein Standbild: bei „Bewegung reduzieren“ und im Datensparmodus. */
  still: boolean;
  calm: boolean;
  words: { loading: string; skip: string };
  /** Wo das Leuchtschild gerade steht, null wenn die Seite nicht mehr am Eingang ist. */
  sign: () => { x: number; y: number; width: number } | null;
  /** Der Weg ist frei, die Seite darunter wird bedienbar. */
  onDone: () => void;
};

export function createIntro(root: HTMLElement, o: Options) {
  const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(name)!;
  const curtain = find(".curtain");
  const panel = find(".loading");
  const bar = find(".bar");
  const fill = find(".bar i");
  const percent = find(".percent");
  const skip = document.createElement("button");
  skip.type = "button";
  skip.className = "skip";
  skip.textContent = o.words.skip;
  root.append(skip);
  bar.setAttribute("aria-label", o.words.loading);

  const born = performance.now();
  let shown = 0;
  let still: number | null = null; // seit wann das Standbild steht, statt des Videos
  let leaving = false;
  let video: HTMLVideoElement | null = null;

  function showStill(): void {
    if (still !== null || leaving) return;
    still = performance.now();
    video?.remove();
    video = null;
    const picture = document.createElement("img");
    picture.src = `${o.base}intro/${o.format}.webp`;
    picture.alt = "";
    curtain.append(picture);
  }

  /** Erst das Video holen, dann den Laden: Beides gleichzeitig würde das Video ruckeln lassen. */
  let release = (): void => undefined;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
    if (o.still) {
      showStill();
      return resolve();
    }
    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    video.tabIndex = -1;
    video.setAttribute("aria-hidden", "true");
    video.addEventListener("canplaythrough", () => resolve(), { once: true });
    video.addEventListener("error", () => { showStill(); resolve(); }, { once: true });
    video.src = `${o.base}intro/${o.format}.mp4`;
    curtain.append(video);
    // Im Stromsparmodus lässt das iPhone kein Video von selbst laufen.
    video.play().catch(() => { showStill(); resolve(); });
    setTimeout(resolve, 2500);
    setTimeout(() => { if (video && video.currentTime === 0) showStill(); }, START_WITHIN);
  });

  const played = (now: number): number => {
    if (still !== null) return (now - still) / STILL_FOR;
    if (!video) return 0;
    return video.currentTime / (video.duration - 0.4); // etwas früher voll, damit es am Ende ohne Pause weitergeht
  };

  // Solange das Intro läuft, bleibt die Seite darunter stehen.
  const block = (e: Event) => e.preventDefault();
  root.addEventListener("wheel", block, { passive: false });
  root.addEventListener("touchmove", block, { passive: false });
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") leave(false);
    else if (/^(Arrow|Page|Home|End)/.test(e.key) || (e.key === " " && e.target !== skip)) e.preventDefault();
  };
  addEventListener("keydown", keys);
  skip.addEventListener("click", () => leave(false));

  function leave(fly: boolean): void {
    if (leaving) return;
    leaving = true;
    removeEventListener("keydown", keys);
    root.classList.add("leaving"); // nimmt keine Klicks mehr an
    skip.remove();
    release();
    o.onDone();
    const target = fly && !o.calm ? o.sign() : null;
    const fade = (e: HTMLElement, duration: number, delay = 0) =>
      e.animate([{ opacity: 1 }, { opacity: 0 }], { duration, delay, easing: "ease-in-out", fill: "both" }).finished;
    const end = target ? flyTo(target, fade) : fade(root, o.calm ? 150 : 450);
    void end.catch(() => undefined).then(() => {
      video?.removeAttribute("src"); // gibt den Speicher des Videos frei
      video?.load();
      root.remove();
    });
  }

  async function flyTo(to: { x: number; y: number; width: number }, fade: (e: HTMLElement, duration: number, delay?: number) => Promise<unknown>): Promise<void> {
    const box = curtain.getBoundingClientRect();
    const from = coverRect(box, VIDEO[o.format], MARK[o.format], 0.5);
    const mark = document.createElement("img");
    mark.className = "mark";
    mark.alt = "";
    mark.src = `${o.base}wortmarke.svg`;
    mark.style.width = `${to.width}px`;
    await mark.decode();
    root.append(mark);
    const place = (r: { x: number; y: number; width: number }) => `translate(${r.x}px, ${r.y}px) translateY(-50%) scale(${r.width / to.width})`;
    mark.style.transform = place(to);
    // Der Schriftzug liegt jetzt genau über dem im Video, deshalb darf das Video darunter verschwinden.
    // Er fliegt durchs Dunkle, und erst wenn er am Schild hängt, geht im Laden das Licht an.
    void fade(panel, 250);
    void fade(find(".curtain > :last-child"), 380);
    void fade(curtain, 900, 900);
    // Von Weiß zur warmen Farbe des Schilds
    mark.animate([{ filter: "brightness(0) invert(1) sepia(0)" }, { filter: "brightness(0) invert(0.774) sepia(0.6)" }], { duration: 900, delay: 200, fill: "both" });
    await mark.animate([{ transform: place(from) }, { transform: place(to) }], { duration: 950, delay: 200, easing: "cubic-bezier(0.6, 0, 0.2, 1)", fill: "both" }).finished;
    await new Promise((resolve) => setTimeout(resolve, 550)); // bis das Schild darunter hell genug ist
    await fade(mark, 350);
  }

  let last = born;
  return {
    /** Ab hier darf der Laden laden. */
    ready,
    /** Einmal je Bild aufrufen. loaded: 1 heißt, es ist genug da, um loszugehen. */
    update(now: number, loaded: number): void {
      if (leaving) return;
      const late = now - born > GIVE_UP;
      const goal = barGoal(late ? 1 : loaded, played(now));
      shown += (goal - shown) * (1 - Math.exp((-7 * Math.min(Math.max(now - last, 0), 100)) / 1000));
      last = now;
      if (goal === 1 && shown > 0.99) shown = 1;
      const n = Math.floor(shown * 100);
      fill.style.transform = `scaleX(${shown.toFixed(4)})`;
      if (percent.dataset.n !== String(n)) {
        percent.dataset.n = String(n);
        percent.textContent = `${o.words.loading} ${n}\u202f%`;
        bar.setAttribute("aria-valuenow", String(n));
      }
      if (shown === 1) leave(true);
    },
  };
}
