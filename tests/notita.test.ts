import { describe, expect, it } from "vitest";
import { assertNotitaSafe, clearNotita, syncNotita, type NotitaArchive, type NotitaInput } from "@spor-defteri/core/notita";
import { onLangChange, setLangPref, t } from "@spor-defteri/core/i18n";

const day = "2026-12-23", id = "reptrack-" + day, now = +new Date(2026, 11, 23, 0, 15);
const iso = (at = now) => new Date(at).toISOString();
const date = (d: number) => "2026-12-" + String(d).padStart(2, "0");
function input(): NotitaInput {
  return { now, sessions: [], plan: { days: { WE: { prog: "a" } }, dur: 45, remind: 0, until: day },
    programs: [{ id: "a", name: "A", items: [{ ex: "Squat", sets: 3, reps: "8" }] },
      { id: "b", name: "B", items: [] }],
    archive: { app: "notita", schema: 5, rev: 2, writtenBy: "other", notes: [], deleted: [],
      kinds: [], groups: [], checks: [], routines: [], future: { x: 2 } } };
}
const note = (d = day) => ({ ...syncNotita(input()).archive.notes[0], id: "reptrack-" + d, date: d });
function run(i: NotitaInput) {
  const before = JSON.stringify(i);
  const r = syncNotita(i);
  expect(JSON.stringify(i)).toBe(before);
  const again = syncNotita({ ...i, archive: r.archive, plan: { ...i.plan, moves: r.moves } });
  expect(again.changed).toBe(false);
  expect(again.archive).toBe(r.archive);
  expect(again.moves).toEqual(r.moves);
  return r;
}

describe("Notita", () => {
  it("4 · yerel bugün ve +28 dahil, geçmiş ve +29 hariç, son grup", () => {
    const i = input();
    delete i.plan.until;
    i.plan.days.TH = { prog: "a" };
    i.archive.groups = [{ id: "g" }];
    i.archive.notes = [{ ...note(date(16)), groupId: "g", task: [date(16)] },
      { ...note(date(17)), updatedAt: iso(now - 1) }];
    const r = run(i);
    expect(r.stats.created).toBe(9);
    expect(r.archive.notes.slice(2).map(n => n.date)).toEqual([day, date(24), date(30), date(31),
      "2027-01-06", "2027-01-07", "2027-01-13", "2027-01-14", "2027-01-20"]);
    expect(r.archive.notes[2]).toMatchObject({ id, kind: "not", date: day, groupId: "g",
      title: t("programs.workout_title", { name: "A" }), text: "• Squat — 3 × 8\n— RepTrack",
      task: [], event: null, remindAt: null, remindBefore: null, createdAt: iso(), updatedAt: iso() });
    i.archive.groups = [];
    expect(run(i).archive.notes[2].groupId).toBeNull();
  });

  it("1 · daha yeni Notita tarihi, gelecekteki damga, eşitlikte plan ve geri alma", () => {
    const i = input();
    i.archive.notes = [{ ...note(), date: date(24), updatedAt: iso(now + 500) }];
    expect(run(i).moves[day]).toEqual({ to: date(24), at: now });
    i.plan.moves = { [day]: { to: day, at: now + 500 } };
    expect(run(i).archive.notes[0]).toMatchObject({ date: day, updatedAt: iso(now + 501) });
    i.archive.notes[0].date = "2026-02-30";
    delete i.plan.moves;
    expect(run(i).archive.notes[0].date).toBe(day);
  });

  it("2 · bitmiş olanı atlar, boş güne en yakın aynı programı taşır ve tikler", () => {
    const i = input();
    i.plan.days.MO = { prog: "a" };
    i.archive.notes = [note(date(16)), note(date(21))];
    i.sessions = [{ date: date(22), prog: "a", end: 1 }, { date: day, prog: "a", end: 2 }];
    const r = run(i);
    expect(r.moves).toEqual({ [date(21)]: { to: date(22), at: now } });
    expect(r.archive.notes[1]).toMatchObject({ date: date(22), task: [date(22)] });
    expect(r.archive.notes[2].task).toEqual([day]);
    i.sessions = [{ date: date(22), prog: "b", end: 1 }];
    expect(run(i).moves).toEqual({});
    i.sessions = [{ date: date(22), prog: "a", end: 0 }];
    expect(run(i).moves).toEqual({});
  });

  it("2 · bugün dahil son yedi gün, geçmişe yeni not yok", () => {
    const i = input();
    i.plan.days.TH = { prog: "b" };
    i.sessions = [{ date: date(16), end: 1, prog: "b" }];
    expect(run(i).moves).toEqual({});
    i.sessions[0].date = date(18);
    const result = run(i);
    expect(result.moves).toEqual({ [date(17)]: { to: date(18), at: now } });
    expect(result.archive.notes.map(n => n.date)).toEqual([day]);
    // Henüz günü gelmemiş (bugünkü) oluşum geçmişteki fazladan seansa taşınmaz.
    i.sessions[0].prog = "a";
    expect(run(i).moves).toEqual({});
    expect(run(i).archive.notes.map(n => n.date)).toEqual([day]);
  });

  it("2 · yalnız seans gününden önceki kaçırılmış oluşum taşınır", () => {
    const i = input();
    delete i.plan.until;
    i.sessions = [{ date: date(16), prog: "a", end: 1 }, { date: date(19), prog: "a", end: 2 }];
    i.archive.notes = [{ ...note(date(16)), task: [date(16)] }, note()];
    const r = run(i);
    expect(r.moves).toEqual({});
    expect(r.archive.notes[1]).toMatchObject({ date: day, task: [] });
  });

  it("1 · yapılmış ama tiksiz oluşumun Notita kaydırması alınmaz", () => {
    const i = input();
    i.plan.days.MO = { prog: "a" };
    i.archive.notes = [note(date(21)), { ...note(), date: date(24), updatedAt: iso(now + 5) }];
    i.sessions = [{ date: day, prog: "a", end: 1 }];
    const r = run(i);
    expect(r.moves).toEqual({});
    expect(r.archive.notes[1]).toMatchObject({ date: day, task: [day] });
    expect(r.archive.notes[0]).toMatchObject({ date: date(21), task: [] });
    // Asıl gün başka yere kaydırılmış olsa da o gün yapıldıysa; mevcut hedef gününde yapıldıysa da.
    for (const session of [day, date(22)]) {
      i.plan.moves = { [day]: { to: date(22), at: now - 5 } };
      i.sessions = [{ date: session, prog: "a", end: 1 }];
      const moved = run(i);
      // Asıl güne denk gelen seans, 22'de kaçırılan oluşumu "geç yapılan" kuralıyla 23'e getirir.
      expect(Object.keys(moved.moves)).toEqual([day]);
      expect(moved.moves[day].to).toBe(session);
      expect(moved.archive.notes[1]).toMatchObject({ date: session, task: [session] });
      expect(moved.archive.notes[0]).toMatchObject({ date: date(21), task: [] });
    }
  });

  it("1, 4, 6 · yeni hedef aynı turda yazma ve temizliği belirler", () => {
    const i = input();
    i.archive.notes = [{ ...note(), date: date(15) }, { ...note(date(9)), date: day }];
    const r = run(i);
    expect(r.moves[day].to).toBe(date(15));
    expect(r.archive.deleted.map(m => m.id)).toEqual([id]);
    expect(r.archive.notes.map(n => n.id)).toEqual(["reptrack-2026-12-09"]);
    expect(r.stats.created).toBe(0);
  });

  it("3 · eşleşme önceliği, kalan seanslar ve setler", () => {
    const i = input();
    i.plan.days.TU = { prog: "b" };
    i.archive.notes = [{ ...note(date(22)), date: day }];
    i.sessions = [{ date: day, prog: "b", end: 1 }];
    i.entries = [{ date: day, sets: [{}] }];
    const tasks = () => run(i).archive.notes.map(n => n.task);
    expect(tasks()).toEqual([[day], []]);
    i.sessions.unshift({ date: day, end: 2 });
    expect(tasks()).toEqual([[day], [day]]);
    i.sessions = [];
    expect(tasks()).toEqual([[], [day]]);
    i.entries[0].sets = [];
    expect(tasks()).toEqual([[], []]);
  });

  it("kimlik, tekrar, elle tik ve yabancı satırlar değişmez", () => {
    const i = input();
    for (const patch of [{ repeat: { every: 1 } }, { task: [date(24)] }]) {
      i.archive.notes = [{ ...note(), date: date(24), title: "benim", ...patch },
        ...["~1", "-x", " ", "T"].map(s => ({ ...note(), id: id + s }))];
      expect(run(i)).toMatchObject({ changed: false, moves: {} });
      expect(clearNotita(i.archive, now).archive).toBe(i.archive);
      expect(i.sessions).toEqual([]);
    }
  });

  it("işaret tam satırdır, ek metin ve diğer alanlar kalır", () => {
    const i = input();
    for (const text of ["elle — RepTrack", "eski\r\n— RepTrack\r\n not\n— RepTrack"]) {
      const n = { ...note(), text, title: "eski", extra: { keep: true }, location: "X", task: ["başka"] };
      i.archive.notes = [n];
      const r = run(i);
      expect(r.archive.notes[0]).toMatchObject({ text: text.replace("eski\r", "• Squat — 3 × 8"),
        location: "X", extra: n.extra, task: [], updatedAt: iso(now + 1) });
      expect(clearNotita(r.archive, now).changed).toBe(false);
      i.plan.days = {};
      expect(run(i).archive.notes).toEqual([n]);
      i.plan.days.WE = { prog: "a" };
    }
  });

  it("5 · yalnız kendi izimizi aşar, aynı kimlikli diğer depoyu korur", () => {
    const i = input(), mark = { store: "notes", id, deletedAt: iso(now + 1) };
    i.archive.deleted = [mark, { ...mark, store: "groups" }];
    expect(run(i).changed).toBe(false);
    i.archive.deleted[0].by = "reptrack";
    const r = run(i);
    expect(r.archive.deleted).toEqual([i.archive.deleted[1]]);
    expect(r.archive.notes[0].updatedAt).toBe(iso(now + 2));
  });

  it("6 · geçersiz, eski ve ufuk dışı hedefler, kapatıp yeniden açma", () => {
    const i = input();
    i.archive.notes = [note(date(15)), note(date(16)), { ...note(), date: "2027-03-10" },
      { ...note(date(14)), task: [date(14)] }, note(date(30)), note(date(9))];
    const r = run(i);
    expect(r.archive.notes.map(n => n.date)).toEqual([date(16), "2027-03-10", date(14)]);
    expect(r.archive.deleted).toHaveLength(3);
    i.programs = [];
    expect(run(i).archive.notes).toHaveLength(1);
    const original = note();
    const cleared = clearNotita({ ...i.archive, notes: [original], deleted: [] }, now);
    expect(cleared.archive.deleted).toEqual([{ store: "notes", id, deletedAt: iso(now + 1), by: "reptrack" }]);
    expect(clearNotita(cleared.archive, now).changed).toBe(false);
    expect(run({ ...input(), archive: cleared.archive }).archive.notes[0].updatedAt).toBe(iso(now + 2));
  });

  it("güvenlik denetimi yabancı değişikliği, eksik izi ve geçersiz tarih taşımayı reddeder", () => {
    const a = input().archive;
    a.notes = [{ ...note(), extra: 1, suffix: 2, unmarked: 3 }, { ...note(), id: "x" }];
    const edits: ((b: NotitaArchive) => void)[] = [
      b => b.notes.pop(), b => b.notes.shift(), b => b.notes[0].extra = 0, b => b.future = null,
      b => b.kinds!.push({}), b => b.checks.push({}), b => b.groups.push({ id: "g" }), b => b.routines.push({}),
      b => b.notes[1].title = "x", b => b.notes.push(note()), b => b.notes[0].text += "\nX",
      b => b.notes[0].suffix = 0, b => b.notes[0].unmarked = 0,
    ];
    for (const edit of edits) {
      const b = structuredClone(a);
      b.notes[0].updatedAt = iso(now + 1);
      edit(b);
      expect(() => assertNotitaSafe(a, b)).toThrow();
    }
    const c = input().archive;
    c.notes = [{ ...note(), endDate: date(24) }];
    const moveTo = (patch: Record<string, unknown>) => {
      const b = structuredClone(c);
      Object.assign(b.notes[0], { updatedAt: iso(now + 1) }, patch);
      return () => assertNotitaSafe(c, b);
    };
    expect(moveTo({ date: date(25), endDate: date(26) })).not.toThrow();
    for (const patch of [{ endDate: date(25) }, { endDate: null }, { date: date(25) },
      { date: date(25), endDate: date(27) }, { date: date(25), endDate: null }]) expect(moveTo(patch)).toThrow();
    delete c.notes[0].endDate;
    expect(moveTo({ endDate: date(25) })).toThrow();
  });

  it("çok günlü not tarihle birlikte kayar; yazılamayan not diğerlerini durdurmaz", () => {
    const i = input();
    i.archive.notes = [{ ...note(), endDate: date(25) }];
    i.plan.moves = { [day]: { to: date(30), at: now } };
    expect(run(i).archive.notes[0]).toMatchObject({ date: date(30), endDate: "2027-01-01" });
    delete i.plan.until;
    for (const endDate of [date(20), "bozuk"]) {
      const odd = { ...note(), endDate, title: "eski" };
      i.archive.notes = [odd];
      const r = run(i);
      expect(r.archive.notes[0]).toBe(odd);
      expect(r.stats.created).toBeGreaterThan(0);
      expect(clearNotita({ ...i.archive, notes: [odd] }, now).stats.deleted).toBe(1);
    }
  });

  it("iki dil aynı başlığı yeniden yazmaz, gerçek ad değişimini yazar", () => {
    const i = input();
    i.programs[0] = { id: "a", name: "A", lib: "baslangic-tam", items: [] };
    const heard: string[] = [];
    try {
      for (const name of ["A", "Başlangıç Tüm Vücut · A"]) {
        i.programs[0].name = name;
        setLangPref("en");
        i.archive = input().archive;
        i.archive = syncNotita(i).archive;
        const off = onLangChange(l => heard.push(l));
        const first = i.archive.notes[0].title;
        for (const l of ["tr", "en", "tr"] as const) {
          off();
          setLangPref(l);
          const stop = onLangChange(x => heard.push(x));
          const r = syncNotita(i);
          stop();
          expect(r.changed).toBe(false);
          expect(r.archive.notes[0].title).toBe(first);
        }
      }
      expect(heard).toEqual([]);
      i.programs[0] = { id: "a", name: "Yeni ad", items: [] };
      expect(syncNotita(i).archive.notes[0].title).toBe(t("programs.workout_title", { name: "Yeni ad" }));
    } finally {
      setLangPref("tr");
    }
  });

  it("400 farklı plan, çakışma, tik, seans ve saat sapmasında ikinci tur sabit", () => {
    let seed = 137;
    const rand = (n: number) => (seed = seed * 16807 % 2147483647) % n;
    for (let k = 0; k < 400; k++) {
      const i = input();
      if (rand(2)) delete i.plan.until;
      if (rand(2)) Object.assign(i.plan, { mode: "rot", rot: ["a", "b"], anchor: date(14) });
      i.entries = [{ date: date(15 + rand(9)), sets: rand(2) ? [{}] : [] }];
      i.plan.moves = {};
      for (const code of ["MO", "TU", "WE", "TH", "FR", "SA", "SU"])
        if (rand(3)) i.plan.days[code] = { prog: rand(2) ? "a" : "b" };
      for (let d = 13; d <= 27; d++) {
        const origin = date(d), target = date(16 + rand(10));
        if (rand(3)) i.archive.notes.push({ ...note(origin), date: target, task: rand(5) ? [] : [target],
          repeat: rand(8) ? null : { unit: "day" },
          updatedAt: iso(now + rand(5)), text: rand(4) ? "— RepTrack" : "benim" });
        else i.archive.deleted.push({ store: "notes", id: "reptrack-" + origin,
          deletedAt: iso(now + rand(5)), by: rand(2) ? "reptrack" : "user" });
        if (rand(2)) i.plan.moves[origin] = { to: date(15 + rand(10)), at: now + rand(5) };
        if (rand(2)) i.sessions.push({ date: date(15 + rand(9)), end: 1, prog: rand(2) ? "a" : "b" });
      }
      run(i);
    }
  });
});
