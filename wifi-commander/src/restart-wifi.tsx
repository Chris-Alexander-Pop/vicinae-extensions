import { showToast, Toast } from "@vicinae/api";
import { restartWifiRadio } from "./nm/client";

export default async function RestartWifi() {
  await showToast({ style: Toast.Style.Animated, title: "Restarting Wi-Fi…" });
  try {
    await restartWifiRadio();
    await showToast({ style: Toast.Style.Success, title: "Wi-Fi restarted" });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not restart Wi-Fi",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
