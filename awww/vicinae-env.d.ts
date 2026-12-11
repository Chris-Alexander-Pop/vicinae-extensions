/// <reference types="@vicinae/api">

/*
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 */

type ExtensionPreferences = {
  /** Wallpaper directories - Colon- or comma-separated paths (~ expanded). Default: ~/Pictures/Wallpapers:~/Pictures */
	"wallpaperDirs": string;

	/** Scan recursively - Walk wallpaper directories recursively when listing images */
	"recursive": boolean;

	/** Transition - awww img --transition-type */
	"transition": "simple" | "fade" | "left" | "right" | "top" | "bottom" | "wipe" | "wave" | "grow" | "center" | "any" | "random" | "none";

	/** Resize - How awww fits the image to the output */
	"resize": "crop" | "fit" | "stretch" | "no";

	/** Close on set - Applies to Wallpapers and Random Wallpaper */
	"closeOnSet": boolean;
}

declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Command: Wallpapers */
	export type Wallpapers = ExtensionPreferences & {
		
	}

	/** Command: Random Wallpaper */
	export type Random = ExtensionPreferences & {
		
	}
}

declare namespace Arguments {
  /** Command: Wallpapers */
	export type Wallpapers = {
		
	}

	/** Command: Random Wallpaper */
	export type Random = {
		
	}
}