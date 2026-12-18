export async function safeFetchJson<T = any>(
  input: RequestInfo | URL,
  init?: RequestInit & { timeoutMs?: number }
): Promise<{ res: Response; data: T }> {
  const { timeoutMs = 55000, ...fetchInit } = init || {};
  const controller = new AbortController();
  const existingSignal = fetchInit.signal;

  if (existingSignal) {
    if (existingSignal.aborted) {
      controller.abort();
    } else {
      existingSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(input, {
      ...fetchInit,
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    if (err?.name === 'AbortError') {
      throw new Error(
        'The analysis request timed out before the server finished. Try again or split very long scripts into smaller scenes.'
      );
    }
    throw new Error(err?.message || 'Network request failed. Check your connection and retry.');
  }

  clearTimeout(timer);
  const rawText = await res.text();
  const trimmed = rawText.trim();

  let parsed: any = {};
  if (trimmed.length > 0) {
    if (trimmed.startsWith('<')) {
      if (res.status === 502 || res.status === 504 || res.status === 408) {
        throw new Error(
          `The server gateway timed out while processing this request (HTTP ${res.status}). Please retry in a moment or shorten the input.`
        );
      }
      throw new Error(
        `The server returned an unexpected HTML page (HTTP ${res.status}) instead of JSON. Please retry in a moment.`
      );
    }

    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error(
        `Invalid server response (HTTP ${res.status}): ${trimmed.slice(0, 140)}`
      );
    }
  }

  if (!res.ok) {
    throw new Error(parsed?.error || parsed?.message || `Request failed (HTTP ${res.status}).`);
  }

  return { res, data: parsed as T };
}
