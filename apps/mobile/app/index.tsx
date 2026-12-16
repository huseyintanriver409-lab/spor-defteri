import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Constants from "expo-constants";
import { createMMKV } from "react-native-mmkv";
import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  isSuccessResponse,
} from "@react-native-google-signin/google-signin";

import { weeklyLoad } from "@spor-defteri/core/weekly-load";
import {
  loadTier,
  MUSCLE_COMMON,
  WEIGHTS,
  type Muscles,
} from "@spor-defteri/core/musclemap";
import {
  lang,
  setLangPref,
  t,
  type Lang,
} from "@spor-defteri/core/i18n";
import {
  calendarTimeZone,
  dayEventId,
  planSignature,
  sessionEventId,
} from "@spor-defteri/core/calendar";
import { withDefaults } from "@spor-defteri/core/schema";
import {
  FILE_NAME,
  inspectAppDataFile,
  type AppDataFileInspection,
} from "@spor-defteri/sync/drive";

const DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || "";

interface CheckResult {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

interface CoreSmokeReport {
  runAt: string;
  weeklyLoadRows: { muscle: string; common: string; sets: number; tier: string }[];
  mmkvPass: boolean;
  mmkvDetail: string;
  checks: CheckResult[];
}

interface ParsedDriveSummary {
  entriesCount: number;
  sessionsCount: number;
  programsCount: number;
  customExercisesCount: number;
  uniqueExercisesCount: number;
  schemaVersion: number;
}

interface DriveProbeState {
  status: "idle" | "loading" | "done" | "error";
  userEmail: string | null;
  inspection: AppDataFileInspection | null;
  parsed: ParsedDriveSummary | null;
  errorMessage: string | null;
}

function sampleMusclesOf(ex: string): Muscles {
  const fromData = (WEIGHTS as Record<string, Record<string, number>>)[ex];
  if (fromData) return { p: [], s: [], w: fromData };
  const fallback: Record<string, Muscles> = {
    "Bench Press": { p: ["Göğüs"], s: ["Ön Omuz", "Triceps"] },
    "Barbell Row": { p: ["Lat"], s: ["Trapez", "Biceps"] },
    Squat: { p: ["Quadriceps"], s: ["Kalça", "Bel"] },
  };
  return fallback[ex] ?? { p: [], s: [] };
}

let smokeStorage: ReturnType<typeof createMMKV> | null = null;
function getSmokeStorage() {
  if (!smokeStorage) smokeStorage = createMMKV({ id: "spor-defteri-f0-smoke" });
  return smokeStorage;
}

function safeCheck(id: string, label: string, fn: () => { pass: boolean; detail: string }): CheckResult {
  try {
    const { pass, detail } = fn();
    return { id, label, pass, detail };
  } catch (err) {
    return {
      id,
      label,
      pass: false,
      detail: `Hata: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function runCoreAndHermesSmoke(): CoreSmokeReport {
  // 1) @spor-defteri/core haftalık yük hesabı
  let weeklyLoadRows: { muscle: string; common: string; sets: number; tier: string }[] = [];
  let weeklyLoadErr: string | null = null;
  try {
    const sampleDays = [
      [
        { ex: "Bench Press", sets: 4 },
        { ex: "Barbell Row", sets: 4 },
      ],
      [
        { ex: "Squat", sets: 4 },
        { ex: "Bench Press", sets: 3 },
      ],
    ];
    const loadMap = weeklyLoad(sampleDays, sampleMusclesOf, 1);
    weeklyLoadRows = Object.entries(loadMap)
      .sort((a, b) => b[1] - a[1])
      .map(([muscle, sets]) => ({
        muscle,
        common: MUSCLE_COMMON[muscle] ?? muscle,
        sets,
        tier: loadTier(sets),
      }));
  } catch (err) {
    weeklyLoadErr = err instanceof Error ? err.message : String(err);
  }

  // 2) react-native-mmkv okuma/yazma duman testi
  let mmkvPass = false;
  let mmkvDetail = "";
  try {
    const storage = getSmokeStorage();
    const key = "f0.smoke.probe";
    const expected = `ok-${Date.now()}-şğüöçıİ`;
    storage.set(key, expected);
    const actual = storage.getString(key);
    const existed = storage.contains(key);
    storage.remove(key);
    mmkvPass = existed && actual === expected;
    mmkvDetail = mmkvPass
      ? `Yazıldı & okundu: "${actual}" (id=${storage.id})`
      : `Beklenen "${expected}", okunan "${String(actual)}"`;
  } catch (err) {
    mmkvPass = false;
    mmkvDetail = err instanceof Error ? err.message : String(err);
  }

  // 3) Hermes Türkçe ve Core doğrulamaları (crash-safe)
  const checks: CheckResult[] = [
    safeCheck("tr-lower", '1. toLocaleLowerCase("tr-TR")', () => {
      const actual = "İSTANBUL IĞDIR ŞĞÜÖÇ".toLocaleLowerCase("tr-TR");
      return { pass: actual === "istanbul ığdır şğüöç", detail: actual };
    }),
    safeCheck("tr-sort", '2. localeCompare("tr") sıralaması', () => {
      const actual = ["ç", "c", "ş", "s", "ı", "i"].sort((a, b) => a.localeCompare(b, "tr"));
      return {
        pass: actual.join(",") === ["c", "ç", "ı", "i", "s", "ş"].join(","),
        detail: `[${actual.join(", ")}]`,
      };
    }),
    safeCheck("tr-num", '3. Intl.NumberFormat("tr-TR")', () => {
      const formatted = new Intl.NumberFormat("tr-TR").format(1234.5);
      return { pass: formatted === "1.234,5", detail: `1234.5 -> ${formatted}` };
    }),
    safeCheck("tz", "4. Intl.DateTimeFormat timeZone", () => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      return { pass: tz.length > 0, detail: tz || "(boş)" };
    }),
    safeCheck("i18n", `5. @spor-defteri/core i18n t() [${lang().toUpperCase()}]`, () => {
      const label = t("app.cancel");
      return {
        pass: typeof label === "string" && label.length > 0 && label !== "app.cancel",
        detail: `t("app.cancel") = "${label}"`,
      };
    }),
    safeCheck("calendar", "6. @spor-defteri/core calendar.ts", () => {
      const sesId = sessionEventId("f0-test-oturum");
      const gunId = dayEventId("2026-12-14");
      const calTz = calendarTimeZone();
      const sig = planSignature(
        { days: { MO: { prog: "p1", time: "19:00" } }, dur: 60, remind: 30, until: "" },
        [{ id: "p1", name: "Üst Vücut", items: [{ ex: "Bench Press", sets: 4 }] }],
        calTz,
      );
      return {
        pass: sesId.startsWith("sdses") && gunId.startsWith("sdgun") && sig.startsWith("d1:") && calTz.length > 0,
        detail: `tz=${calTz}, ses=${sesId.slice(0, 14)}…, sig=${sig.slice(0, 18)}…`,
      };
    }),
  ];

  if (weeklyLoadErr) {
    checks.unshift({
      id: "weekly-load",
      label: "0. @spor-defteri/core weeklyLoad",
      pass: false,
      detail: `Hata: ${weeklyLoadErr}`,
    });
  }

  return {
    runAt: new Date().toLocaleTimeString(),
    weeklyLoadRows,
    mmkvPass,
    mmkvDetail,
    checks,
  };
}

function parseDriveContent(raw: string): ParsedDriveSummary {
  const json: unknown = JSON.parse(raw);
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    throw new Error("Drive içeriği geçerli bir JSON nesnesi değil.");
  }
  const state = withDefaults(json, false, false);
  const uniqueEx = new Set<string>();
  for (const entry of state.entries) {
    if (typeof entry?.ex === "string" && entry.ex.trim()) {
      uniqueEx.add(entry.ex.trim());
    }
  }
  for (const custom of state.custom) {
    if (typeof custom?.name === "string" && custom.name.trim()) {
      uniqueEx.add(custom.name.trim());
    }
  }
  return {
    entriesCount: state.entries.length,
    sessionsCount: state.sessions.length,
    programsCount: state.programs.length,
    customExercisesCount: state.custom.length,
    uniqueExercisesCount: uniqueEx.size,
    schemaVersion: state.v,
  };
}

export default function F0SmokeScreen() {
  const [activeLang, setActiveLang] = useState<Lang>(() => lang());
  const [report, setReport] = useState<CoreSmokeReport>(() =>
    runCoreAndHermesSmoke(),
  );
  const [driveState, setDriveState] = useState<DriveProbeState>({
    status: "idle",
    userEmail: null,
    inspection: null,
    parsed: null,
    errorMessage: null,
  });

  useEffect(() => {
    if (WEB_CLIENT_ID) {
      GoogleSignin.configure({
        webClientId: WEB_CLIENT_ID,
        scopes: [DRIVE_APPDATA_SCOPE],
      });
    }
  }, []);

  const refreshSmoke = useCallback(() => {
    setReport(runCoreAndHermesSmoke());
  }, []);

  const toggleLanguage = useCallback(() => {
    const next: Lang = activeLang === "tr" ? "en" : "tr";
    setLangPref(next);
    setActiveLang(next);
    setReport(runCoreAndHermesSmoke());
  }, [activeLang]);

  // SALT-OKUNUR Google Drive provası: hiçbir yazma/oluşturma çağrısı yapılmaz.
  const runDriveReadOnlyProbe = useCallback(async () => {
    if (!WEB_CLIENT_ID) {
      setDriveState({
        status: "error",
        userEmail: null,
        inspection: null,
        parsed: null,
        errorMessage:
          "EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID tanımlı değil. .env veya derleme ortamına Web Client ID ekleyin.",
      });
      return;
    }

    setDriveState({
      status: "loading",
      userEmail: null,
      inspection: null,
      parsed: null,
      errorMessage: null,
    });

    try {
      GoogleSignin.configure({
        webClientId: WEB_CLIENT_ID,
        scopes: [DRIVE_APPDATA_SCOPE],
      });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

      const signInRes = await GoogleSignin.signIn();
      if (isCancelledResponse(signInRes) || !isSuccessResponse(signInRes)) {
        setDriveState({
          status: "error",
          userEmail: null,
          inspection: null,
          parsed: null,
          errorMessage: "Google girişi kullanıcı tarafından iptal edildi.",
        });
        return;
      }

      const email = signInRes.data.user.email;

      // drive.appdata kapsamı yoksa ek izin iste
      const grantedScopes = signInRes.data.scopes ?? [];
      if (!grantedScopes.includes(DRIVE_APPDATA_SCOPE)) {
        const scopeRes = await GoogleSignin.addScopes({
          scopes: [DRIVE_APPDATA_SCOPE],
        });
        if (scopeRes && isCancelledResponse(scopeRes)) {
          setDriveState({
            status: "error",
            userEmail: email,
            inspection: null,
            parsed: null,
            errorMessage: "Google Drive appDataFolder izni iptal edildi.",
          });
          return;
        }
      }

      const { accessToken } = await GoogleSignin.getTokens();
      const inspection = await inspectAppDataFile(accessToken);

      let parsed: ParsedDriveSummary | null = null;
      let parseErr: string | null = null;
      if (inspection.exists && inspection.content) {
        try {
          parsed = parseDriveContent(inspection.content);
        } catch (err) {
          parseErr = err instanceof Error ? err.message : String(err);
        }
      }

      setDriveState({
        status: "done",
        userEmail: email,
        inspection,
        parsed,
        errorMessage: parseErr,
      });
    } catch (err) {
      const msg = isErrorWithCode(err)
        ? `[${err.code}] ${err.message}`
        : err instanceof Error
          ? err.message
          : String(err);
      setDriveState({
        status: "error",
        userEmail: null,
        inspection: null,
        parsed: null,
        errorMessage: msg,
      });
    }
  }, []);

  const appPkg =
    Constants.expoConfig?.android?.package ??
    Constants.expoConfig?.ios?.bundleIdentifier ??
    "unknown";

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      {/* Üst Bilgi */}
      <View style={styles.metaBar}>
        <Text style={styles.metaText}>
          Paket: {appPkg} · v{Constants.expoConfig?.version ?? "0.3.0"}
        </Text>
        <Text style={styles.metaText}>Son çalışma: {report.runAt}</Text>
      </View>

      {/* Bölüm 1: Core + MMKV + Hermes Türkçe */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>
            1. Core + MMKV + Hermes Türkçe
          </Text>
          <View style={styles.rowGap}>
            <Pressable style={styles.btnSecondary} onPress={toggleLanguage}>
              <Text style={styles.btnText}>
                Dil: {activeLang.toUpperCase()}
              </Text>
            </Pressable>
            <Pressable style={styles.btnPrimary} onPress={refreshSmoke}>
              <Text style={styles.btnText}>Yenile</Text>
            </Pressable>
          </View>
        </View>

        {/* MMKV */}
        <View style={styles.subSection}>
          <Text style={styles.subTitle}>react-native-mmkv</Text>
          <View style={styles.checkRow}>
            <Text
              style={[
                styles.badge,
                report.mmkvPass ? styles.badgePass : styles.badgeFail,
              ]}
            >
              {report.mmkvPass ? "PASS" : "FAIL"}
            </Text>
            <Text style={styles.detailText}>{report.mmkvDetail}</Text>
          </View>
        </View>

        {/* Haftalık Yük (@spor-defteri/core) */}
        <View style={styles.subSection}>
          <Text style={styles.subTitle}>
            @spor-defteri/core — Haftalık Yük (Örnek Veri)
          </Text>
          {report.weeklyLoadRows.map((row) => (
            <View key={row.muscle} style={styles.loadRow}>
              <Text style={styles.loadMuscle}>
                {row.muscle} ({row.common})
              </Text>
              <Text style={styles.loadValue}>
                {row.sets} set · {row.tier}
              </Text>
            </View>
          ))}
        </View>

        {/* Hermes Türkçe + Core Kontrolleri */}
        <View style={styles.subSection}>
          <Text style={styles.subTitle}>Hermes & Core Doğrulamaları</Text>
          {report.checks.map((c) => (
            <View key={c.id} style={styles.checkBlock}>
              <View style={styles.checkRow}>
                <Text
                  style={[
                    styles.badge,
                    c.pass ? styles.badgePass : styles.badgeFail,
                  ]}
                >
                  {c.pass ? "PASS" : "FAIL"}
                </Text>
                <Text style={styles.checkLabel}>{c.label}</Text>
              </View>
              <Text style={styles.detailText}>{c.detail}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Bölüm 2: Google Drive Salt-Okuma Provası */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          2. Google Drive Salt-Okuma Provası (YAZMA YOK)
        </Text>
        <Text style={styles.noteText}>
          Yalnızca appDataFolder içindeki "{FILE_NAME}" dosyasını okur; hiçbir
          yazma veya oluşturma isteği göndermez.
        </Text>

        {!WEB_CLIENT_ID ? (
          <View style={styles.warnBox}>
            <Text style={styles.warnText}>
              EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ortam değişkeni boş. Drive
              provasını çalıştırmak için Google Cloud Console Web OAuth Client
              ID değerini EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID olarak tanımlayın.
            </Text>
          </View>
        ) : (
          <Text style={styles.metaText}>
            Web Client ID: {WEB_CLIENT_ID.slice(0, 14)}…
          </Text>
        )}

        <Pressable
          style={[
            styles.btnDrive,
            driveState.status === "loading" && styles.btnDisabled,
          ]}
          disabled={driveState.status === "loading"}
          onPress={runDriveReadOnlyProbe}
        >
          {driveState.status === "loading" ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.btnText}>
              Google ile Giriş & Drive Salt-Okuma Provası
            </Text>
          )}
        </Pressable>

        {(driveState.status === "error" ||
          (driveState.status === "done" && driveState.errorMessage)) && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{driveState.errorMessage}</Text>
          </View>
        )}

        {driveState.status === "done" && driveState.inspection && (
          <View style={styles.resultBox}>
            <Text style={styles.resultLine}>
              Hesap: {driveState.userEmail ?? "-"}
            </Text>
            <Text style={styles.resultLine}>
              Bulunan dosya sayısı: {driveState.inspection.totalMatchingFiles}
            </Text>
            <Text style={styles.resultLine}>Dosya adı: {FILE_NAME}</Text>
            <Text style={styles.resultLine}>
              Dosya ID: {driveState.inspection.fileId ?? "-"}
            </Text>
            <Text style={styles.resultLine}>
              modifiedTime: {driveState.inspection.modifiedTime ?? "-"}
            </Text>
            <Text style={styles.resultLine}>
              Boyut:{" "}
              {driveState.inspection.content
                ? `${driveState.inspection.content.length} karakter`
                : "0"}
            </Text>

            {driveState.parsed && (
              <View style={styles.parsedBox}>
                <Text style={styles.subTitle}>
                  Parse Edilen Veri (Şema v{driveState.parsed.schemaVersion})
                </Text>
                <Text style={styles.resultLine}>
                  Exercises (benzersiz): {driveState.parsed.uniqueExercisesCount}{" "}
                  (özel: {driveState.parsed.customExercisesCount})
                </Text>
                <Text style={styles.resultLine}>
                  Sessions: {driveState.parsed.sessionsCount}
                </Text>
                <Text style={styles.resultLine}>
                  Programs: {driveState.parsed.programsCount}
                </Text>
                <Text style={styles.resultLine}>
                  Entries (set kayıtları): {driveState.parsed.entriesCount}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#020617" },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  metaBar: {
    backgroundColor: "#0f172a",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#1e293b",
    gap: 4,
  },
  metaText: { color: "#94a3b8", fontSize: 12 },
  card: {
    backgroundColor: "#0f172a",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    gap: 12,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  cardTitle: { color: "#f8fafc", fontSize: 16, fontWeight: "700" },
  rowGap: { flexDirection: "row", gap: 8 },
  btnPrimary: {
    backgroundColor: "#2563eb",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  btnSecondary: {
    backgroundColor: "#334155",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  btnDrive: {
    backgroundColor: "#059669",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: "#ffffff", fontWeight: "600", fontSize: 13 },
  subSection: {
    borderTopWidth: 1,
    borderTopColor: "#1e293b",
    paddingTop: 10,
    gap: 6,
  },
  subTitle: { color: "#cbd5e1", fontSize: 13, fontWeight: "700" },
  checkBlock: { gap: 2, marginBottom: 4 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  checkLabel: { color: "#e2e8f0", fontSize: 13, fontWeight: "600", flex: 1 },
  detailText: { color: "#94a3b8", fontSize: 12, flexShrink: 1 },
  badge: {
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  badgePass: { backgroundColor: "#064e3b", color: "#34d399" },
  badgeFail: { backgroundColor: "#7f1d1d", color: "#fca5a5" },
  loadRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 2,
  },
  loadMuscle: { color: "#e2e8f0", fontSize: 13 },
  loadValue: { color: "#38bdf8", fontSize: 13, fontWeight: "600" },
  noteText: { color: "#94a3b8", fontSize: 12, lineHeight: 18 },
  warnBox: {
    backgroundColor: "#451a03",
    borderColor: "#b45309",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
  warnText: { color: "#fcd34d", fontSize: 12, lineHeight: 17 },
  errorBox: {
    backgroundColor: "#450a0a",
    borderColor: "#dc2626",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
  errorText: { color: "#fca5a5", fontSize: 12 },
  resultBox: {
    backgroundColor: "#020617",
    borderColor: "#1e293b",
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    gap: 4,
  },
  parsedBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#1e293b",
    gap: 4,
  },
  resultLine: { color: "#e2e8f0", fontSize: 12 },
});
