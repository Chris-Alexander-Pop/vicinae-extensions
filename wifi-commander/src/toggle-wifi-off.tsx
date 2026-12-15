import { showToast, Toast } from "@vicinae/api";
import { setWifiEnabled } from "./nm/client";

export default async function ToggleWifiOff() {
  try {
    await setWifiEnabled(false);
    await showToast({ style: Toast.Style.Success, title: "Wi-Fi off" });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not turn Wi-Fi off",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
