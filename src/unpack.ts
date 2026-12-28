/**
 * Packt Bilder im Hintergrund aus. Safari würde sonst bei jedem einzelnen Bild die ganze Seite anhalten,
 * gemessen 80 bis 110 ms am Stück. Klappt es im Hintergrund nicht, geht es auf dem alten Weg weiter.
 */
type Job = { file: Blob; options: ImageBitmapOptions | undefined; done: (image: ImageBitmap | Promise<ImageBitmap>) => void };
const HELPERS = 2;
const jobs = new Map<number, Job>();
let helpers: Worker[] | null = null;
let count = 0;

function direct(id: number): void {
  const job = jobs.get(id);
  jobs.delete(id);
  job?.done(createImageBitmap(job.file, job.options)); // ein kaputtes Bild wird hier abgelehnt
}

function hire(): Worker[] {
  if (typeof Worker === "undefined") return [];
  try {
    return Array.from({ length: HELPERS }, () => {
      const w = new Worker(new URL("./unpack.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = ({ data }: MessageEvent<{ id: number; image?: ImageBitmap }>) => {
        if (!data.image) return direct(data.id);
        jobs.get(data.id)?.done(data.image);
        jobs.delete(data.id);
      };
      w.onerror = () => { // Helfer startet nicht: alles Offene selbst machen
        helpers = [];
        for (const id of [...jobs.keys()]) direct(id);
      };
      return w;
    });
  } catch {
    return [];
  }
}

export function unpack(file: Blob, options?: ImageBitmapOptions): Promise<ImageBitmap> {
  helpers ??= hire();
  const id = count++;
  return new Promise((done) => {
    jobs.set(id, { file, options, done });
    const helper = helpers![id % HELPERS];
    if (helper) helper.postMessage({ id, file, options });
    else direct(id);
  });
}

/** Holt eine Bilddatei. Antwortet der Server mit etwas anderem als einem Bild, schlägt es fehl. */
export async function fetchImage(url: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok || !r.headers.get("content-type")?.startsWith("image/")) throw new Error(`${url}: ${r.status}`);
  return r.blob();
}
