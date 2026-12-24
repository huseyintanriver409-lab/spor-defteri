import React, { useEffect, useRef } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "@spor-defteri/core/i18n";
import { usePalette } from "../../store/AppStoreContext";
import { AppText, Button, Chip, IconButton } from "../ui";

export function Choices<T extends string>({ items, value, label, choose }: {
  items: readonly T[]; value: T; label: (id: T) => string; choose: (id: T) => void;
}) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const positions = useRef(new Map<string, number>());
  function reveal() {
    scroll.current?.scrollTo({ x: Math.max(0, (positions.current.get(value) ?? 0) - 24), animated: false });
  }
  useEffect(reveal, [value]);
  return <ScrollView horizontal ref={scroll} showsHorizontalScrollIndicator={false}
    style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }} onContentSizeChange={reveal}>
    {items.map(id => <View key={id} onLayout={e => {
      positions.current.set(id, e.nativeEvent.layout.x);
      if (id === value) reveal();
    }}>
      <Chip label={label(id)} tone="accent" selected={value === id} onPress={() => choose(id)} />
    </View>)}
  </ScrollView>;
}

export function Empty() {
  const router = useRouter();
  return <Button label={t("html.nav_home")} icon="home-outline" onPress={() => router.navigate("/")} />;
}

export function Stats({ values }: { values: [string, string][] }) {
  const palette = usePalette();
  return <View style={[styles.stats, { borderColor: palette.border }]}>
    {values.map(([label, value]) => <View key={label} style={values.length === 4 ? styles.half : styles.cell}>
      <AppText variant="title" adjustsFontSizeToFit numberOfLines={1}>{value}</AppText>
      <AppText variant="eyebrow">{label}</AppText>
    </View>)}
  </View>;
}

export function Sheet({ title, close, children }: React.PropsWithChildren<{ title: string; close: () => void }>) {
  const palette = usePalette(), insets = useSafeAreaInsets();
  return <Modal transparent visible animationType="slide" onRequestClose={close}>
    <KeyboardAvoidingView behavior="padding"
      style={{ flex: 1, justifyContent: "flex-end", backgroundColor: palette.overlay }}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel={t("bodymap.close")} />
      <View style={{ maxHeight: "84%", backgroundColor: palette.card, paddingHorizontal: 16,
        paddingTop: 8, paddingBottom: Math.max(16, insets.bottom), gap: 10 }}>
        <View style={styles.row}>
          <AppText variant="title" style={{ flex: 1 }}>{title}</AppText>
          <IconButton icon="close" accessibilityLabel={t("bodymap.close")} onPress={close} />
        </View>
        {children}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  cell: { flex: 1, minWidth: 76 },
  half: { flexGrow: 1, flexBasis: "45%" },
  stats: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 12, paddingVertical: 12,
    borderTopWidth: 1, borderBottomWidth: 1 },
});
