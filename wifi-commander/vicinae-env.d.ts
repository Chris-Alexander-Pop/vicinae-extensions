/// <reference types="@vicinae/api">

/*
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 */

type ExtensionPreferences = {
  
}

declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Command: Wi-Fi */
	export type ScanWifi = ExtensionPreferences & {
		
	}

	/** Command: Saved Wi-Fi */
	export type ManageSavedNetworks = ExtensionPreferences & {
		
	}

	/** Command: Turn Wi-Fi On */
	export type ToggleWifiOn = ExtensionPreferences & {
		
	}

	/** Command: Turn Wi-Fi Off */
	export type ToggleWifiOff = ExtensionPreferences & {
		
	}

	/** Command: Restart Wi-Fi */
	export type RestartWifi = ExtensionPreferences & {
		
	}
}

declare namespace Arguments {
  /** Command: Wi-Fi */
	export type ScanWifi = {
		
	}

	/** Command: Saved Wi-Fi */
	export type ManageSavedNetworks = {
		
	}

	/** Command: Turn Wi-Fi On */
	export type ToggleWifiOn = {
		
	}

	/** Command: Turn Wi-Fi Off */
	export type ToggleWifiOff = {
		
	}

	/** Command: Restart Wi-Fi */
	export type RestartWifi = {
		
	}
}