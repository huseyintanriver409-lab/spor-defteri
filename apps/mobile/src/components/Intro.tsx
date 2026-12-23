/* Açılış: sistem açılış ekranındaki (kırmızı zemin, dambıl) görüntüden hiç kopmadan devam eder. Dambıl yataya
   döner, bir tekrar yapar, altından ad çıkar; sonra perdeyi kaldırıp uygulamayı açar. Hareketin tamamı arayüz
   iş parçacığında yürür: altta ilk ekran kurulurken takılmaz. Dokununca geçilir. */
import React, { useEffect, useRef, useState } from "react";
import { Dimensions, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing, useAnimatedReaction, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import * as Haptics from "expo-haptics";
import * as SplashScreen from "expo-splash-screen";
import { fonts } from "../theme";

// app.config.ts içindeki expo-splash-screen ayarıyla aynı olmalı, yoksa geçişte dambıl sıçrar
const RED = "#D7263D", LOGO = 240;
const SHADE = "#7E1424", INK = "#FFFFFF";
// yatay dambılın yarı yüksekliği; ad bunun altından çıkar
const PLATE = 46, NAME_H = 56;
const DIP = 14, TOP = -34;
const START_LIMIT_MS = 1500;

const { width: W, height: H } = Dimensions.get("screen");
const TRAVEL = H + W * 0.4;

// Zaman çizgisi (ms): dön ve çök, kaldır, adı göster, dur; sonra perde
const TURN = 380, LIFT = 420, NAME_AT = TURN + 60, REP = TURN + LIFT, HOLD = 340;
const LOAD = 130, SWEEP = 560, LAG = 80, RAISE = LOAD + SWEEP + LAG;
// İlk ekran kurulurken arayüz takılır: bu kadar akıcı kare görülünce (en geç WAIT_MS sonra) başlar
const SMOOTH_FRAMES = 5, SMOOTH_MS = 24, WAIT_MS = 900;

function part(clock: number, from: number, length: number) {
  "worklet";
  return Math.min(1, Math.max(0, (clock - from) / length));
}
const inOut = (t: number) => {
  "worklet";
  return t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;
};
const out = (t: number) => {
  "worklet";
  return 1 - (1 - t) ** 4;
};
// Yüklenip kaldırma: önce azıcık çöker, sonra yukarı süpürür
const heave = (clock: number) => {
  "worklet";
  const load = inOut(part(clock, 0, LOAD)), up = inOut(part(clock, LOAD, SWEEP));
  return -TRAVEL * up + 16 * load * (1 - up);
};
const linear = (duration: number) => {
  "worklet";
  return { duration, easing: Easing.linear };
};

// tekrar tepede kilitlenince
const tick = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

export function Intro({ ready, short, onDone }: {
  // uygulama verisi hazır; o ana dek sistem açılış ekranı durur
  ready: boolean;
  // süren antrenman: tekrar atlanır, perde hemen kalkar
  short: boolean;
  onDone: () => void;
}) {
  const still = useReducedMotion();
  const [loaded, setLoaded] = useState(false);
  const started = useRef(false);
  // rep: tekrar, raise: perde (ms); fade: hareket azaltılmışsa
  const rep = useSharedValue(0), raise = useSharedValue(0), fade = useSharedValue(1);
  const armed = useSharedValue(false), go = useSharedValue(false), lifted = useSharedValue(false);
  const smooth = useSharedValue(0), waited = useSharedValue(0);

  // Görüntü yüklenemezse de açılış ekranı takılı kalmaz
  useEffect(() => {
    const timer = setTimeout(() => setLoaded(true), START_LIMIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!loaded || !ready || started.current) return;
    started.current = true;
    SplashScreen.hide();
    armed.value = true;
  }, [loaded, ready, armed]);

  useFrameCallback(({ timeSincePreviousFrame }) => {
    if (!armed.value || go.value) return;
    const ms = timeSincePreviousFrame ?? 0;
    waited.value += ms;
    smooth.value = ms <= SMOOTH_MS ? smooth.value + 1 : 0;
    if (smooth.value >= SMOOTH_FRAMES || waited.value >= WAIT_MS) go.value = true;
  });

  useAnimatedReaction(() => go.value, (now, before) => {
    if (!now || before) return;
    if (short || still) {
      lifted.value = true;
      return;
    }
    rep.value = withTiming(REP + HOLD, linear(REP + HOLD), end => {
      "worklet";
      if (end) lifted.value = true;
    });
  });

  // dambıl gözle görülür biçimde durduğu an
  useAnimatedReaction(() => rep.value > REP - 160, (now, before) => {
    if (now && !before) scheduleOnRN(tick);
  });

  useAnimatedReaction(() => lifted.value, (now, before) => {
    if (!now || before) return;
    const done = (end?: boolean) => {
      "worklet";
      if (end) scheduleOnRN(onDone);
    };
    if (still) fade.value = withTiming(0, { duration: 220 }, done);
    else raise.value = withTiming(RAISE, linear(RAISE), done);
  });

  const root = useAnimatedStyle(() => ({ opacity: fade.value }));
  const front = useAnimatedStyle(() => ({ transform: [{ translateY: heave(raise.value) }, { rotate: "-8deg" }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ translateY: heave(raise.value - LAG) }, { rotate: "-8deg" }] }));
  const content = useAnimatedStyle(() => ({ transform: [{
    translateY: heave(raise.value) + DIP * inOut(part(rep.value, 0, TURN)) + (TOP - DIP) * out(part(rep.value, TURN, LIFT)),
  }] }));
  const bar = useAnimatedStyle(() => ({ transform: [{ rotate: inOut(part(rep.value, 0, TURN)) * 45 + "deg" }] }));
  const word = useAnimatedStyle(() => ({ transform: [{ translateY: (out(part(rep.value, NAME_AT, REP - NAME_AT)) - 1) * NAME_H }] }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, root]} accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.curtain, { backgroundColor: SHADE }, back]} />
      <Animated.View style={[styles.curtain, { backgroundColor: RED }, front]} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, content]}>
        <Animated.Image source={require("../../assets/splash.png")} fadeDuration={0} style={[styles.logo, bar]}
          onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
        <View style={styles.name}>
          <Animated.Text allowFontScaling={false} numberOfLines={1} style={[styles.word, word]}>RepTrack</Animated.Text>
        </View>
      </Animated.View>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => { lifted.value = true; }} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 10, elevation: 10, overflow: "hidden" },
  // eğik alt kenar ekranı her köşede örtsün diye taşar
  curtain: { position: "absolute", left: -W * 0.25, width: W * 1.5, top: -W * 0.25, height: H + W * 0.5 },
  center: { alignItems: "center", justifyContent: "center" },
  logo: { width: LOGO, height: LOGO },
  name: {
    position: "absolute", top: "50%", marginTop: PLATE + 10, height: NAME_H, left: 0, right: 0,
    overflow: "hidden", alignItems: "center",
  },
  word: { color: INK, fontFamily: fonts.display, fontSize: 42, lineHeight: NAME_H },
});
