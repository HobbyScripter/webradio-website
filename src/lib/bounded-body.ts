export type BoundedTextResult =
  | { ok: true; text: string }
  | { ok: false; tooLarge: boolean };

/**
 * Read a request body with a hard byte cap, stopping before an oversized body
 * is buffered in memory. Checks `Content-Length` first and enforces the same
 * cap while streaming, so a missing or wrong header cannot bypass the limit.
 */
export async function readBoundedText(
  request: Request,
  maxBytes = 16_384,
): Promise<BoundedTextResult> {
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isFinite(length) || length < 0) return { ok: false, tooLarge: false };
    if (length > maxBytes) return { ok: false, tooLarge: true };
  }
  if (!request.body) return { ok: true, text: '' };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          /* body is discarded */
        }
        return { ok: false, tooLarge: true };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, tooLarge: false };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}
