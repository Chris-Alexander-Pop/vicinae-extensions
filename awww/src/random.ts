import { basename } from "node:path";
import {
  closeMainWindow,
  showHUD,
  showToast,
  Toast,
} from "@vicinae/api";
import {
  errMessage,
  normalizeResize,
  normalizeTransition,
  pickRandom,
  prefBool,
  setImage,
} from "./awww";
import { getPrefs, listWallpapers, wallpaperRoots } from "./library";

export default async function RandomWallpaperCommand() {
  const prefs = getPrefs();
  try {
    const walls = await listWallpapers();
    const pick = pickRandom(walls);
    if (!pick) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No wallpapers found",
        message: wallpaperRoots().join(", "),
      });
      return;
    }

    await setImage({
      path: pick.path,
      transition: normalizeTransition(prefs.transition),
      resize: normalizeResize(prefs.resize),
    });

    await showHUD(`Wallpaper · ${basename(pick.path)}`);
    if (prefBool(prefs.closeOnSet, true)) {
      await closeMainWindow();
    }
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Random wallpaper failed",
      message: errMessage(err),
    });
  }
}
