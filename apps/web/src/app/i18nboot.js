// app.js'te ilk import: ui.js'in initHelp'i çalışmadan önce dil adaptörleri bağlanır ve statik metinler çevrilir
import { initWebI18n } from "./i18n-dom.ts";
initWebI18n();
