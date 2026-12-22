import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BackHandler,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t, type Lang } from "@spor-defteri/core/i18n";
import { LIB, groupLabel } from "@spor-defteri/core/library";
import { useAppStore } from "../store/AppStoreContext";
import {
  ALL_GROUP,
  filterExercises,
  prepareExerciseOptions,
  type ExerciseOption,
} from "../store/exerciseSearch";
import { fonts, fontSize, radius, space, TOUCH, type Palette } from "../theme";
import { AppText, Button, Chip, IconButton, Input } from "./ui";

export interface ExercisePickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (exerciseName: string) => void;
  selected?: string;
  topInset?: boolean;
}

interface ExerciseRowProps {
  item: ExerciseOption;
  isSelected: boolean;
  palette: Palette;
  lang: Lang;
  customTag: string;
  favAddLabel: string;
  favRemoveLabel: string;
  onPick: (name: string) => void;
  onToggleFav: (name: string) => void;
}

const ExerciseRow = React.memo(function ExerciseRow({
  item,
  isSelected,
  palette,
  lang: _lang,
  customTag,
  favAddLabel,
  favRemoveLabel,
  onPick,
  onToggleFav,
}: ExerciseRowProps) {
  return (
    <Pressable
      onPress={() => onPick(item.name)}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed
            ? palette.cardAlt
            : isSelected
              ? palette.soft
              : "transparent",
          borderBottomColor: palette.border,
        },
      ]}
    >
      <View style={styles.rowMain}>
        <Text
          style={[
            styles.rowName,
            { color: isSelected ? palette.primary : palette.text },
          ]}
          numberOfLines={1}
        >
          {item.name}
        </Text>
        <Text
          style={[styles.rowSub, { color: palette.textMuted }]}
          numberOfLines={1}
        >
          {groupLabel(item.group)}
          {item.isCustom ? customTag : ""}
        </Text>
      </View>

      <Pressable
        onPress={() => onToggleFav(item.name)}
        accessibilityRole="button"
        accessibilityLabel={item.isFav ? favRemoveLabel : favAddLabel}
        accessibilityState={{ selected: item.isFav }}
        style={({ pressed }) => [
          styles.favBtn,
          pressed && { backgroundColor: palette.cardAlt },
        ]}
      >
        <Ionicons
          name={item.isFav ? "star" : "star-outline"}
          size={20}
          color={item.isFav ? palette.text : palette.textMuted}
        />
      </Pressable>
    </Pressable>
  );
});

/** Kapalıyken hiç bağlanmaz: arama kataloğu her set kaydında boşuna kurulmaz. */
export function ExercisePickerModal({ visible, ...rest }: ExercisePickerModalProps) {
  return visible ? <ExercisePickerContent {...rest} /> : null;
}

function ExercisePickerContent({
  onClose,
  onSelect,
  selected,
  topInset = false,
}: Omit<ExercisePickerModalProps, "visible">) {
  const { state, palette, lang, updateState } = useAppStore();
  const insets = useSafeAreaInsets();
  // Sekme cubugu yoksa (ornegin program-edit) alt guvenli alan Android gezinme cubugunun altinda kalmasin.
  const inTabs = (useSegments() as string[]).includes("(tabs)");

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [groupFilter, setGroupFilter] = useState<string>(ALL_GROUP);
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [addingCustom, setAddingCustom] = useState(false);
  const [customName, setCustomName] = useState("");

  const favSet = useMemo(() => {
    const raw = Array.isArray(state.favs) ? state.favs : [];
    return new Set<string>(raw.filter((x): x is string => typeof x === "string"));
  }, [state.favs]);

  const groups = useMemo(() => {
    const base = Object.keys(LIB);
    const hasOther = state.custom.some(
      c => typeof c.group === "string" && !base.includes(c.group),
    );
    return hasOther ? [...base, "Diğer"] : base;
  }, [state.custom]);

  const allExercises = useMemo<ExerciseOption[]>(() => {
    const list: ExerciseOption[] = [];
    const seen = new Set<string>();

    for (const [group, names] of Object.entries(LIB)) {
      for (const name of names) {
        if (seen.has(name)) continue;
        seen.add(name);
        list.push({ name, group, isCustom: false, isFav: favSet.has(name) });
      }
    }

    for (const c of state.custom) {
      const name = typeof c.name === "string" ? c.name.trim() : "";
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const group = typeof c.group === "string" && c.group ? c.group : "Diğer";
      list.push({ name, group, isCustom: true, isFav: favSet.has(name) });
    }

    return prepareExerciseOptions(list, lang);
  }, [state.custom, favSet, lang]);

  const filtered = useMemo(
    () => filterExercises(allExercises, { query, groupFilter, onlyFavs, lang }),
    [allExercises, onlyFavs, groupFilter, query, lang],
  );
  const hasQuery = query.trim().length > 0;

  const toggleFav = useCallback(
    (name: string) => {
      updateState(draft => {
        const list = Array.isArray(draft.favs) ? [...draft.favs] : [];
        const idx = list.indexOf(name);
        if (idx >= 0) list.splice(idx, 1);
        else list.push(name);
        draft.favs = list;
      });
    },
    [updateState],
  );

  const handleAddCustom = () => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    const targetGroup = groupFilter !== ALL_GROUP ? groupFilter : "Diğer";
    updateState(draft => {
      const exists =
        Object.values(LIB).some(arr => arr.includes(trimmed)) ||
        draft.custom.some(c => c.name === trimmed);
      if (!exists) {
        draft.custom.push({ name: trimmed, group: targetGroup });
      }
    });
    setCustomName("");
    setAddingCustom(false);
    setQuery("");
    onSelect(trimmed);
    onClose();
  };

  const handlePick = useCallback(
    (name: string) => {
      setQuery("");
      onSelect(name);
      onClose();
    },
    [onSelect, onClose],
  );

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Ekran odağı kaybedince (sekme değişimi, /live açılışı) seçici kapanır;
  // yoksa arkada açık kalıp geri tuşunu yutar.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        onCloseRef.current();
        return true;
      });
      return () => {
        sub.remove();
        onCloseRef.current();
      };
    }, []),
  );

  const customTag = t("mobile.custom_tag");
  const favAddLabel = t("ui.fav_add");
  const favRemoveLabel = t("ui.fav_remove");

  const renderItem = useCallback(
    ({ item }: { item: ExerciseOption }) => (
      <ExerciseRow
        item={item}
        isSelected={selected === item.name}
        palette={palette}
        lang={lang}
        customTag={customTag}
        favAddLabel={favAddLabel}
        favRemoveLabel={favRemoveLabel}
        onPick={handlePick}
        onToggleFav={toggleFav}
      />
    ),
    [
      selected,
      palette,
      lang,
      customTag,
      favAddLabel,
      favRemoveLabel,
      handlePick,
      toggleFav,
    ],
  );

  // Sekme içinde MiniLiveBar örtünün üstünde kalır; son satır altından çıkabilsin.
  const miniBarSpace = !topInset && state.live ? 64 : 0;

  return (
    <View
      style={[
        styles.overlay,
        {
          backgroundColor: palette.bg,
          paddingTop: topInset ? insets.top : space.sm,
          paddingBottom: topInset || !inTabs ? insets.bottom : 0,
        },
      ]}
    >
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <AppText variant="semi" style={styles.title} accessibilityRole="header">
          {t("mobile.picker_title")}
        </AppText>
        <IconButton
          icon="close"
          iconSize={24}
          color={palette.text}
          accessibilityLabel={t("ui.close")}
          onPress={onClose}
        />
      </View>

      {/* Search Input */}
      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: searchFocused ? palette.card : palette.cardAlt,
              borderColor: searchFocused ? palette.accentLine : palette.border,
            },
          ]}
        >
          <Ionicons name="search" size={18} color={palette.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onSubmitEditing={e => {
              const txt = e.nativeEvent?.text;
              if (typeof txt === "string") setQuery(txt);
            }}
            editable={true}
            placeholder={t("ui.ex_search")}
            placeholderTextColor={palette.textMuted}
            accessibilityLabel={t("ui.ex_search")}
            selectionColor={palette.accentLine}
            cursorColor={palette.text}
            style={[styles.searchInput, { color: palette.text }]}
            keyboardType={Platform.OS === "android" ? "visible-password" : "default"}
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            importantForAutofill="no"
            autoCapitalize="none"
            returnKeyType="search"
            underlineColorAndroid="transparent"
            clearButtonMode="while-editing"
          />
          {query.length > 0 && (
            <IconButton
              icon="close-circle"
              iconSize={18}
              accessibilityLabel={t("mobile.clear_search")}
              onPress={() => setQuery("")}
            />
          )}
        </View>
        {hasQuery && (
          <AppText variant="eyebrow" style={styles.matchInfo}>
            {groupFilter !== ALL_GROUP || onlyFavs
              ? t("mobile.results_count_all", { n: filtered.length })
              : t("mobile.results_count", { n: filtered.length })}
          </AppText>
        )}
      </View>

      {/* Filter Chips */}
      <View style={styles.chipsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          contentContainerStyle={styles.chipsContent}
        >
          <Chip
            label={t("ui.favs_lbl")}
            icon={onlyFavs ? "star" : "star-outline"}
            tone="accent"
            selected={onlyFavs}
            onPress={() => setOnlyFavs(v => !v)}
          />

          <Chip
            label={t("ui.all_lbl")}
            tone="accent"
            selected={groupFilter === ALL_GROUP}
            onPress={() => setGroupFilter(ALL_GROUP)}
          />

          {groups.map(g => {
            const active = groupFilter === g;
            return (
              <Chip
                key={g}
                label={groupLabel(g)}
                tone="accent"
                selected={active}
                onPress={() => setGroupFilter(active ? ALL_GROUP : g)}
              />
            );
          })}
        </ScrollView>
      </View>

      {/* + Yeni Özel Hareket */}
      <View style={styles.customWrap}>
        {!addingCustom ? (
          <Button
            size="sm"
            variant="secondary"
            icon="add-circle-outline"
            label={t("mobile.new_custom_ex")}
            onPress={() => {
              setAddingCustom(true);
              if (query.trim()) setCustomName(query.trim());
            }}
          />
        ) : (
          <View style={styles.customForm}>
            <Input
              value={customName}
              onChangeText={setCustomName}
              placeholder={t("mobile.custom_name_ph")}
              accessibilityLabel={t("mobile.custom_name_ph")}
              style={styles.customInput}
              autoFocus
              onSubmitEditing={handleAddCustom}
            />
            <Button
              size="sm"
              variant="primary"
              label={t("html.add_btn")}
              onPress={handleAddCustom}
            />
            <IconButton
              icon="close"
              accessibilityLabel={t("app.cancel")}
              onPress={() => {
                setAddingCustom(false);
                setCustomName("");
              }}
            />
          </View>
        )}
      </View>

      {/* Exercise List */}
      <FlatList
        data={filtered}
        keyExtractor={item => item.name}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: space.xxl + miniBarSpace },
        ]}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <AppText variant="muted">{t("mobile.no_match")}</AppText>
          </View>
        }
        renderItem={renderItem}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    elevation: 24,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    borderBottomWidth: 1,
  },
  title: { fontSize: fontSize.xl, lineHeight: 24 },
  searchWrap: { paddingHorizontal: space.lg, paddingTop: space.md },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingLeft: space.md,
    paddingRight: space.xs,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: fontSize.input,
    paddingVertical: space.sm,
  },
  matchInfo: {
    fontSize: fontSize.caption,
    marginTop: space.xs,
    marginLeft: 2,
  },
  chipsWrap: { marginTop: space.md },
  chipsContent: { paddingHorizontal: space.lg, gap: space.sm },
  customWrap: { paddingHorizontal: space.lg, marginTop: space.md },
  customForm: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  customInput: { flex: 1 },
  listContent: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: TOUCH,
    paddingVertical: space.md,
    paddingLeft: space.xs,
    borderBottomWidth: 1,
    gap: space.sm,
  },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowName: {
    fontFamily: fonts.semi,
    fontSize: fontSize.body,
    lineHeight: 22,
  },
  rowSub: {
    fontFamily: fonts.body,
    fontSize: fontSize.small,
    lineHeight: 18,
  },
  favBtn: {
    width: TOUCH,
    height: TOUCH,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyWrap: { paddingVertical: space.xxl, alignItems: "center" },
});
