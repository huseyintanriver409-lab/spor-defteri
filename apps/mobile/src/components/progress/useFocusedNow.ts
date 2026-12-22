import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

function readNow(precision: "day" | "time") {
  return precision === "day" ? new Date().setHours(0, 0, 0, 0) : Date.now();
}

export function useFocusedNow(precision: "day" | "time" = "time") {
  const [now, setNow] = useState(() => readNow(precision));
  useFocusEffect(useCallback(() => {
    const next = readNow(precision);
    setNow(previous => precision === "time" && Math.abs(next - previous) < 1000 ? previous : next);
    const listener = AppState.addEventListener("change", status => {
      if (status === "active") setNow(readNow(precision));
    });
    return () => listener.remove();
  }, [precision]));
  return now;
}
