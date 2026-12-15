import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifySecurity } from "../src/nm/classify";
import { groupNetworks, parseWifiTerse, splitTerse } from "../src/nm/parse";
import { buildProfile, draftForNetwork, emptyDraft } from "../src/nm/profile";

const SCAN = `
 :E6\\:ED\\:2E\\:60\\:92\\:EA:CAP_P9:11:130 Mbit/s:92:WPA2 WPA3
*:E6\\:12\\:D1\\:60\\:92\\:EA:CAP_P9:161:1170 Mbit/s:75:WPA2 WPA3
 :04\\:5F\\:B9\\:2F\\:9F\\:20:eduroam:1:260 Mbit/s:74:WPA2 802.1X
 :04\\:5F\\:B9\\:2F\\:9F\\:21:UniversityOfWaterloo:1:260 Mbit/s:74:
 :04\\:5F\\:B9\\:2F\\:9C\\:20:eduroam:1:260 Mbit/s:52:WPA2 802.1X
`;

describe("nmcli terse scan", () => {
  it("unescapes BSSIDs and keeps rates intact", () => {
    const fields = splitTerse("*:E6\\:12\\:D1\\:60\\:92\\:EA:CAP_P9:161:1170 Mbit/s:75:WPA2 WPA3");
    assert.deepEqual(fields, ["*", "E6:12:D1:60:92:EA", "CAP_P9", "161", "1170 Mbit/s", "75", "WPA2 WPA3"]);
  });

  it("groups access points by name and keeps the connected one first", () => {
    const grouped = groupNetworks(parseWifiTerse(SCAN));
    assert.equal(grouped[0]?.ssid, "CAP_P9");
    assert.equal(grouped[0]?.inUse, true);
    assert.equal(grouped[0]?.signal, 92);
    assert.equal(grouped[0]?.accessPoints, 2);
    assert.equal(grouped[0]?.kind, "wpa-psk");

    const eduroam = grouped.find((network) => network.ssid === "eduroam");
    assert.equal(eduroam?.kind, "wpa-eap");
    assert.equal(eduroam?.accessPoints, 2);
    assert.equal(eduroam?.signal, 74);

    const open = grouped.find((network) => network.ssid === "UniversityOfWaterloo");
    assert.equal(open?.kind, "open");
  });
});

describe("security labels", () => {
  it("classifies the strings NetworkManager prints", () => {
    assert.equal(classifySecurity(""), "open");
    assert.equal(classifySecurity("WPA2"), "wpa-psk");
    assert.equal(classifySecurity("WPA2 WPA3"), "wpa-psk");
    assert.equal(classifySecurity("WPA3"), "sae");
    assert.equal(classifySecurity("WPA2 802.1X"), "wpa-eap");
    assert.equal(classifySecurity("OWE"), "owe");
    assert.equal(classifySecurity("WEP"), "wep");
  });
});

describe("profile builder", () => {
  it("builds a keyring WPA profile without putting the password in the settings", () => {
    const built = buildProfile({
      ...draftForNetwork("CAP_P9", "wpa-psk"),
      uuid: "00000000-0000-4000-8000-000000000001",
      password: "correct horse",
    });
    assert.equal(built.ok, true);
    if (!built.ok) return;
    assert.equal(built.built.profile.security, "wpa-psk");
    assert.equal(built.built.profile.secretFlags, 1);
    assert.equal(built.built.secrets.psk, "correct horse");
    assert.equal(JSON.stringify(built.built.profile).includes("correct horse"), false);
  });

  it("stores the password in NetworkManager when connecting before login", () => {
    const built = buildProfile({
      ...emptyDraft({ ssid: "Home", id: "Home", security: "wpa-psk", password: "secret", saveBeforeLogin: true }),
    });
    assert.equal(built.ok, true);
    if (!built.ok) return;
    assert.equal(built.built.profile.secretFlags, 0);
  });

  it("builds an eduroam PEAP profile", () => {
    const built = buildProfile({
      ...draftForNetwork("eduroam", "wpa-eap"),
      uuid: "00000000-0000-4000-8000-000000000002",
      identity: "me@uwaterloo.ca",
      anonymousIdentity: "anonymous@uwaterloo.ca",
      password: "campus",
      domainSuffixMatch: "uwaterloo.ca",
      systemCaCerts: true,
    });
    assert.equal(built.ok, true);
    if (!built.ok) return;
    assert.equal(built.built.profile.security, "wpa-eap");
    assert.equal(built.built.profile.eap, "peap");
    assert.equal(built.built.profile.phase2Auth, "mschapv2");
    assert.equal(built.built.profile.identity, "me@uwaterloo.ca");
    assert.equal(built.built.profile.anonymousIdentity, "anonymous@uwaterloo.ca");
    assert.equal(built.built.profile.domainSuffixMatch, "uwaterloo.ca");
    assert.equal(built.built.profile.systemCaCerts, true);
    assert.equal(built.built.profile.secretFlags, 1);
    assert.equal(built.built.secrets.password, "campus");
  });

  it("keeps a saved password when the field is left blank", () => {
    const built = buildProfile({
      ...draftForNetwork("CAP_P9", "wpa-psk"),
      uuid: "00000000-0000-4000-8000-000000000003",
      password: "",
      passwordOptional: true,
      originalSaveBeforeLogin: false,
      saveBeforeLogin: false,
    });
    assert.equal(built.ok, true);
    if (!built.ok) return;
    assert.equal(built.built.secrets.psk, undefined);
  });

  it("asks for the password again when storage changes", () => {
    const built = buildProfile({
      ...draftForNetwork("CAP_P9", "wpa-psk"),
      uuid: "00000000-0000-4000-8000-000000000004",
      password: "",
      passwordOptional: true,
      originalSaveBeforeLogin: false,
      saveBeforeLogin: true,
    });
    assert.equal(built.ok, false);
  });

  it("requires a username for enterprise networks", () => {
    const built = buildProfile({
      ...draftForNetwork("eduroam", "wpa-eap"),
      password: "campus",
    });
    assert.equal(built.ok, false);
    if (built.ok) return;
    assert.match(built.error, /Username/);
  });

  it("rejects a bad manual address", () => {
    const built = buildProfile({
      ...draftForNetwork("Lab", "open"),
      ipv4Method: "manual",
      ipv4Address: "10.0.0",
      ipv4Prefix: "24",
    });
    assert.equal(built.ok, false);
  });
});
