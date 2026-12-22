import { Alert, type AlertButton } from "react-native";

/** Alert.alert gibi; Android'de geri tuşu ve dışına dokunma da pencereyi kapatır (vazgeçme sayılır). */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  Alert.alert(title, message, buttons, { cancelable: true });
}
