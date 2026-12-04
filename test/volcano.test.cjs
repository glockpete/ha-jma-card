"use strict";
// The volcano sensor of ha-jma 0.8.0+: its notice line, the 火山 list in the warnings section, and an absent sensor.
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("./harness.cjs");
const F = require("./fixtures.cjs");

const BASE = "weather.jma_chiyoda";
const VID = "sensor.jma_chiyoda_volcano";
const { volcanoList, volcanoNotices, volcanoGrade, volcanoLevel } = H.helpers;
test.afterEach(() => H.cleanup());

test("volcanoList: highest level first, unusable entries left out", () => {
  const st = F.mk(VID, "3", { volcanoes: [
    { name_ja: "A", level: 1 }, { name_ja: "B", level: 3 }, { name_ja: "C", level: null }, { level: 2 }, "x", null,
    { name_en: "D", level: 3 },
  ] });
  assert.deepEqual(volcanoList(st).map((v) => v.name_ja || v.name_en), ["B", "D", "A"]);
  assert.deepEqual(volcanoList(F.mk(VID, "unavailable")), []);
  assert.deepEqual(volcanoList(undefined), []);
  assert.equal(volcanoLevel({ level: "6" }), null);
});

test("volcanoGrade: Level N for 噴火警戒レベル volcanoes, JMA's grade for the others", () => {
  assert.equal(volcanoGrade({ level: 3, level_system: true, kind_en: "Level 3 (Restriction on proximity to the volcano)" }), "Level 3");
  assert.equal(volcanoGrade({ level: 2, level_system: false, kind_en: "Caution advised around the crater" }), "Caution advised around the crater");
  assert.equal(volcanoGrade({ level: 2 }), "Level 2 (ha-jma scale)");
});

test("volcanoNotices: one line for the highest volcano at 2+, accent from 3, the rest counted", () => {
  const n = volcanoNotices(F.EXTRA.volcano);
  assert.equal(n.length, 1);
  assert.equal(n[0].kind, "volcano");
  assert.equal(n[0].mark, "accent");
  assert.match(n[0].parts.map((p) => p.text).join(" "), /テスト山.*Testyama.*Level 3/);
  assert.equal(n[0].detail, "+1 more");
  const two = F.mk(VID, "2", { volcanoes: [{ name_ja: "見本岳", level: 2, kind_en: "Caution advised around the crater" }] });
  assert.equal(volcanoNotices(two)[0].mark, "muted");
  assert.deepEqual(volcanoNotices(F.mk(VID, "1", { volcanoes: [{ name_ja: "静山", level: 1 }] })), []);
  assert.deepEqual(volcanoNotices(F.mk(VID, "0", { volcanoes: [] })), []);
  assert.deepEqual(volcanoNotices(undefined), [], "no sensor (ha-jma before 0.8.0): nothing");
  assert.equal(volcanoNotices(F.mk(VID, "unavailable"))[0].kind, "volcanounav", "a silent feed never reads as no volcano");
});

test("compact: the notice line, and the 警報 tab's 火山 list from level 2", () => {
  const card = H.mount({ entity: BASE }, F.makeHass({ states: { [VID]: F.EXTRA.volcano } }));
  assert.match(H.text(H.q(card, ".notices")), /テスト山/);
  assert.ok(H.q(card, ".note.k-volcano.accent"));
  H.q(card, ".toggle").click();
  assert.equal(H.q(card, ".warnings").hidden, false, "the warnings section shows for a volcano at 2+ with no warning in force");
  const rows = H.qa(card, ".volc .wrow").map(H.text);
  assert.equal(rows.length, 2, "level 1 is left out in compact");
  assert.match(rows[0], /テスト山 ?Testyama · Level 3 · 42 km/);
  assert.match(rows[1], /見本岳 ?Mihondake · Caution advised around the crater/);
});

test("full: every volcano listed, links only to JMA", () => {
  const card = H.mount({ entity: BASE, mode: "full" }, F.makeHass({ states: { [VID]: F.EXTRA.volcano } }));
  const rows = H.qa(card, ".volc .wrow");
  assert.equal(rows.length, 3);
  assert.equal(rows[0].querySelector("a.wname").getAttribute("href"), "https://www.jma.go.jp/bosai/map.html#contents=volcano");
  assert.equal(rows[1].querySelector("a"), null, "a link that is not JMA's is not drawn");
  assert.match(H.text(rows[2]), /静山 ?Shizuyama · Level 1 · 12 km/);
});

test("no volcano sensor: no line, no list; an unavailable one says so", () => {
  const hass = F.makeHass();
  delete hass.entities[VID];
  const none = H.mount({ entity: BASE, mode: "full" }, hass);
  assert.equal(H.q(none, ".volc").hidden, true);
  assert.doesNotMatch(H.text(H.q(none, ".notices")) || "", /volcano/i);
  const gone = H.mount({ entity: BASE, mode: "full" }, F.makeHass({ states: { [VID]: F.mk(VID, "unavailable") } }));
  assert.match(H.text(H.q(gone, ".notices")), /Couldn't reach the volcano feed/);
  assert.match(H.text(H.q(gone, ".volc")), /Couldn't reach the volcano feed/);
  const calm = H.mount({ entity: BASE }, F.makeHass({ states: { [VID]: F.mk(VID, "0", { count: 0, volcanoes: [] }) } }));
  H.q(calm, ".toggle").click();
  assert.equal(H.q(calm, ".warnings").hidden, true, "compact: nothing in force, no section");
});

test("feed problem names the volcano feed; the WBGT tile names its point", () => {
  const feed = F.mk("binary_sensor.jma_chiyoda_feed_problem", "on", { volcano: { problem: true, since: F.iso(), reason: "x" },
    warnings: { problem: false } });
  const card = H.mount({ entity: BASE }, F.makeHass({ states: { "binary_sensor.jma_chiyoda_feed_problem": feed } }));
  assert.match(H.text(H.q(card, ".notices")), /Feed problem 噴火警報 volcano/);
  const wb = F.mk("sensor.jma_chiyoda_wbgt", "27.5", { season: true, station: 44132, station_name: "東京", station_km: 1.2 });
  const full = H.mount({ entity: BASE, mode: "full" }, F.makeHass({ states: { "sensor.jma_chiyoda_wbgt": wb } }));
  const tile = H.qa(full, ".tiles > .tile.wbgt")[0];
  assert.ok(tile);
  assert.equal(tile.title, "環境省 WBGT point: 東京 (1 km)");
});
