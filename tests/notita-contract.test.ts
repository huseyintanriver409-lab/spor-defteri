import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { clearNotita, syncNotita, type NotitaArchive, type NotitaInput } from "@spor-defteri/core/notita";
import { setLangPref } from "@spor-defteri/core/i18n";

const root = resolve("../../Notita/js");
const load = (name: string) => import(/* @vite-ignore */ pathToFileURL(resolve(root, name + ".js")).href);

describe.skipIf(!existsSync(root))("Notita sözleşmesi", () => {
  it("gerçek Drive denetimi, iki yönlü birleşme, taşıma ve tik", async () => {
    const { driveStore } = await load("drive");
    const { mergeArchives, createNote } = await load("model");
    const { splitOccurrence, tickFields } = await load("recurrence");
    const now = +new Date(2026, 11, 23, 12), day = "2026-12-23", to = "2026-12-24";
    const base: NotitaArchive = { app: "notita", schema: 5, rev: 1, writtenBy: "test",
      notes: [], deleted: [], groups: [], routines: [], checks: [], kinds: [] };
    const input = { now, sessions: [], programs: [{ id: "a", name: "A", items: [] }],
      plan: { days: { WE: { prog: "a" } }, until: day, dur: 45, remind: 0 } };
    const sync = (archive: NotitaArchive) => syncNotita({ ...input, archive });
    let body = "";
    const store = driveStore("test", async (_url: string, init: RequestInit) => {
      if (init.method !== "PATCH") return new Response(body);
      body = String(init.body);
      return Response.json({ id: "test" });
    });
    async function verify(a: NotitaArchive, b: NotitaArchive) {
      const meta = { id: "test" };
      await store.write(meta, b);
      expect(await store.read(meta)).toEqual(b);
      for (const [local, remote] of [[a, b], [b, a]]) {
        const merged = mergeArchives(local, remote, new Date(now + 100));
        expect(merged.notes).toEqual(b.notes);
        expect(merged.deleted).toEqual(b.deleted);
      }
    }
    const created = sync(base).archive, n = created.notes[0];
    expect(Object.keys(n).sort()).toEqual(Object.keys(createNote("test", "not", n.id)).sort());
    await verify(base, created);
    const moved = syncNotita({ ...input, archive: created,
      plan: { ...input.plan, moves: { [day]: { to, at: now } } } }).archive;
    expect(moved.notes[0].date).toBe(to);
    await verify(created, moved);
    const checked = syncNotita({ ...input, archive: created, sessions: [{ date: day, end: now }] }).archive;
    expect(checked.notes[0].task).toEqual([day]);
    await verify(created, checked);
    const cleared = clearNotita(moved, now).archive;
    expect(cleared.deleted[0].by).toBe("reptrack");
    await verify(moved, cleared);
    await verify(cleared, sync(cleared).archive);
    const removed = { ...cleared, deleted: cleared.deleted.map(({ by, ...m }) => m) };
    await verify(created, removed);
    expect(sync(removed).changed).toBe(false);

    const update = splitOccurrence(n, day, "this", { date: to }, new Date(now + 2)).update;
    const imported = sync({ ...created, notes: [update] });
    expect(imported.moves[day]).toEqual({ to, at: now });
    expect(imported.changed).toBe(false);
    const tick = { ...update, ...tickFields(update, to, true, new Date(now + 3)) };
    expect(tick.task).toEqual([to]);
    expect(sync({ ...created, notes: [tick] })).toMatchObject({ changed: false, moves: {} });
  });

  it("rastgele: çok günlü not, iki dil, ileri damga; ikinci tur sabit ve gerçek denetimden geçer", async () => {
    const { driveStore } = await load("drive");
    let body = "";
    const store = driveStore("test", async (_url: string, init: RequestInit) => {
      if (init.method !== "PATCH") return new Response(body);
      body = String(init.body);
      return Response.json({ id: "test" });
    });
    async function accepted(a: NotitaArchive) {
      await store.write({ id: "test" }, a);
      expect(await store.read({ id: "test" })).toEqual(a);
    }
    let seed = 911;
    const rand = (n: number) => (seed = seed * 16807 % 2147483647) % n;
    const now = +new Date(2026, 11, 23, 12);
    const date = (d: number) => new Date(Date.UTC(2026, 11, d)).toISOString().slice(0, 10);
    const iso = (at: number) => new Date(at).toISOString();
    const programs = [{ id: "a", name: "A", lib: "baslangic-tam", items: [] }, { id: "b", name: "B", items: [] }];
    const template = syncNotita({ now, programs, sessions: [], plan: { days: { WE: { prog: "a" } }, dur: 45, remind: 0 },
      archive: { app: "notita", schema: 5, rev: 1, writtenBy: "test", notes: [], deleted: [],
        groups: [], routines: [], checks: [], kinds: [] } }).archive;
    try {
      for (let k = 0; k < 300; k++) {
        const input: NotitaInput = { now, programs, sessions: [], entries: [{ date: date(15 + rand(9)), sets: [{}] }],
          plan: { days: {}, dur: 45, remind: 0, moves: {} }, archive: { ...template, notes: [] } };
        for (const code of ["MO", "TU", "WE", "TH", "FR", "SA", "SU"])
          if (rand(3)) input.plan.days[code] = { prog: rand(2) ? "a" : "b" };
        for (let d = 13; d <= 30; d++) {
          const origin = date(d), start = 16 + rand(14);
          if (rand(3)) input.archive.notes.push({ ...template.notes[0], id: "reptrack-" + origin, date: date(start),
            endDate: rand(3) ? null : date(start + 1 + rand(5)), task: rand(6) ? [] : [date(start)],
            title: rand(2) ? "x" : template.notes[0].title, createdAt: iso(now - 10000),
            updatedAt: iso(now + rand(3) * 3600000 - rand(5000)) });
          if (rand(3) === 0) input.plan.moves![origin] = { to: date(16 + rand(14)), at: now - rand(5000) };
          if (rand(4) === 0) input.sessions.push({ date: date(15 + rand(9)), end: 1, prog: rand(2) ? "a" : "b" });
        }
        await accepted(input.archive);
        setLangPref(k % 2 ? "en" : "tr");
        const first = syncNotita(input);
        await accepted(first.archive);
        setLangPref(k % 2 ? "tr" : "en");
        const second = syncNotita({ ...input, now: now + rand(2), archive: first.archive,
          plan: { ...input.plan, moves: first.moves } });
        expect(second.changed).toBe(false);
        expect(second.moves).toEqual(first.moves);
      }
    } finally {
      setLangPref("tr");
    }
  });
});
