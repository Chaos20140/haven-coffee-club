/** Helfer im Hintergrund: packt ein Bild aus und gibt es zurück. Gegenstück zu unpack.ts. */
type Job = { id: number; file: Blob };
const me = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage(answer: unknown, move?: Transferable[]): void };

me.onmessage = async ({ data: { id, file } }) => {
  try {
    const image = await createImageBitmap(file);
    me.postMessage({ id, image }, [image]);
  } catch {
    me.postMessage({ id });
  }
};
