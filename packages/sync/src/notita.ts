import { assertNotitaSafe, NotitaSafetyError, type NotitaArchive, type NotitaResult } from "@spor-defteri/core/notita";
import { t } from "@spor-defteri/core/i18n";
import { AuthError } from "./drive.ts";

const api = "https://www.googleapis.com/drive/v3/files";
const upload = "https://www.googleapis.com/upload/drive/v3/files";
const main = "notita.json", trial = "reptrack-notita-deneme.json";
const quota = /rateLimitExceeded|userRateLimitExceeded|quotaExceeded|dailyLimitExceeded|usageLimits|RESOURCE_EXHAUSTED/i;
type Code = "missing" | "duplicate" | "app" | "schema" | "invalid" | "unsafe" | "conflict"
  | "backup" | "trial" | "cleanup" | "failed" | "quota";

const messages = {
  missing: "cloud.err_notita_missing", duplicate: "cloud.err_notita_duplicate",
  app: "cloud.err_notita_app", schema: "cloud.err_notita_schema", invalid: "cloud.err_notita_invalid",
  unsafe: "cloud.err_notita_unsafe", conflict: "cloud.err_notita_conflict", backup: "cloud.err_notita_backup",
  trial: "cloud.err_notita_trial", cleanup: "cloud.err_notita_cleanup", failed: "cloud.err_notita_failed",
  quota: "cloud.err_drive_busy",
} as const;

export class NotitaError extends Error {
  readonly code: Code;
  constructor(code: Code) {
    super(t(messages[code]));
    this.code = code;
  }
}
const fail = (code: Code): never => { throw new NotitaError(code); };
type Compute = (archive: NotitaArchive) => NotitaResult | Promise<NotitaResult>;
type Backup = (raw: string) => Promise<void>;
type FileMeta = { id: string; version: string; modifiedTime: string };

function parse(raw: string) {
  try { return JSON.parse(raw); } catch { return fail("invalid"); }
}
function timestamp(value: unknown) {
  return typeof value === "string"
    && /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
    && Number.isFinite(Date.parse(value))
    && new Date(value.slice(0, 10) + "T00:00:00Z").toISOString().slice(0, 10) === value.slice(0, 10);
}
function decode(raw: string): NotitaArchive {
  const a = parse(raw);
  if (a?.app !== "notita") fail("app");
  if (a.schema !== 5) fail("schema");
  if (!Number.isSafeInteger(a.rev) || a.rev < 0 || !Number.isSafeInteger(a.rev + 1)
      || typeof a.writtenBy !== "string" || !a.writtenBy.trim()
      || !["notes", "groups", "routines", "checks", "deleted"].every(k => Array.isArray(a[k]))
      || (a.kinds !== undefined && !Array.isArray(a.kinds))) fail("invalid");
  for (const rows of [a.notes, a.groups, a.routines, a.kinds ?? [], a.checks, a.deleted]) {
    const seen = new Set();
    for (const r of rows) {
      const key = rows === a.checks ? JSON.stringify([r?.routineId, r?.date])
        : rows === a.deleted ? JSON.stringify([r?.store, r?.id]) : r?.id;
      if (!r || typeof key !== "string" || !key.trim() || seen.has(key)) fail("invalid");
      if (rows !== a.checks && rows !== a.deleted && (key.trim() !== key || !timestamp(r.createdAt)))
        fail("invalid");
      if ((r.updatedAt != null && !timestamp(r.updatedAt)) || (r.checkedAt != null && !timestamp(r.checkedAt)))
        fail("invalid");
      seen.add(key);
    }
  }
  for (const n of a.notes) {
    if (typeof n.title !== "string" || typeof n.text !== "string" || typeof n.kind !== "string"
        || !timestamp(n.updatedAt) || Date.parse(n.updatedAt) < Date.parse(n.createdAt)
        || (n.task != null && !Array.isArray(n.task))) fail("invalid");
  }
  for (const m of a.deleted) if (typeof m.id !== "string" || !m.id.trim()
      || !["notes", "groups", "routines", "checks", "kinds"].includes(m.store)
      || !timestamp(m.deletedAt)) fail("invalid");
  return a;
}
const validId = (id: unknown) => typeof id === "string" && /^[a-zA-Z0-9_-]+$/.test(id);
const versionMatches = (a: FileMeta, b: FileMeta) =>
  a.id === b.id && a.version === b.version && a.modifiedTime === b.modifiedTime;

export function notitaClient(token: string, deviceId: string, fetchFn: typeof fetch = fetch) {
  async function request(url: string, init: RequestInit = {}) {
    let res: Response;
    try {
      res = await fetchFn(url, { ...init, headers: {
        Authorization: "Bearer " + token, "Cache-Control": "no-cache", ...init.headers,
      } });
    } catch { return fail("failed"); }
    if (res.status === 429 || (res.status === 403 && quota.test(await res.text().catch(() => "")))) fail("quota");
    if (res.status === 401 || res.status === 403)
      throw new AuthError(t("cloud.err_drive_no_access", { status: res.status }));
    if (res.status === 412) fail("conflict");
    if (res.status === 404) fail("missing");
    if (!res.ok) fail("failed");
    return res;
  }
  async function list(name: typeof main | typeof trial) {
    const q = encodeURIComponent(`name='${name}' and trashed=false`);
    const url = `${api}?spaces=appDataFolder&q=${q}&fields=nextPageToken,files(id,name,version,modifiedTime)`;
    const files: FileMeta[] = [];
    let page = "";
    const seen = new Set<string>();
    do {
      const res = await request(url + (page ? "&pageToken=" + encodeURIComponent(page) : ""));
      const data = await res.json().catch(() => fail("invalid"));
      if (!Array.isArray(data?.files)) fail("invalid");
      for (const f of data.files) {
        if (f?.name !== undefined && f.name !== name) continue;
        if (name === trial && f?.name !== trial) fail("trial");
        if (!validId(f?.id) || !f.version || !f.modifiedTime) fail("invalid");
        files.push(f);
      }
      page = data.nextPageToken;
      if (page && (typeof page !== "string" || seen.has(page))) fail("invalid");
      seen.add(page);
    } while (page);
    return files;
  }
  async function find(name: typeof main | typeof trial): Promise<FileMeta> {
    const files = await list(name);
    if (files.length > 1) fail("duplicate");
    return files[0] ?? fail("missing");
  }
  async function media(id: string) {
    const res = await request(`${api}/${id}?alt=media`);
    const raw = await res.text().catch(() => fail("failed"));
    const etag = (res as Response & { headers?: { get(key: string): string | null } }).headers?.get("etag");
    return { raw, archive: decode(raw), etag };
  }
  async function read() {
    const meta = await find(main);
    return { meta, ...await media(meta.id) };
  }

  // Gerçek dosyada her denemede hesap ve yerel kayıt birlikte beklenir.
  async function exchange(compute: Compute, backup: Backup, copyId?: string) {
    const name = copyId ? trial : main;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const meta = await find(name);
        if (copyId && meta.id !== copyId) fail("trial");
        const { raw, archive, etag } = await media(meta.id);
        let result: NotitaResult;
        try { result = await compute(archive); }
        catch (e) { return fail(e instanceof NotitaSafetyError ? "unsafe" : "failed"); }
        // Çağıran giriş nesnesini yerinde değiştirmiş olsa da ham kopya bağımsız.
        const base = decode(raw);
        try { assertNotitaSafe(base, result.archive); } catch { return fail("unsafe"); }
        if (!copyId && !result.changed) {
          if (versionMatches(meta, await find(name))) return result;
          continue;
        }
        const payload = { ...result.archive, rev: base.rev + 1, writtenBy: "reptrack-" + deviceId,
          exportedAt: new Date().toISOString() };
        const body = JSON.stringify(payload);
        try { await backup(raw); } catch { return fail("backup"); }
        if (!versionMatches(meta, await find(name))) continue;
        const headers: Record<string, string> = { "Content-Type": "application/json; charset=UTF-8" };
        if (etag) headers["If-Match"] = etag;
        await request(`${upload}/${meta.id}?uploadType=media`, { method: "PATCH", headers, body });
        if (copyId && JSON.stringify((await media(copyId)).archive) !== body) fail("trial");
        return { ...result, archive: payload };
      } catch (e) {
        if (!(e instanceof NotitaError && e.code === "conflict")) throw e;
      }
    }
    return fail("conflict");
  }

  async function removeTrial(id: string) {
    try { await request(api + "/" + id, { method: "DELETE" }); }
    catch (e) {
      if (e instanceof NotitaError && e.code === "missing") return;
      if (e instanceof AuthError || (e instanceof NotitaError && e.code === "quota")) throw e;
      fail("cleanup");
    }
  }

  async function rehearse(compute: Compute, onBackup: Backup) {
    const source = await read();
    // Önce bütün sayfaları oku. Silme sırasında sayfa sırası değişebilir.
    for (const file of await list(trial)) {
      if (file.id === source.meta.id) fail("trial");
      await removeTrial(file.id);
    }
    const boundary = "reptrack_" + Math.random().toString(36).slice(2);
    const meta = { name: trial, parents: ["appDataFolder"], mimeType: "application/json" };
    const body = [JSON.stringify(meta), source.raw].map(part =>
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${part}\r\n`).join("")
      + `--${boundary}--\r\n`;
    const res = await request(upload + "?uploadType=multipart&fields=id", {
      method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + boundary }, body,
    });
    const id = (await res.json().catch(() => fail("trial")))?.id;
    if (!validId(id) || id === source.meta.id) fail("trial");
    let result: NotitaResult;
    try { result = await exchange(compute, async () => onBackup(source.raw), id); }
    catch (error) {
      // Asıl hatayı koru. Kalan kopyayı sonraki deneme de temizleyecek.
      await removeTrial(id).catch(() => {});
      throw error;
    }
    await removeTrial(id);
    return result;
  }
  return { read, run: (compute: Compute, onBackup: Backup) => exchange(compute, onBackup), rehearse };
}
