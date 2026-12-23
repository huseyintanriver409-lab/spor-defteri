/* Senkron motorunun React bağlantısı. Bağlam değeri sabittir; durum yalnız useCloudStatus
   kullananları yeniden çizer. */
import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { File, Paths } from "expo-file-system";
import { t } from "@spor-defteri/core/i18n";
import { showAlert } from "../components/showAlert";
import { mmkv } from "../storage/mmkv";
import { useAppStore, useStoreBridge } from "../store/AppStoreContext";
import { createBackupWriter } from "./backup";
import { createSyncEngine, type StoreBridge } from "./engine";
import { googleAuth } from "./googleNative";
import { confirmWith, createCloudRuntime, type CloudRuntime } from "./runtime";
import { timedFetch } from "./timedFetch";

const createRuntime = (store: StoreBridge) => createCloudRuntime(createSyncEngine({
  store,
  auth: googleAuth(),
  storage: {
    get: key => mmkv.getString(key) ?? null,
    set: (key, value) => mmkv.set(key, value),
  },
  backup: createBackupWriter(name => new File(Paths.document, name)),
  confirm: question => confirmWith(showAlert, t("cloud.sheet_title"))(question),
  fetch: timedFetch((input, init) => fetch(input, init)),
}), AppState);

const CloudContext = createContext<CloudRuntime | null>(null);

export function CloudProvider({ children }: { children: React.ReactNode }) {
  const bridge = useStoreBridge();
  const { ready, state } = useAppStore();
  const [runtime] = useState(() => createRuntime(bridge));

  useEffect(() => runtime.attach(), [runtime]);
  useEffect(() => runtime.update(ready, state), [runtime, ready, state]);

  return <CloudContext.Provider value={runtime}>{children}</CloudContext.Provider>;
}

export function useCloud(): CloudRuntime {
  const ctx = useContext(CloudContext);
  if (!ctx) {
    throw new Error("useCloud must be used inside CloudProvider");
  }
  return ctx;
}

export function useCloudStatus() {
  const runtime = useCloud();
  return useSyncExternalStore(runtime.subscribe, runtime.getStatus);
}
