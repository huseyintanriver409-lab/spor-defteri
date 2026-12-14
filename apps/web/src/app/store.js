import { openLayer, closeLayer } from "./layers.js";
import { DEFAULTS, stampChanges as stampState, takeSnapshot as snapshotOf, withDefaults } from "@spor-defteri/core/schema";
import { calSoon } from "./cloud.js";
import { fmtNum, t } from "@spor-defteri/core/i18n";

export { LIB, CARDIO, YOGA } from "@spor-defteri/core/library";
export const KEY = "sporDefteri.v1";
export const $ = s => document.querySelector(s);
export const ic = (n, cls = "") => `<svg class="ic${cls ? " " + cls : ""}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
export const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const fmt = n => fmtNum(Math.round(n*10)/10);
export const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,6);

/* ---------- Data layer ----------
   Veri modeli, damgalama ve birleştirme core/schema.ts içinde (bkz. YOL-HARITASI.md "Veri modeli").
   Damgalama save() içinde merkezi olarak yapılır: her kayıt bir önceki kaydedilen haliyle karşılaştırılır. */
export let state = DEFAULTS();
export let snapshot = null;
export function takeSnapshot(){ snapshot = snapshotOf(state); }
export function stampChanges(){ snapshot = stampState(state, snapshot); }
export function load(){
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = withDefaults(JSON.parse(raw));
  } catch(e){ toast(t("app.read_failed")); }
  if (!state.deviceId) state.deviceId = "d-" + uid();
  takeSnapshot();
}
export function save(){
  stampChanges();
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch(e){ toast(t("app.save_failed")); }
  // plan ya da programlar değiştiyse takvimdeki planı birkaç saniye sonra güncelle (art arda değişiklikler tek seferde)
  if (state.gcal.plan || state.gcal.planSig || state.gcal.taskSig) calSoon();
}
// Tarayıcının confirm() penceresi bazı uygulama içi görüntüleyicilerde engellenir; bu yüzden kendi onay penceremiz
// choices: [{ label, value, primary? }]; dışarı tıklamak null döndürür
export function choose(msg, choices){
  closeLayer("modal");
  return new Promise(res => {
    $("#modalMsg").textContent = msg;
    $("#modalBtns").innerHTML = `<span class="grow"></span>` + choices.map((c,i) => `<button class="btn${c.primary ? " primary" : ""}" data-i="${i}">${esc(c.label)}</button>`).join("");
    $("#modal").classList.remove("hidden");
    let result = null;
    openLayer("modal", () => { $("#modal").classList.add("hidden"); res(result); });
    const done = v => { result = v; closeLayer("modal"); };
    $("#modalBtns").querySelectorAll("button").forEach(b => b.onclick = () => done(choices[+b.dataset.i].value));
    $("#modal").onclick = e => { if (e.target.id === "modal") done(null); };
  });
}
export const ask = (msg, yes = t("app.delete")) => choose(msg, [{ label: t("app.cancel"), value: false }, { label: yes, value: true, primary: true }]).then(v => !!v);
export function toast(msg, icon = "info"){ const t=$("#toast"); t.innerHTML = ic(icon) + "<span>" + esc(msg) + "</span>"; t.classList.add("show"); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove("show"),2200); }

// başka modüllerden atanabilmesi için
export function setState(v){ return state = v; }

