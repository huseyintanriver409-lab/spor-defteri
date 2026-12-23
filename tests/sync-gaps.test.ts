// Senkronun küçük açıkları: kaydırma birleştirme, Notita tarihi/tiki/hatırlatması
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { clearNotita, notitaDates, syncNotita, type NotitaInput } from "@spor-defteri/core/notita";
import { DEFAULTS, mergeStates, type State } from "@spor-defteri/core/schema";
import { syncOnce } from "@spor-defteri/core/sync";

const now = +new Date(2026, 11, 23, 12), day = "2026-12-23", id = "reptrack-" + day;
const iso = (at: number) => new Date(at).toISOString();

describe("gün kaydırmaları cihazlar arasında", () => {
  const make = (settingsU: number, moves: object | undefined, over: object = {}): State => {
    const s = DEFAULTS();
    s.settingsU = settingsU;
    s.plan = { ...s.plan, days: { WE: { prog: "a" }, FR: { prog: "b" } }, ...(moves && { moves }), ...over };
    return s;
  };
  const both = (a: State, b: State) => {
    const x = mergeStates(a, b).state.plan, y = mergeStates(b, a).state.plan;
    expect(JSON.stringify(x)).toBe(JSON.stringify(y));
    return x;
  };

  it("başka cihazdaki daha yeni ayar değişikliği kaydırmayı ezmez; aynı günde yeni damga kazanır", () => {
    const a = make(now, { [day]: { to: "2026-12-24", at: now }, "2026-12-25": { to: "2026-12-26", at: now - 9 } });
    const b = make(now + 5, { "2026-12-25": { to: "2026-12-27", at: now - 5 } }, { dur: 45 });
    expect(both(a, b)).toMatchObject({ dur: 45, moves: {
      [day]: { to: "2026-12-24", at: now }, "2026-12-25": { to: "2026-12-27", at: now - 5 } } });
    expect(both(a, make(now + 5, undefined)).moves).toEqual(a.plan.moves);
  });

  it("şablon değiştiyse ya da ilk eşitlemeyse eski kaydırma taşınmaz; eskiler budanır", () => {
    const a = make(now, { [day]: { to: "2026-12-24", at: now } });
    expect(both(a, make(now + 5, undefined, { days: { MO: { prog: "a" } } })).moves).toBeUndefined();
    expect(mergeStates({ ...a, settingsU: 0 }, make(now, undefined)).state.plan.moves).toBeUndefined();
    const old = make(now, { "2026-09-02": { to: "2026-09-03", at: 1 } });
    // yok, boş ve eski kayıt aynı yalın hale iner
    for (const other of [undefined, {}]) expect("moves" in both(old, make(now + 5, other))).toBe(false);
  });

  it("rastgele iki cihaz birkaç eşitlemede aynı hale gelir ve yükleme durur", async () => {
    let seed = 77;
    const rand = (n: number) => (seed = seed * 16807 % 2147483647) % n;
    const date = (d: number) => new Date(Date.UTC(2026, 8, 1 + d)).toISOString().slice(0, 10);
    const moves = () => rand(4) ? Object.fromEntries(Array.from({ length: rand(4) }, () =>
      [date(rand(110)), { to: date(rand(110)), at: now - rand(9) }])) : undefined;
    for (let k = 0; k < 1500; k++) {
      const at = now + rand(3);
      const devices = [make(at, moves()), make(at + 1 + rand(3) * 40 * 864e5, moves(), rand(3) ? {} : { dur: 30 })];
      let raw: string | null = null, writes = 0;
      const store = { read: async () => raw, write: async (c: string) => { raw = c; writes++; } };
      for (let n = 0; n < 8; n++) {
        if (n === 5) writes = 0;
        devices[n % 2] = (await syncOnce(devices[n % 2], store, now)).state;
      }
      expect(writes).toBe(0);
      expect(JSON.stringify(devices[0].plan)).toBe(JSON.stringify(devices[1].plan));
    }
  });

  it("birleşmiş hal yeniden birleşince değişmez", () => {
    const a = make(now, { "2026-12-25": { to: "2026-12-26", at: now }, [day]: { to: "2026-12-24", at: now } });
    const one = mergeStates(a, make(now + 5, { "2026-12-30": { to: "2026-12-31", at: 3 } })).state;
    expect(JSON.stringify(mergeStates(one, a).state.plan)).toBe(JSON.stringify(one.plan));
  });
});

describe("Notita açıkları", () => {
  const input = (): NotitaInput => ({ now, sessions: [], plan: { days: { WE: { prog: "a" } }, dur: 45, remind: 0, until: day },
    programs: [{ id: "a", name: "A", items: [] }],
    archive: { app: "notita", schema: 5, rev: 1, writtenBy: "x", notes: [], deleted: [], groups: [], routines: [], checks: [], kinds: [] } });
  const base = () => { const i = input(); i.archive = syncNotita(i).archive; return i; };
  const edit = (i: NotitaInput, patch: object) =>
    i.archive = { ...i.archive, notes: [{ ...i.archive.notes[0], updatedAt: iso(now + 5000), ...patch }] };

  it("yalnız metni düzenlenen not uygulamadaki kaydırmayı geri almaz; tarihi değişen alır", () => {
    const i = base();
    i.seen = notitaDates(i.archive);
    i.device = "phone";
    i.plan.moves = { [day]: { to: "2026-12-26", at: now, by: "phone" } };
    i.now = now + 9000;
    edit(i, { text: i.archive.notes[0].text + "\nsu al" });
    const r = syncNotita(i);
    expect(r.moves[day].to).toBe("2026-12-26");
    expect(r.archive.notes[0]).toMatchObject({ date: "2026-12-26", text: expect.stringContaining("su al") });
    edit(i, { date: "2026-12-28" });
    expect(syncNotita(i).moves[day].to).toBe("2026-12-28");
    // geçmişte görülen tarihe Notita'da bilerek dönmek de taşımadır
    i.seen = { [day]: "2026-12-26" };
    edit(i, { date: day });
    expect(syncNotita(i).moves[day].to).toBe(day);
    // başka cihazın Notita'ya yazdığı taşıma orada geri alındıysa, bu cihaz eski tarihi görmüş olsa da uyar
    i.seen = { [day]: day };
    i.plan.moves[day].by = "tablet";
    expect(syncNotita(i).moves[day].to).toBe(day);
  });

  it("plandan çıkmış notu başka programın seansı tiklemez, silinmiş programınki tikler", () => {
    const i = base();
    i.plan.days = {};
    i.programs = [...i.programs, { id: "b", name: "B", items: [] }];
    i.sessions = [{ date: day, prog: "b", end: 1 }];
    expect(syncNotita(i).archive.notes).toEqual([]);
    i.sessions[0].prog = "silinmiş";
    expect(syncNotita(i).archive.notes[0].task).toEqual([day]);
  });

  it("yapılmış antrenmanın notu plan ya da program kalksa da, bağlantı kapansa da tiklenir", () => {
    for (const change of [(i: NotitaInput) => { i.plan.days = {}; }, (i: NotitaInput) => { i.programs = []; }]) {
      const i = base();
      change(i);
      expect(syncNotita(i).archive.notes).toEqual([]);
      i.sessions = [{ date: day, prog: "a", end: 1 }];
      const r = syncNotita(i);
      expect(r.archive.notes[0].task).toEqual([day]);
      expect(syncNotita({ ...i, archive: r.archive }).changed).toBe(false);
    }
    const i = base();
    expect(clearNotita(i.archive, now, i).archive.notes).toEqual([]);
    i.entries = [{ date: day, sets: [{}] }];
    const off = clearNotita(i.archive, now, i);
    expect(off.archive.notes[0].task).toEqual([day]);
    expect(clearNotita(off.archive, now, i).changed).toBe(false);
  });

  it("plandaki antrenmanın seansı, plandan çıkmış ikinci notu tiklemez", () => {
    const i = base();
    const n = i.archive.notes[0];
    i.archive = { ...i.archive, notes: [n, { ...n, id: "reptrack-2026-12-22" }] };
    i.sessions = [{ date: day, prog: "a", end: 1 }];
    const r = syncNotita(i);
    expect(r.archive.notes.map(x => [x.id, x.task])).toEqual([[id, [day]]]);
  });

  const root = resolve("../../Notita/js");
  it.skipIf(!existsSync(root))("hatırlatma gerçek Notita ile aynı kayar ve susar", async () => {
    const { splitOccurrence, tickFields } = await import(/* @vite-ignore */ pathToFileURL(resolve(root, "recurrence.js")).href);
    const cases = [{ remindBefore: 30, event: { start: "19:00", end: "20:00" }, remindAt: day + "T18:30" },
      { remindBefore: -540, remindAt: null, remindDone: true }, { remindBefore: 1440, remindAt: null, remindDone: true },
      { remindBefore: null, remindAt: day + "T18:00" }, { remindBefore: null, remindAt: day }, {}];
    for (const patch of cases) for (const to of ["2026-12-26", "2026-12-24"]) {
      const i = base();
      edit(i, patch);
      const n = i.archive.notes[0];
      i.now = now + 9000;
      i.plan.moves = { [day]: { to, at: now + 6000 } };
      const got = syncNotita(i).archive.notes[0], want = splitOccurrence(n, day, "this", { date: to }, new Date(i.now)).update;
      expect([got.date, got.remindAt, got.remindDone]).toEqual([to, want.remindAt, want.remindDone]);
      delete i.plan.moves;
      i.sessions = [{ date: day, prog: "a", end: 1 }];
      const done = syncNotita(i).archive.notes[0], tick = { ...n, ...tickFields(n, day, true, new Date(i.now)) };
      expect([done.task, done.remindAt, done.remindDone]).toEqual([tick.task, tick.remindAt, tick.remindDone]);
    }
  });
});
