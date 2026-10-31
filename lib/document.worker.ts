/// <reference lib="webworker" />
import init, { toMarkdownBytes } from "@firecrawl/anydoc-wasm";
import wasmUrl from "@firecrawl/anydoc-wasm/anydoc_wasm_bg.wasm?url";
let ready: Promise<unknown> | undefined;
self.onmessage = async (event: MessageEvent<ArrayBuffer>) => {
  try {
    ready ??= init({ module_or_path: wasmUrl });
    await ready;
    const markdown = toMarkdownBytes(new Uint8Array(event.data));
    self.postMessage({ markdown });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "AnyDoc couldn't convert this PDF.", code: (error as { code?: string }).code });
  }
};
