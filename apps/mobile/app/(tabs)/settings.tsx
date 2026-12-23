import React, { useState } from "react";
import {
  ActivityIndicator,
    Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { showAlert } from "../../src/components/showAlert";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, type Href } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { validateImportPayload } from "@spor-defteri/core/storage";
import { t, type LangPref } from "@spor-defteri/core/i18n";
import { useAppStore } from "../../src/store/AppStoreContext";
import {
  AppText,
  Button,
  Card,
  Chip,
  ListRow,
  SectionTitle,
} from "../../src/components/ui";
import { SyncCard } from "../../src/components/settings/SyncCard";
import { radius, space, TOUCH, type ThemeMode } from "../../src/theme";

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
        showAlert(
          t("mobile.share_unavailable"),
          t("mobile.backup_cached", { file: payload.filename }),
        );
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/json",
        dialogTitle: t("mobile.share_json_title"),
        UTI: "public.json",
      });
    } catch (err) {
      showAlert(
        t("mobile.export_error"),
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
        showAlert(t("mobile.invalid_file"), t("mobile.not_json"));
        return;
      }

      const validation = validateImportPayload(parsed);
      if (!validation.ok) {
        showAlert(t("backup.invalid"), validation.error);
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
      showAlert(
        t("mobile.import_error"),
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
      showAlert(t("mobile.error"), res.error);
      return;
    }
    showAlert(
      t("mobile.backup_imported"),
      mode === "merge"
        ? t("mobile.backup_merged")
        : t("mobile.backup_replaced"),
    );
  };

  const handleReplacePress = () => {
    showAlert(
      t("mobile.replace_data"),
      t("mobile.confirm_replace"),
      [
        { text: t("mobile.confirm_replace_cancel"), style: "cancel" },
        {
          text: t("mobile.confirm_replace_yes"),
          style: "destructive",
          onPress: () => confirmImportMode("replace"),
        },
      ],
    );
  };

  const currentRest = typeof state.rest === "number" ? state.rest : 90;
  const autoRest = state.autoRest !== false;
  const keepAwake = state.prefs?.wake !== false;
  const hapticsEnabled = state.prefs?.haptics !== false;

  const setAutoRest = (val: boolean) =>
    updateState(draft => {
      draft.autoRest = val;
    });

  const setKeepAwake = (val: boolean) =>
    updateState(draft => {
      draft.prefs = { ...(draft.prefs || {}), wake: val };
    });

  const setHapticsEnabled = (val: boolean) =>
    updateState(draft => {
      draft.prefs = { ...(draft.prefs || {}), haptics: val };
    });

  const langOptions: { value: LangPref; label: string }[] = [
    { value: "tr", label: t("settings.lang_tr") },
    { value: "en", label: t("settings.lang_en") },
  ];

  const themeOptions: { value: ThemeMode; label: string }[] = [
    { value: "system", label: t("settings.lang_system") },
    { value: "dark", label: t("settings.theme_dark") },
    { value: "light", label: t("settings.theme_light") },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: state.live ? 92 : 28 },
      ]}
    >
      <SyncCard />

      {/* 1. JSON Yedekleme */}
      <SectionTitle label={t("mobile.json_backup")} />
      <Card style={styles.card}>
        <AppText variant="small" style={{ color: palette.textMuted }}>
          {t("mobile.backup_counts", {
            e: state.entries.length,
            s: state.sessions.length,
            p: state.programs.length,
          })}
        </AppText>

        <View style={styles.btnRow}>
          <Button
            label={t("mobile.export")}
            variant="primary"
            icon={busy ? undefined : "share-outline"}
            onPress={handleExportJson}
            disabled={busy}
            style={styles.flexBtn}
          />
          <Button
            label={t("mobile.import")}
            variant="secondary"
            icon="download-outline"
            onPress={handlePickImportJson}
            disabled={busy}
            style={styles.flexBtn}
          />
        </View>
        {busy ? (
          <ActivityIndicator color={palette.textMuted} size="small" />
        ) : null}
      </Card>

      {/* 2. Dil & Tema */}
      <SectionTitle label={t("mobile.appearance_lang")} />
      <Card style={styles.card}>
        <View style={styles.prefBlock}>
          <AppText variant="eyebrow">{t("settings.lang_label")}</AppText>
          <View style={styles.chipRow}>
            {langOptions.map(opt => (
              <Chip
                key={opt.value}
                label={opt.label}
                selected={lang === opt.value}
                tone="accent"
                onPress={() => setLangPref(opt.value)}
                style={styles.flexChip}
              />
            ))}
          </View>
        </View>

        <View style={[styles.prefBlock, styles.dividerTop, { borderTopColor: palette.border }]}>
          <AppText variant="eyebrow">{t("mobile.theme_label")}</AppText>
          <View style={styles.chipRow}>
            {themeOptions.map(opt => (
              <Chip
                key={opt.value}
                label={opt.label}
                selected={themeMode === opt.value}
                tone="accent"
                onPress={() => setThemeMode(opt.value)}
                style={styles.flexChip}
              />
            ))}
          </View>
        </View>
      </Card>

      {/* 3. Antrenman Tercihleri */}
      <SectionTitle label={t("html.train_settings_title")} />
      <Card style={styles.cardNoBottomGap}>
        <View style={styles.prefBlock}>
          <AppText variant="eyebrow">{t("mobile.rest_default")}</AppText>
          <View style={styles.chipWrapRow}>
            {REST_OPTIONS.map(sec => (
              <Chip
                key={sec}
                label={`${sec} ${t("log.u_sec")}`}
                selected={currentRest === sec}
                tone="accent"
                onPress={() =>
                  updateState(draft => {
                    draft.rest = sec;
                  })
                }
              />
            ))}
          </View>
        </View>

        <ListRow
          title={t("html.auto_rest")}
          onPress={() => setAutoRest(!autoRest)}
          style={styles.switchRow}
          right={
            <Switch
              value={autoRest}
              onValueChange={setAutoRest}
              accessibilityLabel={t("html.auto_rest")}
              thumbColor={palette.text}
              trackColor={{ false: palette.border, true: palette.primary }}
            />
          }
        />

        <ListRow
          title={t("mobile.keep_awake")}
          onPress={() => setKeepAwake(!keepAwake)}
          style={styles.switchRow}
          right={
            <Switch
              value={keepAwake}
              onValueChange={setKeepAwake}
              accessibilityLabel={t("mobile.keep_awake")}
              thumbColor={palette.text}
              trackColor={{ false: palette.border, true: palette.primary }}
            />
          }
        />

        <ListRow
          title={t("html.haptic")}
          onPress={() => setHapticsEnabled(!hapticsEnabled)}
          style={styles.switchRow}
          right={
            <Switch
              value={hapticsEnabled}
              onValueChange={setHapticsEnabled}
              accessibilityLabel={t("html.haptic")}
              thumbColor={palette.text}
              trackColor={{ false: palette.border, true: palette.primary }}
            />
          }
        />
      </Card>

      {/* 4. Geliştirici (başlıksız, soluk ve küçük tek satır) */}
      <Pressable
        onPress={() => router.push("/f0-smoke" as Href)}
        accessibilityRole="button"
        accessibilityLabel={t("mobile.dev_drive_probe")}
        style={({ pressed }) => [
          styles.devRow,
          pressed && { backgroundColor: palette.cardAlt },
        ]}
      >
        <AppText variant="small" style={{ color: palette.textMuted }}>
          {t("mobile.dev_drive_probe")}
        </AppText>
        <Ionicons name="chevron-forward" size={14} color={palette.textMuted} />
      </Pressable>

      {/* İçe Aktarma Onay Modalı (Birleştir / Değiştir) */}
      <Modal
        visible={pendingImport !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingImport(null)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: palette.overlay }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <AppText variant="semi" style={styles.modalTitle}>
              {t("mobile.import_json_title")}
            </AppText>
            {pendingImport && (
              <>
                <AppText variant="small" style={{ color: palette.textMuted }}>
                  {pendingImport.filename}
                </AppText>

                <View style={styles.summaryList}>
                  <ListRow
                    title={t("mobile.sum_entries")}
                    divider={false}
                    right={
                      <AppText variant="number" style={styles.summaryNum}>
                        {pendingImport.entriesCount}
                      </AppText>
                    }
                  />
                  <ListRow
                    title={t("mobile.sum_sessions")}
                    right={
                      <AppText variant="number" style={styles.summaryNum}>
                        {pendingImport.sessionsCount}
                      </AppText>
                    }
                  />
                  <ListRow
                    title={t("mobile.sum_programs")}
                    right={
                      <AppText variant="number" style={styles.summaryNum}>
                        {pendingImport.programsCount}
                      </AppText>
                    }
                  />
                  <ListRow
                    title={t("mobile.sum_custom")}
                    right={
                      <AppText variant="number" style={styles.summaryNum}>
                        {pendingImport.customCount}
                      </AppText>
                    }
                  />
                </View>

                <View style={styles.modalActions}>
                  <Button
                    label={t("mobile.merge_recommended")}
                    variant="primary"
                    onPress={() => confirmImportMode("merge")}
                  />
                  <Button
                    label={t("mobile.replace_data")}
                    variant="danger"
                    onPress={handleReplacePress}
                  />
                  <Button
                    label={t("app.cancel")}
                    variant="quiet"
                    onPress={() => setPendingImport(null)}
                  />
                </View>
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
  content: { paddingHorizontal: space.lg, paddingTop: space.sm },
  card: { gap: space.md },
  cardNoBottomGap: { paddingBottom: space.xs },
  btnRow: { flexDirection: "row", gap: space.sm },
  flexBtn: { flex: 1 },
  prefBlock: { gap: space.sm },
  dividerTop: {
    borderTopWidth: 1,
    paddingTop: space.md,
  },
  chipRow: { flexDirection: "row", gap: space.xs },
  chipWrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.xs,
    paddingBottom: space.sm,
  },
  flexChip: { flex: 1 },
  switchRow: { minHeight: TOUCH },
  devRow: {
    minHeight: TOUCH,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.xs,
    marginTop: space.sm,
  },
  modalOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: space.lg,
  },
  modalCard: {
    width: "100%",
    maxWidth: 390,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.lg,
    gap: space.md,
  },
  modalTitle: { fontSize: 18 },
  summaryList: { marginVertical: space.xs },
  summaryNum: { fontSize: 22, lineHeight: 26 },
  modalActions: { gap: space.sm },
});
