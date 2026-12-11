/// <reference types="@vicinae/api">

/*
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 */

type ExtensionPreferences = {
  /** Duplicate cooldown (minutes) - Close an identical notification when it shows again inside this window. 0 turns the cooldown off. Mute still silences one notification until you unmute it. */
	"duplicateCooldownMinutes": string;
}

declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Command: Toggle DND */
	export type ToggleDnd = ExtensionPreferences & {
		
	}

	/** Command: Notifications */
	export type Inbox = ExtensionPreferences & {
		
	}
}

declare namespace Arguments {
  /** Command: Toggle DND */
	export type ToggleDnd = {
		
	}

	/** Command: Notifications */
	export type Inbox = {
		
	}
}