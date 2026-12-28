type Options<R, B> = {
  count: number;
  /** Nur diese Bilder laden, sonst alle. */
  only?: number[];
  /** 2 * radius + 1 Bilder bleiben entpackt, drei Viertel davon in Laufrichtung voraus. */
  radius: number;
  load: (index: number) => Promise<R>;
  decode: (raw: R) => Promise<B>;
  retryDelay?: number;
  onChange?: () => void;
};

const COARSE = 16;
const PARALLEL = 6;
const DECODING = 4;
const ATTEMPTS = 3;
const REVIVE_AFTER = 5000;
/** Über mehr fehlende Bilder hinweg wird nicht geblendet, sonst sieht man alles doppelt. */
const WIDEST = 8;

/** Erst jedes 16. Bild, dann jedes 8. und so weiter: Früh ist überall etwas da. */
export function loadOrder(count: number): number[] {
  const order = new Set<number>();
  for (let step = COARSE; step >= 1; step = Math.floor(step / 2)) {
    for (let i = 0; i < count; i += step) order.add(i);
  }
  return [...order];
}

/**
 * Lädt alle Bilder gepackt, hält aber nur wenige entpackt im Speicher.
 * Entpackt wären alle 233 Bilder zusammen über 1 GB groß, zu viel für Handys.
 */
export class FrameStore<R, B extends { close(): void }> {
  private raws = new Map<number, R>();
  private bitmaps = new Map<number, B>();
  private pending = new Set<number>();
  private abandoned = new Set<number>();
  private open = 0; // laufende Anfragen und wartende Wiederholungen
  private revivedAt = 0;
  private readonly total: number;
  private queue: number[];
  private attempts = new Map<number, number>();
  private center = 0;
  private forward = 1; // Laufrichtung, 1 oder -1
  private lead = 0; // so viele Bilder ist man weiter, bis ein jetzt begonnenes Bild fertig ist
  private wanted: number[] = [];
  private disposed = false;

  constructor(private readonly o: Options<R, B>) {
    this.queue = o.only ? [...o.only] : loadOrder(o.count);
    this.total = this.queue.length;
    this.plan();
  }

  get size(): number {
    return this.bitmaps.size;
  }

  /** Anteil der geladenen Bilder von 0 bis 1. */
  get loaded(): number {
    return this.raws.size / this.total;
  }

  /** Ob noch etwas geladen wird. */
  get busy(): boolean {
    return this.queue.length > 0 || this.open > 0;
  }

  /** Aufgegebene Bilder neu versuchen, zum Beispiel wenn das Netz zurück ist. */
  revive(): void {
    if (this.disposed || this.abandoned.size === 0) return;
    this.revivedAt = Date.now();
    this.queue.push(...this.abandoned);
    this.abandoned.clear();
    this.attempts.clear();
    this.start();
  }

  start(): void {
    for (let i = 0; i < PARALLEL; i++) void this.work();
  }

  focus(index: number): void {
    if (index !== this.center) {
      const step = index - this.center;
      const speed = Math.abs(step) > this.o.radius ? 0 : Math.abs(step); // ein Sprung ist kein Tempo
      this.forward = Math.sign(step);
      this.lead = Math.min(speed * 2, this.o.radius);
      this.center = index;
      this.plan();
    } else if (this.lead > 0) {
      this.lead = 0;
      this.plan();
    }
    if (Date.now() - this.revivedAt > REVIVE_AFTER && this.wanted.some((i) => this.abandoned.has(i))) this.revive();
    this.pump();
  }

  /** Genau dieses Bild, falls es schon entpackt ist. */
  exact(index: number): B | null {
    return this.bitmaps.get(index) ?? null;
  }

  nearest(index: number): B | null {
    const close = this.closest(this.bitmaps.keys(), index);
    return close === null ? null : this.bitmaps.get(close)!;
  }

  /** Die beiden Bilder um eine Stelle und wie viel vom zweiten zu sehen ist. Fehlt eins, geht es weich bis zum nächsten. */
  around(at: number): { low: B; high: B; mix: number } | null {
    let low = -Infinity;
    let high = Infinity;
    for (const k of this.bitmaps.keys()) {
      if (k <= at && k > low) low = k;
      if (k >= at && k < high) high = k;
    }
    if (low === high) return { low: this.bitmaps.get(low)!, high: this.bitmaps.get(low)!, mix: 0 };
    if (high - low > WIDEST) low = high = at - low <= high - at ? low : high;
    const from = this.bitmaps.get(low);
    return from ? { low: from, high: this.bitmaps.get(high)!, mix: high > low ? (at - low) / (high - low) : 0 } : null;
  }

  dispose(): void {
    this.disposed = true;
    this.queue = [];
    for (const b of this.bitmaps.values()) b.close();
    this.bitmaps.clear();
    this.raws.clear();
  }

  /** Bilder um die aktuelle Stelle, das wichtigste zuerst: in Laufrichtung voraus, bei hohem Tempo gleich weiter vorn. */
  private plan(): void {
    const { radius, count } = this.o;
    const ahead = Math.ceil(radius * 1.5);
    const cost = (d: number) => Math.abs(d - this.lead) + (d < 0 ? 2 : 0);
    this.wanted = Array.from({ length: 2 * radius + 1 }, (_, i) => i - (2 * radius - ahead))
      .sort((a, b) => cost(a) - cost(b))
      .map((d) => this.center + d * this.forward)
      .filter((i) => i >= 0 && i < count);
  }

  private closest(keys: Iterable<number>, index: number): number | null {
    let best: number | null = null;
    for (const k of keys) if (best === null || Math.abs(k - index) < Math.abs(best - index)) best = k;
    return best;
  }

  /** Was gerade zu sehen ist, wird zuerst geladen, danach der Rest von grob nach fein. */
  private next(): number | undefined {
    const near = new Set(this.wanted);
    const at = this.queue.findIndex((i) => near.has(i));
    return at >= 0 ? this.queue.splice(at, 1)[0] : this.queue.shift();
  }

  private async work(): Promise<void> {
    for (let i = this.next(); i !== undefined; i = this.next()) {
      try {
        this.open++;
        const raw = await this.o.load(i);
        if (this.disposed) return;
        this.raws.set(i, raw);
        this.pump();
      } catch {
        if (this.disposed) return;
        this.retry(i);
      } finally {
        this.open--;
      }
      this.o.onChange?.();
    }
  }

  private retry(index: number): void {
    const n = (this.attempts.get(index) ?? 0) + 1;
    this.attempts.set(index, n);
    if (n >= ATTEMPTS) {
      this.abandoned.add(index); // Bis revive() nimmt nearest() den Nachbarn.
      return;
    }
    this.open++;
    setTimeout(() => {
      this.open--;
      if (this.disposed) return;
      this.queue.push(index);
      void this.work();
    }, (this.o.retryDelay ?? 1500) * n);
  }

  /**
   * Entpackt das Wichtigste zuerst und nur wenige Bilder gleichzeitig. Nach jedem Bild
   * wird neu entschieden, so bleibt bei schnellem Wischen nichts Überholtes liegen.
   */
  private pump(): void {
    while (!this.disposed && this.pending.size < DECODING) {
      const known = (i: number) => this.bitmaps.has(i) || this.pending.has(i);
      let index = this.wanted.find((i) => this.raws.has(i) && !known(i));
      if (index === undefined && !this.wanted.some(known)) {
        // Rund um die Stelle ist noch nichts geladen: wenigstens das nächstgelegene Bild zeigen.
        const close = this.closest(this.raws.keys(), this.center);
        if (close !== null && !known(close)) index = close;
      }
      if (index === undefined) return;
      void this.unpack(index);
    }
  }

  private async unpack(index: number): Promise<void> {
    this.pending.add(index);
    try {
      const bitmap = await this.o.decode(this.raws.get(index)!);
      if (this.disposed) return bitmap.close();
      this.bitmaps.set(index, bitmap);
      this.trim();
      this.o.onChange?.();
    } catch {
      this.raws.delete(index);
      if (!this.disposed) this.retry(index);
    } finally {
      this.pending.delete(index);
      this.pump();
    }
  }

  private trim(): void {
    while (this.bitmaps.size > 2 * this.o.radius + 1) {
      // Was hinter einem liegt, zählt dreifach: So bleibt genau das Fenster aus plan() übrig.
      const away = (k: number) => (k - this.center) * this.forward * (Math.sign(k - this.center) === this.forward ? 1 : -3);
      let far = this.center;
      for (const k of this.bitmaps.keys()) if (away(k) >= away(far)) far = k;
      this.bitmaps.get(far)?.close();
      this.bitmaps.delete(far);
    }
  }
}
