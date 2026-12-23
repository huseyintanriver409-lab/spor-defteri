import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { expect, it } from "vitest";
import { AuthError, notitaClient } from "@spor-defteri/sync";
import { syncNotita, type NotitaArchive } from "@spor-defteri/core/notita";

const main = "notita.json", trial = "reptrack-notita-deneme.json";
const day = "2026-12-23", now = +new Date(2026, 11, 23, 12);
const empty: NotitaArchive = { app: "notita", schema: 5, rev: 3, writtenBy: "user",
  notes: [], deleted: [], groups: [], routines: [], checks: [], kinds: [], extra: { value: 1 } };
const compute = (archive: NotitaArchive) => syncNotita({ archive, now, sessions: [],
  programs: [{ id: "a", name: "A", items: [] }],
  plan: { days: { WE: { prog: "a" } }, until: day, dur: 45, remind: 0 } });
const backup = async () => {};

function drive() {
  const original = "  " + JSON.stringify(empty);
  const files = new Map([["real", { name: main, raw: original, version: 1 }]]);
  const writes: string[] = [], events: string[] = [], tags: (string | null)[] = [];
  const state = { conflicts: 0, deleteFails: false, corrupt: false, noTag: false, patchFails: false };
  const change = () => {
    const file = files.get("real")!;
    file.version++;
    file.raw = JSON.stringify({ ...empty, rev: file.version + 2, remote: file.version });
  };
  const fetchFn: typeof fetch = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(String(url));
    const id = pathname.split("/").pop()!, method = init.method ?? "GET";
    if (searchParams.has("q")) {
      const name = searchParams.get("q")!.split("'")[1];
      const rows = [...files].filter(([, f]) => f.name === name)
        .map(([id, f]) => ({ id, name, version: String(f.version), modifiedTime: "time" }));
      // Şüpheli liste yanıtında da başka ada DELETE gitmemeli.
      if (name === trial) rows.push({ id: "real", name: main, version: "1", modifiedTime: "time" });
      const start = Number(searchParams.get("pageToken"));
      return Response.json({ files: rows.slice(start, start + 1),
        nextPageToken: start + 1 < rows.length ? String(start + 1) : undefined });
    }
    if (method !== "GET") writes.push(method + " " + id);
    if (method === "POST") {
      const parts = String(init.body).split("\r\n");
      files.set("copy", { name: JSON.parse(parts[3]).name, raw: parts[7], version: 1 });
      return Response.json({ id: "copy" });
    }
    const file = files.get(id);
    if (!file) return new Response(null, { status: 404 });
    if (method === "DELETE") {
      if (state.deleteFails) return new Response(null, { status: 500 });
      files.delete(id);
      return new Response(null, { status: 204 });
    }
    if (method === "PATCH") {
      events.push("patch");
      tags.push(new Headers(init.headers).get("if-match"));
      if (state.patchFails) return new Response(null, { status: 500 });
      if (state.conflicts-- > 0) {
        change();
        return new Response(null, { status: 412 });
      }
      file.raw = state.corrupt ? original : String(init.body);
      file.version++;
      return Response.json({ id });
    }
    events.push("read " + id);
    return new Response(file.raw, { headers: state.noTag ? {} : { etag: '"v' + file.version + '"' } });
  };
  return { client: notitaClient("token", "device", fetchFn), state, files, writes, events, tags, change, original };
}

it("sürüm değişimi ve 412 sonrası güncel arşivle hesap, yerel kayıt, ham yedek ve koşullu yazma", async () => {
  const d = drive(), copies: string[] = [];
  d.state.conflicts = 1;
  const result = await d.client.run(async a => {
    const r = compute(a);
    await Promise.resolve();
    d.events.push("save " + a.rev);
    if (a.rev === 3) d.change();
    return r;
  }, async raw => {
    await Promise.resolve();
    d.events.push("backup");
    copies.push(raw);
  });
  expect(d.events).toEqual(["read real", "save 3", "backup", "read real", "save 4", "backup", "patch",
    "read real", "save 5", "backup", "patch"]);
  expect(copies[0]).toBe(d.original);
  expect(JSON.parse(copies[2]).remote).toBe(3);
  expect(d.tags).toEqual(['"v2"', '"v3"']);
  expect(result.archive).toMatchObject({ rev: 6, remote: 3, writtenBy: "reptrack-device" });
  expect(new Date(String(result.archive.exportedAt)).toISOString()).toBe(result.archive.exportedAt);
  expect(JSON.parse(d.files.get("real")!.raw)).toEqual(result.archive);
  expect((await d.client.run(compute, async () => { throw Error(); })).changed).toBe(false);
  expect(d.writes).toEqual(["PATCH real", "PATCH real"]);
});

it("ilk hesap değişiklik bulmasa da yarışta yeni arşivi işler", async () => {
  const d = drive();
  d.files.get("real")!.raw = JSON.stringify(compute(empty).archive);
  const r = await d.client.run(a => {
    if (a.rev === 3) d.change();
    return compute(a);
  }, backup);
  expect(d.events).toEqual(["read real", "read real", "patch"]);
  expect(r.archive).toMatchObject({ rev: 5, remote: 2 });
});

it.each(["version", "412"])("%s yarışında en çok üç deneme", async reason => {
  const d = drive();
  d.state.conflicts = 5;
  await expect(d.client.run(a => {
    if (reason === "version") d.change();
    return compute(a);
  }, backup)).rejects.toMatchObject({ code: "conflict" });
  expect(d.events.filter(e => e === "read real")).toHaveLength(3);
  expect(d.writes).toHaveLength(reason === "412" ? 3 : 0);
});

it("yerel kayıt, ham yedek ya da güvenlik başarısızsa yazmaz", async () => {
  const d = drive();
  const reject = async (): Promise<never> => { throw Error("private"); };
  await expect(d.client.run(reject, backup)).rejects.toMatchObject({ code: "failed" });
  await expect(d.client.run(compute, reject)).rejects.toMatchObject({ code: "backup" });
  await expect(d.client.run(a => {
    (a.extra as { value: number }).value++;
    return compute(a);
  }, backup)).rejects.toMatchObject({ code: "unsafe" });
  expect(d.writes).toEqual([]);
});

it("olmayan, yinelenen, yanlış uygulama, şema ve bozuk arşiv ayırt edilir", async () => {
  const d = drive(), f = d.files.get("real")!;
  const check = (code: string) => expect(d.client.run(compute, backup)).rejects.toMatchObject({ code });
  for (const [code, patch] of [["app", { app: "other" }], ["schema", { schema: 4 }],
    ["invalid", { notes: [null] }]] as const) {
    f.raw = JSON.stringify({ ...empty, ...patch });
    await check(code);
  }
  d.files.set("second", f);
  await check("duplicate");
  d.files.clear();
  await check("missing");
  expect(d.writes).toEqual([]);
});

it.each([401, 403, 429, 500])("HTTP %i kimlik, kota ve genel hata", async status => {
  const read = (body: string) => notitaClient("token", "id", async () => new Response(body, { status })).read();
  if (status === 401 || status === 403) await expect(read("private")).rejects.toBeInstanceOf(AuthError);
  else await expect(read("private")).rejects.toMatchObject({ code: status === 429 ? "quota" : "failed" });
  if (status === 403) await expect(read("userRateLimitExceeded")).rejects.toMatchObject({ code: "quota" });
  await expect(read("private")).rejects.not.toThrow(/private|token/);
});

it("eski denemeleri sayfalı temizler, yalnız kopyayı yazar, doğrular ve siler", async () => {
  const d = drive(), raw: string[] = [];
  d.state.noTag = true;
  for (const id of ["old1", "old2", "similar"])
    d.files.set(id, { name: id === "similar" ? trial + ".bak" : trial, raw: "", version: 1 });
  await d.client.rehearse(compute, async s => { raw.push(s); });
  expect(d.writes).toEqual(["DELETE old1", "DELETE old2", "POST files", "PATCH copy", "DELETE copy"]);
  expect(d.events).toEqual(["read real", "read copy", "patch", "read copy"]);
  expect(d.tags).toEqual([null]);
  expect(raw).toEqual([d.original]);
  expect([...d.files.keys()]).toEqual(["real", "similar"]);
  expect(d.files.get("real")!.raw).toBe(d.original);
});

it.each(["backup", "failed", "trial", "cleanup"])("deneme hatası %s ve silmenin önceliği", async code => {
  const d = drive();
  d.state.deleteFails = code === "cleanup" || code === "backup";
  d.state.corrupt = code === "trial";
  d.state.patchFails = code === "failed";
  await expect(d.client.rehearse(compute, async () => {
    if (code === "backup") throw Error();
  })).rejects.toMatchObject({ code });
  expect(d.writes.at(-1)).toBe("DELETE copy");
  expect(d.files.has("copy")).toBe(d.state.deleteFails);
  if (d.state.deleteFails) {
    await expect(d.client.rehearse(compute, backup)).rejects.toMatchObject({ code: "cleanup" });
    expect(d.writes.filter(s => s.startsWith("POST"))).toHaveLength(1);
    d.state.deleteFails = false;
    await d.client.rehearse(compute, backup);
  }
  expect(d.files.has("copy")).toBe(false);
  expect(d.writes.some(w => w.endsWith(" real"))).toBe(false);
});

// Node'un tür silme kipi parametre özelliği gibi yalnız tür olmayan sözdizimini kabul etmez.
const strip = (nodeModule as { stripTypeScriptTypes?: (code: string) => string }).stripTypeScriptTypes;
it.skipIf(!strip).each(["core", "sync"])("%s notita.ts tür silmeyle okunur", pkg => {
  expect(() => strip!(readFileSync(`packages/${pkg}/src/notita.ts`, "utf8"))).not.toThrow();
});
