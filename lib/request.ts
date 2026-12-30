// Enforce a byte cap even when Content-Length is absent or inaccurate.
export async function boundedJSON(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new RangeError();
  if (!request.body || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") throw new Error();
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const timer = setTimeout(() => { void reader.cancel().catch(() => {}); }, 5000);
  try {
    let text = "", size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw new RangeError();
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

export const failure = (error: string, status: number) => Response.json({ ok: false, error }, { status });
