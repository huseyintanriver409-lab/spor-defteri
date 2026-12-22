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
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LIB, groupLabel } from "@spor-defteri/core/library";
import { useAppStore } from "../store/AppStoreContext";
import {
  ALL_GROUP,
  filterExercises,
  prepareExerciseOptions,
  type ExerciseOption,
} from "../store/exerciseSearch";

export interface ExercisePickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (exerciseName: string) => void;
  selected?: string;
  topInset?: boolean;
}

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
  const isTr = lang === "tr";

  const [query, setQuery] = useState("");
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

  const toggleFav = (name: string) => {
    updateState(draft => {
      const list = Array.isArray(draft.favs) ? [...draft.favs] : [];
      const idx = list.indexOf(name);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(name);
      draft.favs = list;
    });
  };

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

  const handlePick = (name: string) => {
    setQuery("");
    onSelect(name);
    onClose();
  };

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

  // Sekme içinde MiniLiveBar örtünün üstünde kalır; son satır altından çıkabilsin.
  const miniBarSpace = !topInset && state.live ? 64 : 0;

  return (
    <View
      style={[
        styles.overlay,
        {
          backgroundColor: palette.bg,
          paddingTop: topInset ? insets.top : 8,
          paddingBottom: topInset ? insets.bottom : 0,
        },
      ]}
    >
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: palette.border }]}>
          <Text style={[styles.title, { color: palette.text }]}>
            {isTr ? "Hareket Seç" : "Select Exercise"}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={palette.text} />
          </Pressable>
        </View>

        {/* Search Input */}
        <View style={styles.searchWrap}>
          <View
            style={[
              styles.searchBox,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Ionicons name="search" size={18} color={palette.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={e => {
                const txt = e.nativeEvent?.text;
                if (typeof txt === "string") setQuery(txt);
              }}
              editable={true}
              placeholder={isTr ? "Hareket veya kas grubu ara..." : "Search exercise or muscle..."}
              placeholderTextColor={palette.textMuted}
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
              <Pressable onPress={() => setQuery("")} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={palette.textMuted} />
              </Pressable>
            )}
          </View>
          {hasQuery && (
            <Text style={[styles.matchInfo, { color: palette.textMuted }]}>
              {isTr
                ? `${filtered.length} sonuç${groupFilter !== ALL_GROUP || onlyFavs ? " (tüm hareketlerde)" : ""}`
                : `${filtered.length} results${groupFilter !== ALL_GROUP || onlyFavs ? " (all exercises)" : ""}`}
            </Text>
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
            <Pressable
              onPress={() => setOnlyFavs(v => !v)}
              style={[
                styles.chip,
                {
                  backgroundColor: onlyFavs ? palette.warning : palette.chipBg,
                  borderColor: onlyFavs ? palette.warning : palette.border,
                },
              ]}
            >
              <Ionicons
                name={onlyFavs ? "star" : "star-outline"}
                size={14}
                color={onlyFavs ? "#FFFFFF" : palette.warning}
              />
              <Text
                style={[
                  styles.chipText,
                  { color: onlyFavs ? "#FFFFFF" : palette.text },
                ]}
              >
                {isTr ? "Favoriler" : "Favorites"}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setGroupFilter(ALL_GROUP)}
              style={[
                styles.chip,
                {
                  backgroundColor:
                    groupFilter === ALL_GROUP ? palette.primary : palette.chipBg,
                  borderColor:
                    groupFilter === ALL_GROUP ? palette.primary : palette.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  {
                    color:
                      groupFilter === ALL_GROUP ? palette.primaryText : palette.text,
                  },
                ]}
              >
                {isTr ? "Tümü" : "All"}
              </Text>
            </Pressable>

            {groups.map(g => {
              const active = groupFilter === g;
              return (
                <Pressable
                  key={g}
                  onPress={() => setGroupFilter(active ? ALL_GROUP : g)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? palette.primary : palette.chipBg,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? palette.primaryText : palette.text },
                    ]}
                  >
                    {groupLabel(g)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* + Yeni Özel Hareket */}
        <View style={styles.customWrap}>
          {!addingCustom ? (
            <Pressable
              onPress={() => {
                setAddingCustom(true);
                if (query.trim()) setCustomName(query.trim());
              }}
              style={[
                styles.addCustomBtn,
                { backgroundColor: palette.cardAlt, borderColor: palette.border },
              ]}
            >
              <Ionicons name="add-circle-outline" size={18} color={palette.primary} />
              <Text style={[styles.addCustomText, { color: palette.primary }]}>
                {isTr ? "+ Yeni Özel Hareket" : "+ New Custom Exercise"}
              </Text>
            </Pressable>
          ) : (
            <View
              style={[
                styles.customForm,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <TextInput
                value={customName}
                onChangeText={setCustomName}
                placeholder={isTr ? "Özel hareket adı..." : "Custom exercise name..."}
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.customInput,
                  { color: palette.text, borderColor: palette.border },
                ]}
                autoFocus
                onSubmitEditing={handleAddCustom}
              />
              <Pressable
                onPress={handleAddCustom}
                style={[styles.customSaveBtn, { backgroundColor: palette.primary }]}
              >
                <Text style={[styles.customSaveText, { color: palette.primaryText }]}>
                  {isTr ? "Ekle" : "Add"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setAddingCustom(false);
                  setCustomName("");
                }}
                style={[styles.customCancelBtn, { backgroundColor: palette.chipBg }]}
              >
                <Ionicons name="close" size={18} color={palette.textMuted} />
              </Pressable>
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
            { paddingBottom: 32 + miniBarSpace },
          ]}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyText, { color: palette.textMuted }]}>
                {isTr ? "Eşleşen hareket bulunamadı." : "No matching exercises found."}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isSelected = selected === item.name;
            return (
              <Pressable
                onPress={() => handlePick(item.name)}
                style={[
                  styles.row,
                  {
                    backgroundColor: isSelected ? palette.cardAlt : palette.card,
                    borderColor: isSelected ? palette.primary : palette.border,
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
                  <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                    {groupLabel(item.group)}
                    {item.isCustom ? (isTr ? " · Özel" : " · Custom") : ""}
                  </Text>
                </View>

                <Pressable
                  onPress={() => toggleFav(item.name)}
                  hitSlop={10}
                  style={styles.favBtn}
                >
                  <Ionicons
                    name={item.isFav ? "star" : "star-outline"}
                    size={20}
                    color={item.isFav ? palette.warning : palette.textMuted}
                  />
                </Pressable>
              </Pressable>
            );
          }}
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
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: "700" },
  closeBtn: { padding: 4 },
  searchWrap: { paddingHorizontal: 16, paddingTop: 12 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  matchInfo: { fontSize: 12, fontWeight: "600", marginTop: 6, marginLeft: 2 },
  chipsWrap: { marginTop: 10 },
  chipsContent: { paddingHorizontal: 16, gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  chipText: { fontSize: 13, fontWeight: "600" },
  customWrap: { paddingHorizontal: 16, marginTop: 10 },
  addCustomBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  addCustomText: { fontSize: 14, fontWeight: "600" },
  customForm: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  customInput: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  customSaveBtn: {
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  customSaveText: { fontSize: 14, fontWeight: "700" },
  customCancelBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: { padding: 16, gap: 8, paddingBottom: 32 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 10,
  },
  rowMain: { flex: 1, gap: 2 },
  rowName: { fontSize: 15, fontWeight: "600" },
  rowSub: { fontSize: 12 },
  favBtn: { padding: 4 },
  emptyWrap: { paddingVertical: 32, alignItems: "center" },
  emptyText: { fontSize: 14 },
});
