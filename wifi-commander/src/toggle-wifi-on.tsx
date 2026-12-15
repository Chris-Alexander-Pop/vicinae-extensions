import { showToast, Toast } from "@vicinae/api";
import { setWifiEnabled } from "./nm/client";

export default async function ToggleWifiOn() {
  try {
    await setWifiEnabled(true);
    await showToast({ style: Toast.Style.Success, title: "Wi-Fi on" });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not turn Wi-Fi on",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
