// Android'de fetch'in zaman aşımı yok: takılan tek istek bütün eşitleme sırasını bekletir.
// Süre gövdenin okunmasını da kapsar; bu yüzden yanıt tamamen okunup verilir.
export const REQUEST_TIMEOUT_MS = 60e3;

export const timedFetch = (request: typeof fetch, ms = REQUEST_TIMEOUT_MS) => (async (url: any, init: any = {}) => {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("timeout"));
      abort.abort();
    }, ms);
  });
  const read = async () => {
    const res = await request(url, { ...init, signal: abort.signal });
    const text = await res.text();
    return new Response(text || null, { status: res.status, headers: res.headers });
  };
  try { return await Promise.race([read(), timeout]); }
  finally { clearTimeout(timer); }
}) as typeof fetch;
