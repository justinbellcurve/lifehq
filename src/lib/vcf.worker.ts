/*
 * Reads a .vcf off the page's thread (ImportView via readVcf): the file is streamed and parsed piece
 * by piece, so a 60 MB export full of photos never freezes the page. Only the kept cards (name,
 * birthday, phones, email, UID) are posted back; nothing else leaves this worker.
 */
import { VcfReader } from "./vcard.ts";

export type VcfWorkerReply =
  | { type: "progress"; read: number; size: number }
  | { type: "done"; result: ReturnType<VcfReader["end"]> }
  | { type: "error" };

const post = (m: VcfWorkerReply) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (e: MessageEvent<File>) => {
  const file = e.data;
  try {
    const reader = new VcfReader();
    const stream = file.stream().getReader();
    let read = 0;
    let shown = -1;
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      reader.bytes(value);
      read += value.byteLength;
      const pct = file.size ? Math.floor((read / file.size) * 100) : 100;
      if (pct !== shown) {
        shown = pct;
        post({ type: "progress", read, size: file.size });
      }
    }
    post({ type: "done", result: reader.end() });
  } catch {
    post({ type: "error" });
  }
};
