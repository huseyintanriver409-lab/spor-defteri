import { afterEach, expect, it, vi } from "vitest";
import { timedFetch } from "../apps/mobile/src/cloud/timedFetch";

afterEach(() => vi.useRealTimers());

it("yanıtı, durumu ve etag'i aynen geçirir", async () => {
  const f = timedFetch((async () => new Response('{"ad":"Göğüs"}', { status: 200, headers: { etag: "e1" } })) as typeof fetch);
  const res = await f("https://x");
  expect([res.status, res.headers.get("etag"), await res.json()]).toEqual([200, "e1", { ad: "Göğüs" }]);
  const empty = await timedFetch((async () => new Response(null, { status: 204 })) as typeof fetch)("https://x");
  expect([empty.status, await empty.text()]).toEqual([204, ""]);
});

it("takılan istek ve takılan gövde süre dolunca bırakılır", async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  const hang = new Promise<never>(() => {});
  for (const request of [
    (_: unknown, init: RequestInit) => { signal = init.signal!; return hang; },
    async (_: unknown, init: RequestInit) => { signal = init.signal!; return { status: 200, headers: new Headers(), text: () => hang }; },
  ]) {
    const failed = expect(timedFetch(request as unknown as typeof fetch, 1000)("https://x")).rejects.toThrow("timeout");
    await vi.advanceTimersByTimeAsync(1000);
    await failed;
    expect(signal!.aborted).toBe(true);
  }
  expect(vi.getTimerCount()).toBe(0);
});
