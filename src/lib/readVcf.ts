"use client";

import type { ParseResult } from "./vcard";
import type { VcfWorkerReply } from "./vcf.worker";

export interface VcfRead {
  /** Resolves with the kept cards, or rejects (unreadable file, worker failed, cancelled). */
  result: Promise<ParseResult>;
  /** Stops reading at once; `result` rejects with "cancelled". */
  cancel: () => void;
}

/** Reads a .vcf in a Web Worker (vcf.worker.ts), reporting the share of bytes read, 0–1. */
export function readVcf(file: File, onProgress: (share: number) => void): VcfRead {
  const worker = new Worker(new URL("./vcf.worker.ts", import.meta.url), { type: "module" });
  let settle: { reject: (e: Error) => void } | null = null;
  const result = new Promise<ParseResult>((resolve, reject) => {
    settle = { reject };
    const finish = () => {
      settle = null;
      worker.terminate();
    };
    worker.onmessage = (e: MessageEvent<VcfWorkerReply>) => {
      const m = e.data;
      if (m.type === "progress") onProgress(m.size ? m.read / m.size : 1);
      else if (m.type === "done") {
        finish();
        resolve(m.result);
      } else {
        finish();
        reject(new Error("unreadable"));
      }
    };
    const failed = () => {
      finish();
      reject(new Error("worker"));
    };
    worker.onerror = failed;
    worker.onmessageerror = failed;
  });
  worker.postMessage(file);
  return {
    result,
    cancel: () => {
      worker.terminate();
      settle?.reject(new Error("cancelled"));
      settle = null;
    },
  };
}
