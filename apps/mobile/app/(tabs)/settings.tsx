import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { validateImportPayload } from "@spor-defteri/core/storage";
import type { LangPref } from "@spor-defteri/core/i18n";
import { useAppStore } from "../../src/store/AppStoreContext";
import type { ThemeMode } from "../../src/theme";

const REST_OPTIONS = [60, 90, 120, 150, 180];

interface PendingImport {
  rawJson: string;
  filename: string;
  entriesCount: number;
  sessionsCount: number;
  programsCount: number;
  customCount: number;
}

export default function SettingsScreen() {
  const {
    state,
    palette,
    lang,
    setLangPref,
    themeMode,
    setThemeMode,
    exportBackup,
    importBackup,
    updateState,
  } = useAppStore();
  const router = useRouter();
  const isTr = lang === "tr";

  const [busy, setBusy] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);

  const handleExportJson = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const payload = exportBackup();
      const file = new File(Paths.cache, payload.filename);
      file.create({ overwrite: true });
      await file.write(payload.json);

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert(
          isTr ? "Paylaşım Desteklenmiyor" : "Sharing Unavailable",
          isTr
            ? `Yedek dosyası önbelleğe yazıldı: ${payload.filename}`
            : `Backup saved to cache: ${payload.filename}`,
        );
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/json",
        dialogTitle: isTr ? "JSON Yedeği Paylaş" : "Share JSON Backup",
        UTI: "public.json",
      });
    } catch (err) {
      Alert.alert(
        isTr ? "Dışa Aktarma Hatası" : "Export Error",
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePickImportJson = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/plain", "*/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) {
        return;
      }
      const asset = picked.assets[0];
      const file = new File(asset.uri);
      const rawJson = await file.text();

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        Alert.alert(
          isTr ? "Geçersiz Dosya" : "Invalid File",
          isTr
            ? "Seçilen dosya geçerli bir JSON değil."
            : "Selected file is not valid JSON.",
        );
        return;
      }

      const validation = validateImportPayload(parsed);
      if (!validation.ok) {
        Alert.alert(
          isTr ? "Yedek Doğrulanamadı" : "Invalid Backup",
          validation.error,
        );
        return;
      }

      setPendingImport({
        rawJson,
        filename: asset.name || "backup.json",
        entriesCount: validation.state.entries.length,
        sessionsCount: validation.state.sessions.length,
        programsCount: validation.state.programs.length,
        customCount: validation.state.custom.length,
      });
    } catch (err) {
      Alert.alert(
        isTr ? "İçe Aktarma Hatası" : "Import Error",
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmImportMode = (mode: "merge" | "replace") => {
    if (!pendingImport) return;
    const res = importBackup(pendingImport.rawJson, mode);
    setPendingImport(null);
    if (!res.ok) {
      Alert.alert(isTr ? "Hata" : "Error", res.error);
      return;
    }
    Alert.alert(
      isTr ? "Yedek İçe Aktarıldı" : "Backup Imported",
      mode === "merge"
        ? isTr
          ? "Yedek verileri mevcut kayıtlarla başarıyla birleştirildi."
          : "Backup data merged successfully with your existing records."
        : isTr
          ? "Mevcut veriler yedekle değiştirildi."
          : "Existing data has been replaced with the backup.",
    );
  };

  const currentRest = typeof state.rest === "number" ? state.rest : 90;
  const autoRest = state.autoRest !== false;
  const keepAwake = state.prefs?.wake !== false;
  const hapticsEnabled = state.prefs?.haptics !== false;

  const langOptions: { value: LangPref; label: string }[] = [
    { value: "tr", label: "Türkçe" },
    { value: "en", label: "English" },
  ];

  const themeOptions: { value: ThemeMode; label: string }[] = [
    { value: "system", label: isTr ? "Sistem" : "System" },
    { value: "dark", label: isTr ? "Koyu" : "Dark" },
    { value: "light", label: isTr ? "Açık" : "Light" },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: state.live ? 92 : 28 },
      ]}
    >
      {/* 1. JSON Yedekleme */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Ionicons name="archive-outline" size={18} color={palette.primary} />
          <Text style={[styles.cardTitle, { color: palette.text }]}>
            {isTr ? "JSON Yedekleme" : "JSON Backup"}
          </Text>
        </View>
        <Text style={[styles.helperText, { color: palette.textMuted }]}>
          {isTr
            ? `${state.entries.length} hareket kaydı · ${state.sessions.length} seans · ${state.programs.length} program`
            : `${state.entries.length} entries · ${state.sessions.length} sessions · ${state.programs.length} programs`}
        </Text>

        <View style={styles.btnRow}>
          <Pressable
            onPress={handleExportJson}
            disabled={busy}
            style={[
              styles.actionBtn,
              { backgroundColor: palette.primary, opacity: busy ? 0.6 : 1 },
            ]}
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Ionicons name="share-outline" size={18} color="#FFFFFF" />
                <Text style={styles.actionBtnText}>
                  {isTr ? "Dışa Aktar" : "Export"}
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={handlePickImportJson}
            disabled={busy}
            style={[
              styles.actionBtn,
              {
                backgroundColor: palette.chipBg,
                borderWidth: 1,
                borderColor: palette.border,
                opacity: busy ? 0.6 : 1,
              },
            ]}
          >
            <Ionicons
              name="download-outline"
              size={18}
              color={palette.primary}
            />
            <Text style={[styles.actionBtnText, { color: palette.text }]}>
              {isTr ? "İçe Aktar" : "Import"}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* 2. Dil & Tema */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Ionicons
            name="color-palette-outline"
            size={18}
            color={palette.primary}
          />
          <Text style={[styles.cardTitle, { color: palette.text }]}>
            {isTr ? "Görünüm ve Dil" : "Appearance & Language"}
          </Text>
        </View>

        <View style={styles.prefBlock}>
          <Text style={[styles.prefLabel, { color: palette.textMuted }]}>
            {isTr ? "Dil" : "Language"}
          </Text>
          <View style={styles.segRow}>
            {langOptions.map(opt => {
              const active = lang === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setLangPref(opt.value)}
                  style={[
                    styles.segBtn,
                    {
                      backgroundColor: active
                        ? palette.primary
                        : palette.chipBg,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segText,
                      { color: active ? "#FFFFFF" : palette.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.prefBlock}>
          <Text style={[styles.prefLabel, { color: palette.textMuted }]}>
            {isTr ? "Tema" : "Theme"}
          </Text>
          <View style={styles.segRow}>
            {themeOptions.map(opt => {
              const active = themeMode === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setThemeMode(opt.value)}
                  style={[
                    styles.segBtn,
                    {
                      backgroundColor: active
                        ? palette.primary
                        : palette.chipBg,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segText,
                      { color: active ? "#FFFFFF" : palette.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* 3. Antrenman Tercihleri */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Ionicons name="fitness-outline" size={18} color={palette.primary} />
          <Text style={[styles.cardTitle, { color: palette.text }]}>
            {isTr ? "Antrenman Tercihleri" : "Workout Preferences"}
          </Text>
        </View>

        <View style={styles.prefBlock}>
          <Text style={[styles.prefLabel, { color: palette.textMuted }]}>
            {isTr ? "Varsayılan Dinlenme Süresi" : "Default Rest Duration"}
          </Text>
          <View style={styles.segRow}>
            {REST_OPTIONS.map(sec => {
              const active = currentRest === sec;
              return (
                <Pressable
                  key={sec}
                  onPress={() =>
                    updateState(draft => {
                      draft.rest = sec;
                    })
                  }
                  style={[
                    styles.segBtn,
                    {
                      backgroundColor: active
                        ? palette.primary
                        : palette.chipBg,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segText,
                      { color: active ? "#FFFFFF" : palette.text },
                    ]}
                  >
                    {sec}s
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View
          style={[styles.switchRow, { borderTopColor: palette.border }]}
        >
          <View style={styles.switchTextWrap}>
            <Text style={[styles.switchTitle, { color: palette.text }]}>
              {isTr ? "Otomatik Dinlenme" : "Auto Rest Timer"}
            </Text>
            <Text style={[styles.switchSub, { color: palette.textMuted }]}>
              {isTr
                ? "Set bitince dinlenme sayacını otomatik başlat"
                : "Start rest countdown automatically after each set"}
            </Text>
          </View>
          <Switch
            value={autoRest}
            onValueChange={val =>
              updateState(draft => {
                draft.autoRest = val;
              })
            }
            trackColor={{ false: palette.border, true: palette.primary }}
          />
        </View>

        <View
          style={[styles.switchRow, { borderTopColor: palette.border }]}
        >
          <View style={styles.switchTextWrap}>
            <Text style={[styles.switchTitle, { color: palette.text }]}>
              {isTr ? "Ekranı Açık Tut" : "Keep Screen Awake"}
            </Text>
            <Text style={[styles.switchSub, { color: palette.textMuted }]}>
              {isTr
                ? "Canlı antrenman ekranında ekranın kapanmasını önle"
                : "Prevent screen sleep during live workouts"}
            </Text>
          </View>
          <Switch
            value={keepAwake}
            onValueChange={val =>
              updateState(draft => {
                draft.prefs = { ...(draft.prefs || {}), wake: val };
              })
            }
            trackColor={{ false: palette.border, true: palette.primary }}
          />
        </View>

        <View
          style={[styles.switchRow, { borderTopColor: palette.border }]}
        >
          <View style={styles.switchTextWrap}>
            <Text style={[styles.switchTitle, { color: palette.text }]}>
              {isTr ? "Titreşim (Haptics)" : "Haptics / Vibration"}
            </Text>
            <Text style={[styles.switchSub, { color: palette.textMuted }]}>
              {isTr
                ? "Set kaydı ve dinlenme bitişinde dokunsal geri bildirim"
                : "Tactile feedback on set completion and rest finish"}
            </Text>
          </View>
          <Switch
            value={hapticsEnabled}
            onValueChange={val =>
              updateState(draft => {
                draft.prefs = { ...(draft.prefs || {}), haptics: val };
              })
            }
            trackColor={{ false: palette.border, true: palette.primary }}
          />
        </View>
      </View>

      {/* 4. Geliştirici */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Ionicons
            name="construct-outline"
            size={18}
            color={palette.textMuted}
          />
          <Text style={[styles.cardTitle, { color: palette.text }]}>
            {isTr ? "Geliştirici" : "Developer"}
          </Text>
        </View>

        <Pressable
          onPress={() => router.push("/f0-smoke" as Href)}
          style={[
            styles.devBtn,
            { backgroundColor: palette.cardAlt, borderColor: palette.border },
          ]}
        >
          <View style={styles.devBtnLeft}>
            <Ionicons name="cloud-outline" size={18} color={palette.primary} />
            <Text style={[styles.devBtnText, { color: palette.text }]}>
              {isTr
                ? "F0 Kanıt & Google Drive Provası"
                : "F0 Smoke & Google Drive Probe"}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={palette.textMuted}
          />
        </Pressable>
      </View>

      {/* İçe Aktarma Onay Modalı (Birleştir / Değiştir) */}
      <Modal
        visible={pendingImport !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingImport(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: palette.text }]}>
              {isTr ? "JSON Yedek İçe Aktar" : "Import JSON Backup"}
            </Text>
            {pendingImport && (
              <>
                <Text style={[styles.modalFile, { color: palette.textMuted }]}>
                  {pendingImport.filename}
                </Text>
                <View
                  style={[
                    styles.summaryBox,
                    {
                      backgroundColor: palette.cardAlt,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.summaryLine, { color: palette.text }]}>
                    {isTr ? "Hareket Kayıtları (entries)" : "Entries"}:{" "}
                    {pendingImport.entriesCount}
                  </Text>
                  <Text style={[styles.summaryLine, { color: palette.text }]}>
                    {isTr ? "Seanslar (sessions)" : "Sessions"}:{" "}
                    {pendingImport.sessionsCount}
                  </Text>
                  <Text style={[styles.summaryLine, { color: palette.text }]}>
                    {isTr ? "Programlar (programs)" : "Programs"}:{" "}
                    {pendingImport.programsCount}
                  </Text>
                  <Text style={[styles.summaryLine, { color: palette.text }]}>
                    {isTr ? "Özel Hareketler (custom)" : "Custom Exercises"}:{" "}
                    {pendingImport.customCount}
                  </Text>
                </View>

                <Pressable
                  onPress={() => confirmImportMode("merge")}
                  style={[
                    styles.modalPrimaryBtn,
                    { backgroundColor: palette.primary },
                  ]}
                >
                  <Text style={styles.modalPrimaryText}>
                    {isTr ? "Birleştir (Önerilen)" : "Merge (Recommended)"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => confirmImportMode("replace")}
                  style={[
                    styles.modalDangerBtn,
                    { borderColor: palette.danger },
                  ]}
                >
                  <Text
                    style={[styles.modalDangerText, { color: palette.danger }]}
                  >
                    {isTr
                      ? "Değiştir (Mevcut Veriyi Sil)"
                      : "Replace (Overwrite Current Data)"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setPendingImport(null)}
                  style={styles.modalCancelBtn}
                >
                  <Text
                    style={[
                      styles.modalCancelText,
                      { color: palette.textMuted },
                    ]}
                  >
                    {isTr ? "Vazgeç" : "Cancel"}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 14 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  helperText: { fontSize: 12 },
  btnRow: { flexDirection: "row", gap: 10 },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
  },
  actionBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  prefBlock: { gap: 6 },
  prefLabel: { fontSize: 12, fontWeight: "600" },
  segRow: { flexDirection: "row", gap: 6 },
  segBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
  },
  segText: { fontSize: 13, fontWeight: "700" },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  switchTextWrap: { flex: 1, gap: 2 },
  switchTitle: { fontSize: 14, fontWeight: "600" },
  switchSub: { fontSize: 12 },
  devBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  devBtnLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  devBtnText: { fontSize: 14, fontWeight: "600" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  modalFile: { fontSize: 12 },
  summaryBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  summaryLine: { fontSize: 13, fontWeight: "600" },
  modalPrimaryBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  modalPrimaryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  modalDangerBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  modalDangerText: { fontSize: 13, fontWeight: "700" },
  modalCancelBtn: { paddingVertical: 6, alignItems: "center" },
  modalCancelText: { fontSize: 13, fontWeight: "600" },
});
