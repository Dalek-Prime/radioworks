// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The RadioFoundry Authors
// W2WFP build (docs/spec/w2wfp.md): the key assignment slots and the build's settings keys
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CodeplugImage } from "../static/js/codeplug/image.js";
import { decodeKeys, encodeKeys, KEY_FNS, QUICK_KEYS, KEY_ROLES } from "../static/js/codeplug/records.js";
import { KEYS } from "../static/js/codeplug/kv.js";

test("keys: the editor's functions are keyassign.h's keyfn_t, in order", () => {
	const h = readFileSync(new URL("../../core/input/keyassign.h", import.meta.url), "utf8");
	const body = h.slice(h.indexOf("typedef enum {"), h.indexOf("} keyfn_t;"));
	const names = [...body.matchAll(/^\s*(KEYFN_[A-Z_]+)/gm)].map((m) => m[1]).filter((n) => n !== "KEYFN_COUNT");
	assert.equal(names.length, KEY_FNS.length);
	const snake = (s) => s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()).toUpperCase();
	const map = { talkTarget: "TALK_TARGET", zoneUp: "ZONE_UP", zoneDown: "ZONE_DOWN", hearAll: "HEAR_ALL", monitorLatch: "MONITOR_LATCH",
		keyLock: "KEY_LOCK", callBack: "CALL_BACK", homeZone: "HOME_ZONE", copyVfo: "COPY_VFO", dualWatch: "DUAL_WATCH", ab: "AB",
		vfoToggle: "VFO_TOGGLE", toneBurst: "TONE_BURST", talkLabel: "TALK_LABEL", nightMode: "NIGHT" };
	KEY_FNS.forEach((f, i) => assert.equal(names[i], "KEYFN_" + (map[f] || snake(f)), f));
});

test("keys: a blank image reads all Default and is left alone; a change writes the marker and slots", () => {
	const img = CodeplugImage.blank();
	const before = img.bytes.slice(QUICK_KEYS, QUICK_KEYS + 20);
	const roles = decodeKeys(img.bytes);
	assert.equal(roles.length, KEY_ROLES);
	assert.ok(roles.every((r) => r.press === 0 && r.hold === 0));
	encodeKeys(roles, img.bytes);
	assert.deepEqual(img.bytes.slice(QUICK_KEYS, QUICK_KEYS + 20), before, "untouched");
	roles[0] = { press: 11, hold: 0 };	// SK1: Key lock
	roles[2] = { press: 5, hold: 6 };	// P1: Zone +, held Zone -
	encodeKeys(roles, img.bytes);
	const b = img.bytes;
	assert.equal(b[QUICK_KEYS] | (b[QUICK_KEYS + 1] << 8), 0x4B02);
	assert.deepEqual([b[QUICK_KEYS + 2], b[QUICK_KEYS + 3]], [11, 0]);
	assert.deepEqual([b[QUICK_KEYS + 6], b[QUICK_KEYS + 7]], [5, 6]);
	assert.deepEqual(decodeKeys(b).slice(0, 3), [{ press: 11, hold: 0 }, { press: 0, hold: 0 }, { press: 5, hold: 6 }]);
});

test("keys: layout 1 and retired functions read as keyassign.c does", () => {
	const b = new Uint8Array(0x10000);
	const put = (i, v) => { b[QUICK_KEYS + 2 * i] = v & 0xFF; b[QUICK_KEYS + 2 * i + 1] = v >> 8; };
	put(0, 0x4B01);
	put(1, 7); put(2, 8);	// role 0: Scan, held Emergency
	put(3, 9);		// role 1: Hear all, retired: Default
	const r = decodeKeys(b);
	assert.deepEqual(r[0], { press: 7, hold: 8 });
	assert.deepEqual(r[1], { press: 0, hold: 0 });
	put(0, 0x1234);	// no marker: another firmware's slots
	assert.ok(decodeKeys(b).every((x) => x.press === 0 && x.hold === 0));
});

test("w2wfp: the build's keys sit in 0x8001-0x8FFF", () => {
	for (const name of ["pttDelay", "updownHome", "autoLock", "homeLayout", "splash", "tgShow"]) {
		const row = KEYS.find((k) => k.name === name);
		assert.ok(row && row.key >= 0x8001 && row.key <= 0x8FFF, name);
	}
});

test("hide talkgroup: the channels' bitmap (key 0x8006) round-trips, and is removed when no channel hides it", async () => {
	const { decode, encode, empty, newChannel, W2_HIDE_TG } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const m = empty();
	m.channels.push(newChannel({ number: 1, name: "A" }), newChannel({ number: 10, name: "B", hideTg: true }));
	let img = encode(m);
	assert.deepEqual([...getValue(decodeArea(img.bytes).entries, W2_HIDE_TG)], [0, 2]);	// channel 10: byte 1, bit 1
	const d = decode(img);
	assert.deepEqual(d.channels.map((c) => [c.number, c.hideTg]), [[1, false], [10, true]]);
	d.channels[1].hideTg = false;
	img = encode(d);
	assert.equal(getValue(decodeArea(img.bytes).entries, W2_HIDE_TG), null);
});

test("KPG systems: systems, membership and linked copies survive a save and a read; copies follow their personality", async () => {
	const { decode, encode, empty, newChannel, remove } = await import("../static/js/codeplug/model.js");
	const m = empty();
	m.w2systems = [{ name: "MHB", proto: "dmr", squelch: 3, tot: 60 }, { name: "SCH-SJC", proto: "nxdn", squelch: null, tot: null }];
	const sec = newChannel({ number: 1, name: "SECURITY", mode: "dmr", rxHz: 461800000, txHz: 466800000, w2sys: 0 });
	const per = newChannel({ number: 2, name: "Per 1", mode: "dmr", rxHz: 460000000, txHz: 460000000, w2sys: 1 });
	const tac = newChannel({ number: 3, name: "SEC TAC", w2link: sec, w2sys: 0 });	// a zone's own name for SECURITY
	m.channels.push(sec, per, tac);
	m.zones.push({ name: "MHB", channels: [sec, per] }, { name: "test", channels: [tac] });
	let d = decode(encode(m));
	assert.deepEqual(d.w2systems, m.w2systems.map((x) => ({ ...x, bw: null, rxList: null, ...(x.proto === "nxdn" ? { trunk: null } : {}) })));
	const [a, b, c] = d.channels;
	assert.deepEqual([a.w2sys, b.w2sys, c.w2sys], [0, 1, 0]);
	assert.equal(c.w2link, a, "the copy points at its personality");
	assert.equal(c.name, "SEC TAC");
	assert.equal(c.rxHz, 461800000, "the copy took the personality's frequencies");
	assert.equal(a.tot, 60, "the system's TOT went onto its personality");
	// a change to the personality carries over to the copy at the next save
	a.rxHz = 462000000;
	d = decode(encode(d));
	assert.equal(d.channels[2].rxHz, 462000000);
	assert.equal(d.channels[2].name, "SEC TAC");
	// the personality gone: the copy stands alone, no link left
	remove(d, "channels", [d.channels[0]]);
	d = decode(encode(d));
	assert.equal(d.channels.find((x) => x.name === "SEC TAC").w2link, null);
	// no systems: the keys go
	d.w2systems = [];
	for (const x of d.channels) x.w2sys = -1;
	const img = encode(d);
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	assert.equal(getValue(decodeArea(img.bytes).entries, 0x8008), null);
	assert.equal(getValue(decodeArea(img.bytes).entries, 0x8009), null);
});

test("KPG trunked systems: a P25 trunked system keeps its trunking system, control channels and talkgroups", async () => {
	const { decode, encode, empty, newChannel, newContact, numberAll } = await import("../static/js/codeplug/model.js");
	const { newSystem, setKind } = await import("../static/js/codeplug/channelmodes.js");
	const m = empty();
	const tr = newSystem(m, 3, "County P25");
	tr.entries.push({ cls: 0, group: 0, control: true, flags: 0, iden: 0, chanNo: 0, rxHz: 453450000, txHz: 0, raw: null });
	m.systems.push(tr);
	m.w2systems = [{ name: "Conv", proto: "nxdn", squelch: null, tot: null }, { name: "County P25", proto: "p25t", squelch: null, tot: null, trunk: tr }];
	const g = newContact({ name: "FIRE DISP", id: 1201, type: "group" });
	m.contacts.push(g);
	const fire = newChannel({ name: "FIRE DISP", w2sys: 1 });
	const all = newChannel({ name: "SCAN ALL", w2sys: 1 });
	for (const c of [fire, all]) {
		setKind(m, c, 3);
		c.system = tr;
	}
	fire.contact = g;
	all.params = { followAll: true };
	m.channels.push(fire, all);
	m.zones.push({ name: "County", channels: [fire, all] });
	numberAll(m);
	const d = decode(encode(m));
	const s = d.w2systems[1];
	assert.equal(s.proto, "p25t");
	assert.ok(s.trunk && d.systems.includes(s.trunk), "the trunked system is linked to its system");
	assert.equal(s.trunk.entries.find((e) => e.control).rxHz, 453450000);
	assert.ok(!d.w2systems[0].trunk, "a conventional system without a radio ID has none");
	const [a, b] = d.channels;
	assert.deepEqual([a.kind, b.kind], [3, 3]);
	assert.equal(a.system, s.trunk);
	assert.equal(a.contact.id, 1201);
	assert.equal(b.params.followAll, true);
	// the link survives a rename of the system behind it (stored by number, not name)
	s.trunk.name = "Renamed";
	const d2 = decode(encode(d));
	assert.equal(d2.w2systems[1].trunk?.name, "Renamed");
});

test("KPG systems: a system's Group ID Scan list goes onto its digital channels and survives a save; protocols keep their modes", async () => {
	const { decode, encode, empty, newChannel, newContact } = await import("../static/js/codeplug/model.js");
	const { fits, protoFor } = await import("../static/js/codeplug/kpg.js");
	const m = empty();
	const g = newContact({ name: "OPS", id: 2, type: "group" });
	m.contacts.push(g);
	const list = { number: null, name: "MHB", contacts: [g] };
	m.rxLists.push(list);
	m.w2systems = [{ name: "MHB", proto: "dmr", squelch: null, tot: null, rxList: list }];
	const d1 = newChannel({ name: "OPS", mode: "dmr", w2sys: 0, contact: g });
	const a1 = newChannel({ name: "TALK", mode: "fm", w2sys: 0 });
	m.channels.push(d1, a1);
	const d = decode(encode(m));
	assert.equal(d.w2systems[0].rxList?.name, "MHB");
	assert.equal(d.channels[0].rxList?.name, "MHB", "the DMR channel got the system's list");
	assert.equal(d.channels[1].rxList, null, "an analog channel didn't");
	assert.ok(fits(d.w2systems[0], d.channels[0]) && fits(d.w2systems[0], d.channels[1]), "DMR and analog fit a DMR system");
	assert.ok(!fits({ proto: "dmr" }, { kind: 4, mode: "dmr" }), "NXDN doesn't fit a DMR system");
	assert.equal(protoFor({ kind: 4, mode: "dmr" }), "nxdn");
	assert.ok(!fits({ proto: "fm" }, d.channels[0]), "an analog system holds analog only");
});

test("KPG NXDN system: its radio ID system goes onto its NXDN channels and survives a save", async () => {
	const { decode, encode, empty, newChannel, numberAll } = await import("../static/js/codeplug/model.js");
	const { newSystem, setKind } = await import("../static/js/codeplug/channelmodes.js");
	const m = empty();
	const nx = newSystem(m, 4, "Hospital");
	nx.ownId = 2002;
	m.systems.push(nx);
	m.w2systems = [{ name: "Hospital", proto: "nxdn", squelch: null, tot: null, trunk: nx }];
	const c = newChannel({ name: "OPS", rxHz: 451250000, txHz: 456250000, w2sys: 0 });
	setKind(m, c, 4);
	c.tagTx = true;
	const a = newChannel({ name: "TALK", mode: "fm", w2sys: 0 });
	m.channels.push(c, a);
	numberAll(m);
	const d = decode(encode(m));
	assert.equal(d.w2systems[0].trunk?.ownId, 2002);
	assert.equal(d.channels[0].system, d.w2systems[0].trunk, "the NXDN channel names the system with the radio ID");
	assert.equal(d.channels[1].kind, 0);
});

test("KPG analog bandwidth: a system's Wide/Narrow goes onto its FM channels only and survives a save", async () => {
	const { decode, encode, empty, newChannel, numberAll } = await import("../static/js/codeplug/model.js");
	const m = empty();
	m.w2systems = [{ name: "Ham", proto: "dmr", squelch: null, tot: null, bw: 25, rxList: null }, { name: "Biz", proto: "fm", squelch: null, tot: null, bw: null, rxList: null }];
	m.channels.push(newChannel({ name: "RPT", mode: "fm", bw: 12.5, w2sys: 0 }), newChannel({ name: "DMR", mode: "dmr", bw: 12.5, w2sys: 0 }),
		newChannel({ name: "BIZ", mode: "fm", bw: 12.5, w2sys: 1 }));
	numberAll(m);
	const d = decode(encode(m));
	assert.equal(d.w2systems[0].bw, 25);
	assert.equal(d.w2systems[1].bw, null);
	assert.equal(d.channels[0].bw, 25, "the analog channel went wide");
	assert.equal(d.channels[2].bw, 12.5, "a per-channel system leaves its channels alone");
});

test("retired keys: the NXDN FM path test reads as absent and is deleted on the next write", async () => {
	const { putKeys, decodeArea, getKey, KEYS: K } = await import("../static/js/codeplug/kv.js");
	const { decodeGeneral, encodeGeneral } = await import("../static/js/codeplug/records.js");
	const img = CodeplugImage.blank();
	putKeys(img.bytes, { pttDelay: 100 });
	// written by update 18's editor
	const { setValue, putArea } = await import("../static/js/codeplug/kv.js");
	putArea(img.bytes, setValue(decodeArea(img.bytes).entries, 0x800C, Uint8Array.of(1)));
	const g = decodeGeneral(img.bytes);
	assert.equal(g.nxdnFm, null);
	encodeGeneral(g, img.bytes);
	assert.equal(getKey(decodeArea(img.bytes).entries, K.find((r) => r.name === "nxdnFm")), null);
	assert.equal(decodeGeneral(img.bytes).pttDelay, 100, "the rest kept");
});

test("RadioReference: a pasted page becomes channels, a zone per heading, receive only outside the ham bands", async () => {
	const { parseRr, importRr, parseRrTone, rrMode } = await import("../static/js/codeplug/rr.js");
	const { empty } = await import("../static/js/codeplug/model.js");
	const H = ["Frequency", "Input", "License", "Type", "Tone", "Tone In", "Alpha Tag", "Description", "Mode", "Tag"].join("\t");
	const row = (...c) => c.join("\t");
	const text = ["Amateur Radio", "6m Ham \u2630", H, row("53.170", "52.170", "W2AAA", "RM", "", "107.2 PL", "W2AAA", "Northside", "FM", "Ham"),
		row("53.570", "52.570", "W2BBB", "RM", "", "88.5 PL", "W2BBB", "Hilltop", "FM", "Deprecated"),
		"2m Ham \u2630", H, row("146.835", "146.235", "W2CCC", "RM", "88.5 PL", "88.5 PL", "W2CCC", "Valley - IRLP", "FM", "Ham"),
		"Hospitals", H, row("453.475", "", "", "BM", "NAC 293", "", "EMS SIMPLEX", "County EMS", "P25", "Hospital"),
		row("462.950", "", "", "RM", "RAN 5", "", "MED NXDN", "Medical Center", "NXDN48", "Hospital"),
		row("121.500", "", "", "BM", "", "", "GUARD", "Air", "AM", "Aircraft")].join("\r\n");
	const p = parseRr(text);
	assert.deepEqual(p.sections.map((s) => s.name), ["6m Ham", "2m Ham", "Hospitals"]);
	const m = empty();
	const r = importRr(m, p);
	assert.deepEqual(r.counts, { channels: 4, zones: 3, contacts: 0 });
	assert.deepEqual(m.zones.map((z) => z.name), ["6m Ham", "2m Ham", "Hospitals"]);
	const [sixm, twom, p25s, nxdn] = m.channels;
	assert.equal(sixm.txHz, 52170000);
	assert.equal(sixm.rxTone, "");
	assert.equal(sixm.txTone, "107.2");
	assert.equal(sixm.bw, 25);
	assert.equal(sixm.rxOnly, false, "a ham repeater may transmit");
	assert.equal(twom.rxTone, "88.5");
	assert.equal(p25s.kind, 2);
	assert.equal(p25s.params.rxNac, 0x293);
	assert.equal(p25s.tagTx, false, "Part 90: receive only");
	assert.equal(nxdn.kind, 4);
	assert.equal(nxdn.params.rate9600, false);
	assert.equal(nxdn.params.rxRan, 5);
	assert.ok(r.notes.some((n) => n.code === "deprecated") && r.notes.some((n) => n.code === "mode_unsupported"));
	assert.ok(m.channels.every((c) => c.w2sys >= 0), "every channel is in a system");
	assert.deepEqual(parseRrTone("023 DPL"), { tone: "D023N" });
	assert.deepEqual(parseRrTone("CSQ"), {});
	assert.deepEqual(parseRrTone("CC 3"), { cc: 3 });
	assert.equal(rrMode("FMN").bw, 12.5);
	assert.equal(rrMode("TDMA"), null);
});

test("RadioReference: the CSV download and a talkgroup table", async () => {
	const { parseRr, importRr } = await import("../static/js/codeplug/rr.js");
	const { empty } = await import("../static/js/codeplug/model.js");
	const csv = `"Frequency Output","Frequency Input","FCC Callsign","Agency/Category","Description","Alpha Tag","PL Tone","Mode","Class Station Code","Tag"
"155.34000","","","Hospitals","EMS","HEAR","CSQ","FMN","BM","EMS-Tac"
"147.06000","147.66000","W2DDD","Ham","Downtown","W2DDD","88.5 PL","FM","RM","Ham"`;
	let m = empty();
	const r = importRr(m, parseRr(csv));
	assert.deepEqual(m.zones.map((z) => z.name), ["Hospitals", "Ham"]);
	assert.equal(r.counts.channels, 2);
	assert.equal(m.channels[0].rxOnly, true);
	assert.equal(m.channels[1].txHz, 147660000);
	m = empty();
	const tg = importRr(m, parseRr("DEC\tHEX\tMode\tAlpha Tag\tDescription\tTag\n1001\t3e9\tD\tECC Dispatch\tDispatch\tFire Dispatch"));
	assert.equal(tg.counts.contacts, 1);
	assert.equal(m.contacts[0].id, 1001);
	assert.equal(m.contacts[0].type, "group");
});

test("RadioReference: one table is one system, mixed when it holds more than one digital mode", async () => {
	const { parseRr, importRr } = await import("../static/js/codeplug/rr.js");
	const { empty, encode, decode } = await import("../static/js/codeplug/model.js");
	const { fits } = await import("../static/js/codeplug/kpg.js");
	const H = ["Frequency", "Input", "License", "Type", "Tone", "Tone In", "Alpha Tag", "Description", "Mode", "Tag"].join("\t");
	const row = (...c) => c.join("\t");
	const county = ["Fire", H, row("154.430", "", "", "BM", "CSQ", "", "FIRE DISP", "Dispatch", "FMN", "Fire Dispatch"),
		row("453.475", "", "", "BM", "NAC 293", "", "EMS P25", "EMS", "P25", "EMS-Tac"),
		"Highway", H, row("451.250", "456.250", "", "RM", "RAN 1", "", "DPW NXDN", "Highways", "NXDN48", "Public Works"),
		row("452.100", "457.100", "", "RM", "CC 1", "", "PARKS DMR", "Parks", "DMR", "Business")].join("\r\n");
	let m = empty();
	importRr(m, parseRr(county), { zoneName: "Erie County" });
	assert.deepEqual(m.w2systems.map((s) => [s.name, s.proto]), [["Erie County", "mixed"]], "one system, not one per protocol");
	assert.ok(m.channels.every((c) => c.w2sys === 0 && fits(m.w2systems[0], c)));
	const d = decode(encode(m));
	assert.equal(d.w2systems[0].proto, "mixed", "a mixed system survives a save and a read");
	assert.ok(d.channels.every((c) => c.w2sys === 0));

	// one digital mode and analog: that mode's system; imported again with another mode, it turns mixed
	m = empty();
	importRr(m, parseRr(["Fire", H, row("154.430", "", "", "BM", "CSQ", "", "FIRE DISP", "Dispatch", "FMN", "Fire Dispatch"),
		row("453.475", "", "", "BM", "NAC 293", "", "EMS P25", "EMS", "P25", "EMS-Tac")].join("\n")), { zoneName: "Niagara" });
	assert.deepEqual(m.w2systems.map((s) => [s.name, s.proto]), [["Niagara", "p25"]]);
	importRr(m, parseRr(["Highway", H, row("452.100", "457.100", "", "RM", "CC 1", "", "PARKS DMR", "Parks", "DMR", "Business")].join("\n")),
		{ zoneName: "Niagara" });
	assert.deepEqual(m.w2systems.map((s) => [s.name, s.proto]), [["Niagara", "mixed"]]);
	assert.ok(m.channels.every((c) => c.w2sys === 0));
});

test("EZ Importer: a spreadsheet of channels and one of contacts are added, nothing replaced", async () => {
	const { parseSheet, importSheet } = await import("../static/js/codeplug/rr.js");
	const { empty, newChannel, encode, decode } = await import("../static/js/codeplug/model.js");
	const m = empty();
	m.channels.push(newChannel({ name: "KEEP ME", rxHz: 146520000, txHz: 146520000 }));
	// the editor's own channel columns, as its CSV export writes them; a talkgroup column instead of contacts
	const ch = ["Name,Mode,RX Frequency (MHz),TX Frequency (MHz),Color Code,Timeslot,Talkgroup,TX Contact,RX Tone,TX Tone,RX Only,Zone",
		"SIS F/E,DMR,463.4625,468.4625,8,1,12000,SIS F/E,,,No,Sisters",
		"SIS TAC,DMR,464.150,464.150,8,2,16000,,,,No,Sisters",
		"KMH SECURITY,FM,463.7500,468.7500,,,,,D131N,D131N,No,Kenmore",
		"KMH ED CH1,DMR,451.3875,451.3875,12,1,,TG 5000,,,Yes,Kenmore"].join("\r\n");
	const sp = parseSheet(ch);
	assert.deepEqual([sp.table, sp.rows], ["channels", 4]);
	const r = importSheet(m, sp, { zones: true, zoneName: "Catholic Health" });
	assert.deepEqual(r.counts, { channels: 4, zones: 2, contacts: 3 });
	assert.equal(m.channels[0].name, "KEEP ME", "what was there stays");
	const by = (n) => m.channels.find((c) => c.name === n);
	assert.equal(by("SIS F/E").contact?.id, 12000);
	assert.equal(by("SIS F/E").contact?.name, "SIS F/E");
	assert.equal(by("SIS TAC").contact?.name, "TG 16000");
	assert.equal(by("SIS TAC").timeslot, 2);
	assert.equal(by("KMH ED CH1").contact?.id, 5000, "a TX Contact named TG n makes that group");
	assert.equal(by("SIS F/E").rxOnly, false, "the sheet's RX Only column decides transmit");
	assert.equal(by("KMH ED CH1").rxOnly, true);
	assert.equal(by("KMH SECURITY").rxTone, "D131N");
	assert.equal(by("SIS F/E").txHz, 468462500);
	assert.deepEqual(m.zones.map((z) => [z.name, z.channels.length]), [["Sisters", 2], ["Kenmore", 2]]);
	assert.deepEqual(m.w2systems.map((s) => [s.name, s.proto]), [["Catholic Health", "dmr"]]);
	assert.ok(m.channels.slice(1).every((c) => c.w2sys === 0));
	assert.ok(m.channels.every((c) => !c.tsAuto), "a sheet with a timeslot column keeps its slots");
	// no timeslot column: a DMR repeater channel is Auto (w2wfp.md 39); simplex DMR and FM are not
	const a = importSheet(m, parseSheet(["Name,Mode,RX Frequency,TX Frequency,Color Code,Talkgroup,RX Only",
		"SBM SEC,DMR,461.800,466.800,2,20000,No", "SBM TAC,DMR,461.800,461.800,2,23000,No", "KMH,FM,463.750,468.750,,,No"].join("\n")));
	assert.deepEqual(["SBM SEC", "SBM TAC", "KMH"].map((n) => by(n).tsAuto ?? 0), [1, 0, 0]);
	assert.ok(a.notes.some((x) => x.code === "ts_auto" && x.n === 1));
	// no RX Only column: receive only, as a RadioReference table
	const n = importSheet(m, parseSheet("Name,RX Frequency,TX Frequency,Mode\nRPT,453.100,458.100,FM"));
	assert.equal(m.channels.at(-1).rxOnly, true);
	assert.ok(n.notes.some((x) => x.code === "receive_only"));
	// contacts: added, the ones already there (same ID and type) skipped
	const c = importSheet(m, parseSheet("Name,ID,Call Type\nDispatch,12000,Group\nCounty,3100,Group\nWill,3101234,Private"));
	assert.equal(c.counts.contacts, 2);
	assert.ok(c.notes.some((x) => x.code === "duplicate" && x.n === 1));
	const d = decode(encode(m));
	assert.equal(d.channels.length, m.channels.length);
	assert.equal(parseSheet("Frequency,Alpha Tag,Mode\n146.52,SIMPLEX,FM"), null, "RadioReference's columns are not a sheet");
});

test("KPG: every system takes analog channels, a trunked one too; a mixed one every conventional mode", async () => {
	const { fits } = await import("../static/js/codeplug/kpg.js");
	const fm = { mode: "fm", kind: 0 }, dmr = { mode: "dmr", kind: 0 }, nxdn = { mode: "dmr", kind: 4 }, p25 = { mode: "dmr", kind: 2 };
	const p25t = { mode: "dmr", kind: 3 }, dmrt = { mode: "dmr", kind: 1 };
	for (const proto of ["fm", "dmr", "nxdn", "p25", "p25t", "dmrt", "mixed"]) assert.ok(fits({ proto }, fm), `${proto} takes analog`);
	assert.ok([dmr, nxdn, p25].every((c) => fits({ proto: "mixed" }, c)));
	assert.ok(![p25t, dmrt].some((c) => fits({ proto: "mixed" }, c)), "talk groups stay in their trunked system");
	assert.ok(!fits({ proto: "p25t" }, dmr));
});

test("contact colors (w2wfp.md 38): key 0x8038 round-trips, a radio and a talkgroup of one ID kept apart, at most 32", async () => {
	const { empty, newContact, encode, decode } = await import("../static/js/codeplug/model.js");
	const { CONTACT_COLORS_MAX } = await import("../static/js/codeplug/contactmodes.js");
	const m = empty();
	m.contacts.push(newContact({ name: "Dispatch", id: 101, type: "group", w2color: 10 }),
		newContact({ name: "Unit 101", id: 101, type: "private", w2color: 7 }),
		newContact({ name: "Plain", id: 102, type: "group" }));
	const d = decode(encode(m));
	assert.deepEqual(d.contacts.map((c) => c.w2color ?? 0), [10, 7, 0]);
	// no color anywhere: no key
	for (const c of d.contacts) delete c.w2color;
	const d2 = decode(encode(d));
	assert.ok(d2.contacts.every((c) => c.w2color == null));
	// more than the radio holds: the first 32
	const big = empty();
	for (let i = 1; i <= 40; i++) big.contacts.push(newContact({ name: `TG ${i}`, id: i, type: "group", w2color: 1 }));
	const d3 = decode(encode(big));
	assert.equal(d3.contacts.filter((c) => c.w2color).length, CONTACT_COLORS_MAX);
});

test("the clock's Zulu bit (w2wfp.md 38) is bit 3 of the Home extras key and survives a save", async () => {
	const { empty, encode, decode } = await import("../static/js/codeplug/model.js");
	const m = empty();
	m.general = { ...m.general, styleExtras: 8 | 3 };
	assert.equal(decode(encode(m)).general.styleExtras, 11);
});

test("local time (w2wfp.md 42): the daylight saving rule is bits 4-5 of the Home extras, and the computer's zone", async () => {
	const { empty, encode, decode } = await import("../static/js/codeplug/model.js");
	const { computerZone, DST_US, DST_EU } = await import("../static/js/codeplug/clock.js");
	const m = empty();
	m.general = { ...m.general, utcOffset: -5, styleExtras: DST_US | 8 | 1 };
	const d = decode(encode(m)).general;
	assert.equal(d.styleExtras, 25);
	assert.equal(d.utcOffset, -5);
	m.general.styleExtras = DST_EU;
	assert.equal(decode(encode(m)).general.styleExtras, 32);
	// this computer's zone, whatever it is: a whole hour in range, a rule only where the zone shifts
	const z = computerZone();
	assert.ok(Number.isInteger(z.offset) && z.offset >= -12 && z.offset <= 14);
	assert.ok([0, DST_US, DST_EU].includes(z.dst));
	const jan = new Date(2026, 0, 1).getTimezoneOffset(), jul = new Date(2026, 6, 1).getTimezoneOffset();
	assert.equal(z.dst === 0, jan === jul);
});

test("scan lists: a list and the zone that scans it survive a save and a read; the keys go when nothing names a list", async () => {
	const { decode, encode, empty, newChannel, validate } = await import("../static/js/codeplug/model.js");
	const { newScanList, KEY_SCANLIST, KEY_ZONE_SCAN } = await import("../static/js/codeplug/scanlists.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const m = empty();
	const a = newChannel({ number: 1, name: "A" }), b = newChannel({ number: 2, name: "B" });
	const c = newChannel({ number: 3, name: "C" });
	m.channels.push(a, b, c);
	m.zones.push({ name: "Z1", channels: [a, b] }, { name: "Z2", channels: [c] });
	const county = newScanList({ name: "County", channels: [c, a], p1: { kind: "channel", ch: c },
		p2: { kind: "selected", ch: null }, revert: "priority", dwell: 300, dropout: 4000, lookback: 1000, lookbackB: 5000 });
	m.scanLists.push(county);
	m.zones[1].scanList = county;
	let img = encode(m);
	const entries = decodeArea(img.bytes).entries;
	const v = getValue(entries, KEY_SCANLIST);
	assert.equal(v[0], 2, "two entries");
	assert.equal(v[1], 1, "priority 1 is a channel");
	assert.equal(v[7], 3, "revert: priority");
	assert.equal(v[12] | (v[13] << 8), 1000, "look-back A");
	assert.equal(v[14] | (v[15] << 8), 5000, "look-back B while holding");
	assert.equal(v[16], 6, "the name's length at 16, with the 17-byte header");
	assert.equal(getValue(entries, KEY_SCANLIST + 1), null, "one list only");
	assert.deepEqual([...getValue(entries, KEY_ZONE_SCAN)], [0, 1], "zone 2 scans list 1");
	const d = decode(img);
	assert.equal(d.scanLists.length, 1);
	const l = d.scanLists[0];
	assert.equal(l.name, "County");
	assert.deepEqual(l.channels.map((x) => x.name), ["C", "A"]);
	assert.deepEqual(l.p1, { kind: "channel", ch: d.channels[2] });
	assert.deepEqual(l.p2, { kind: "selected", ch: null });
	assert.equal(l.revert, "priority");
	assert.deepEqual([l.dwell, l.dropout, l.lookback, l.lookbackB], [300, 4000, 1000, 5000]);
	assert.equal(d.zones[1].scanList, l);
	assert.equal(d.zones[0].scanList, null);
	assert.deepEqual(validate(d).filter((p) => p.table === "scanLists"), []);
	// the zone back to its own channels, and then no list at all: both keys go
	d.zones[1].scanList = null;
	img = encode(d);
	assert.equal(getValue(decodeArea(img.bytes).entries, KEY_ZONE_SCAN), null);
	d.scanLists = [];
	img = encode(d);
	assert.equal(getValue(decodeArea(img.bytes).entries, KEY_SCANLIST), null);
});

test("scan lists: an empty list, a channel deleted from the codeplug and a priority outside the list are Problems", async () => {
	const { empty, newChannel, validate, remove } = await import("../static/js/codeplug/model.js");
	const { newScanList } = await import("../static/js/codeplug/scanlists.js");
	const m = empty();
	const a = newChannel({ number: 1, name: "A" }), b = newChannel({ number: 2, name: "B" });
	m.channels.push(a, b);
	m.zones.push({ name: "Z1", channels: [a, b] });
	const bad = newScanList({ name: "Bad", channels: [a], p1: { kind: "channel", ch: b } });	// B is not in the list
	const none = newScanList({ name: "Empty", channels: [] });
	m.scanLists.push(bad, none);
	m.zones[0].scanList = bad;
	const of = () => validate(m).filter((p) => p.table === "scanLists").map((p) => [p.item.name, p.field, p.code]);
	assert.deepEqual(of(), [["Bad", "p1", "scan_priority"], ["Empty", "channels", "scan_empty"]]);
	bad.name = "";
	assert.deepEqual(of()[0], ["", "name", "no_name"]);
	bad.name = "ABCDEFGHIJKLMNOPQ";	// one byte past the radio's 16
	assert.deepEqual(of().find((p) => p[1] === "name"), ["ABCDEFGHIJKLMNOPQ", "name", "too_long"]);
	bad.name = "Bad";
	// the priority channel goes with the channel it names
	remove(m, "channels", [b]);
	assert.deepEqual(bad.p1, { kind: "none", ch: null });
	assert.deepEqual(of().filter((p) => p[0] === "Bad"), []);
	// a channel number the codeplug doesn't store is kept and named, not dropped
	bad.channels = [99];
	assert.deepEqual(of().filter((p) => p[0] === "Bad"), [["Bad", "channels", "scan_gone"]]);
	// a stored channel that no zone holds: the radio passes it over, so a warning
	const c = newChannel({ number: 3, name: "C" });
	m.channels.push(c);
	bad.channels = [a, c];
	assert.deepEqual(of().filter((p) => p[0] === "Bad"), [["Bad", "channels", "scan_no_zone"]]);
	bad.channels = [99];
	// a zone whose list was deleted
	m.scanLists = [none];
	const zones = validate(m).filter((p) => p.table === "zones").map((p) => [p.item.name, p.field, p.code]);
	assert.deepEqual(zones, [["Z1", "scanList", "scan_list_gone"]]);
});

// Synthetic RadioReference trunked system pages (made-up names, IDs and frequencies), in the shape a browser's Ctrl+A,
// Ctrl+C of the real page gives: the site's menus and buttons around the blocks, a talkgroup row broken where a badge
// sits in a cell ("ONLINE" under the DEC, "ENC" under the mode), a Copy button after each category's heading
const T = (...c) => c.join("\t");
const RR_JUNK_TOP = ["Database Home", "MyRR", "SUBMISSIONS", "Submit Data", "Premium Subscriber", "Login", "Forums", "Wiki", "Live Audio", "RRDB", "TRS"];
const TG_HEAD = T("DEC ", "HEX ", "MODE ", "ALPHA TAG", "DESCRIPTION", "TAG");
const RR_ONE_SITE = [
	...RR_JUNK_TOP, "Lakeview County Radio", " Menu", "Lakeview County Radio",
	T("System Name:", "Lakeview County Radio"), T("Location:", "Lakeview County, ZZ"), T("County:", "Lakeview"),
	T("System Type:", "Project 25 Phase I"), T("System Voice:", "APCO-25 Common Air Interface Exclusive"),
	T("System ID:", "Sysid: 2C3 WACN: A1B2C"), "", T("Last Updated:", "January 2, 2026, 10:00 am UTC   [Changed a talkgroup]"),
	"Sites and Frequencies", "Talkgroups", "Reports", "Filter", "Search", "?", "Key", "Simulcast",
	"RFSS 1 · 1", "SITE 003 · 3", "NAC 2C3", "6 FREQS · 2 CONTROL",
	"771.10625", "CTRL", "771.35625", "CTRL", "769.40625", "769.65625", "770.10625", "770.35625",
	"Talkgroups", "Sites", "Navigate", "Report", "Filter", "?", "Key", "Grouped", "All Talkgroups", "New/Updated",
	"Log in to search this system's talkgroups by ID, alpha, or name.",
	"Sheriff ", "Copy ", TG_HEAD,
	"1101", T("ONLINE", "44d", "D", "LC SO Dispatch", "Sheriff Dispatch", "Law Dispatch"),
	T("1102", "44e", "D "), T("ENC", "LC SO Tac 1", "Sheriff Tac 1", "Law Tac"),
	T("1103", "44f", "D "), T("enc", "LC SO Tac 2", "Sheriff Tac 2", "Law Tac"),
	"1104", T("ONLINE", "450", "D "), T("ENC", "LC SO Ops", "Sheriff Ops", "Law Tac"),
	"Fire/EMS ", "Copy ", "", "Fire ground channels for interop with the county.", "", TG_HEAD,
	T("2201", "899", "D", "LC Fire Disp", "Fire Dispatch", "Fire Dispatch"),
	T("2202", "89a", "D", "LC Fire Tac 1", "Fire Tac 1", "Fire-Tac"),
	"Rev:", "2.1.9999",
].join("\r\n");

test("RadioReference system page: a single-site P25 page makes the trunked system, its control channels and talkgroups", async () => {
	const { parseRrSystem, previewRrSystem, importRrSystem } = await import("../static/js/codeplug/rr.js");
	const { empty, decode, encode } = await import("../static/js/codeplug/model.js");
	const sp = parseRrSystem(RR_ONE_SITE);
	assert.equal(sp.name, "Lakeview County Radio");
	assert.equal(sp.proto, "p25");
	assert.equal(sp.phase2, false);
	assert.deepEqual([sp.wacn, sp.sysid, sp.ccNac], [0xA1B2C, 0x2C3, 0x2C3]);
	assert.equal(sp.sites.length, 1, "the menus and buttons are no site");
	assert.deepEqual([sp.sites[0].rfss, sp.sites[0].site, sp.sites[0].marked], [1, 3, true]);
	assert.deepEqual(sp.sites[0].control, [771106250, 771356250], "only the frequencies marked CTRL");
	// the talkgroup rows mended, the Copy button's heading kept over the note after it
	assert.deepEqual(sp.talkgroups.sections.map((s) => [s.name, s.rows.length]), [["Sheriff", 4], ["Fire/EMS", 2]]);
	assert.equal(sp.talkgroups.sections[0].rows[0].alpha, "LC SO Dispatch");
	const pv = previewRrSystem(sp, { skipEncrypted: true });
	assert.deepEqual(pv, { sites: 1, controls: 2, unmarked: 0, talkgroups: 4, categories: 2, encrypted: 2, partial: 1, phase2: 0, deprecated: 0, fits: true });
	assert.equal(previewRrSystem(sp, { skipEncrypted: false }).talkgroups, 6);

	const m = empty();
	const r = importRrSystem(m, sp);
	assert.equal(m.w2systems.length, 1);
	const s = m.w2systems[0];
	assert.deepEqual([s.name, s.proto], ["Lakeview County", "p25t"], "the name cut to the radio's 16 characters");
	const x = s.trunk;
	assert.ok(m.systems.includes(x) && x.type === 3);
	assert.equal(x.tx, false, "an imported system listens only");
	assert.deepEqual([x.fields.wacn, x.fields.sysid, x.fields.ccNac], [0xA1B2C, 0x2C3, 0x2C3]);
	assert.deepEqual(x.entries.filter((e) => e.cls === 1).map((e) => [e.group, e.rfss, e.site]), [[0, 1, 3]]);
	assert.deepEqual(x.entries.filter((e) => e.cls === 0).map((e) => [e.group, e.control, e.rxHz]), [[0, true, 771106250], [0, true, 771356250]]);
	assert.deepEqual(r.counts, { channels: 4, zones: 2, contacts: 4, sites: 1, controls: 2, system: s.name });
	assert.ok(r.notes.some((n) => n.code === "encrypted_skipped" && n.n === 2));
	assert.ok(r.notes.some((n) => n.code === "partly_encrypted" && n.n === 1));
	assert.deepEqual(m.zones.map((z) => [z.name, z.channels.length]), [["Sheriff", 2], ["Fire/EMS", 2]]);
	assert.ok(m.channels.every((c) => c.kind === 3 && c.system === x && c.tagTx === false && c.w2sys === 0), "receive-only talkgroup channels");
	assert.deepEqual(m.channels.map((c) => c.contact.id), [1101, 1103, 2201, 2202]);

	// the same page again updates the system: no second one, no doubled talkgroups, the new ones in their zones
	const again = importRrSystem(m, sp, { skipEncrypted: false });
	assert.equal(m.w2systems.length, 1);
	assert.equal(m.systems.length, 1);
	assert.equal(x.entries.length, 3);
	assert.ok(again.notes.some((n) => n.code === "updated"));
	assert.equal(again.counts.channels, 2, "only the encrypted ones were new");
	assert.deepEqual(m.zones.map((z) => [z.name, z.channels.length]), [["Sheriff", 4], ["Fire/EMS", 2]]);

	// a save and a read keep all of it
	const d = decode(encode(m));
	const ds = d.w2systems[0];
	assert.equal(ds.proto, "p25t");
	assert.ok(ds.trunk && d.systems.includes(ds.trunk));
	assert.deepEqual([ds.trunk.fields.wacn, ds.trunk.fields.sysid, ds.trunk.fields.ccNac], [0xA1B2C, 0x2C3, 0x2C3]);
	assert.equal(ds.trunk.tx, false);
	assert.deepEqual(ds.trunk.entries.filter((e) => e.cls === 1).map((e) => [e.rfss, e.site]), [[1, 3]]);
	assert.deepEqual(ds.trunk.entries.filter((e) => e.cls === 0 && e.control).map((e) => e.rxHz).sort(), [771106250, 771356250]);
	assert.equal(d.channels.length, 6);
	assert.ok(d.channels.every((c) => c.kind === 3 && c.system === ds.trunk && !c.tagTx));
	assert.deepEqual(d.zones.map((z) => z.name), ["Sheriff", "Fire/EMS"]);
});

test("RadioReference system page: a multi-site Phase II table, sites with and without marks, zones split at 80", async () => {
	const { parseRrSystem, previewRrSystem, importRrSystem } = await import("../static/js/codeplug/rr.js");
	const { empty, decode, encode } = await import("../static/js/codeplug/model.js");
	const big = Array.from({ length: 85 }, (_, i) => T(String(3000 + i), i % 2 ? "T" : "TE", `Ops ${i}`, `Operations ${i}`, "Public Works"));
	const text = [
		"Login", "Premium Subscriber", "Advertisement",
		"System Name:", "Ridge Valley Regional", "System Type:", "Project 25 Phase II", "System Voice:", "APCO-25 Common Air Interface Exclusive",
		"Sysid:", "3A1", "WACN:", "BEE0F", "",
		T("RFSS", "SITE", "NAC", "NAME", "COUNTY", "FREQUENCIES", ""),
		T("1 (1)", "001 (1)", "3A1", "North Hill", "Ridge", ""), "4 FREQS · 2 CONTROL", "851.0125", "CTRL", "851.2625", "CTRL", "852.5375", "853.0625", "",
		// an older copy: the control channels marked with a c, the frequencies in the row's cells
		T("1 (1)", "002 (2)", "3A1", "South Hill", "Valley", "852.1125c", "853.4875", "854.0125c"),
		T("", "", "", "", "", "855.2375"),
		// a copy without marks: every frequency is a candidate
		T("1 (1)", "010 (A)", "3A1", "East Ridge", "Valley", ""), "3 FREQS", "856.1125", "857.2375", "858.3625", "",
		T("2 (2)", "300 (12C)", "3A1", "Mobile", "Ridge", ""), "0 FREQS", "No frequencies on file", "",
		"Big Category ", "Copy ", T("DEC ", "MODE ", "ALPHA TAG", "DESCRIPTION", "TAG"), ...big,
		"Footer", "Contact Us", "Privacy Policy",
	].join("\n");
	const sp = parseRrSystem(text);
	assert.equal(sp.proto, "p25");
	assert.equal(sp.phase2, true);
	assert.deepEqual([sp.wacn, sp.sysid, sp.ccNac], [0xBEE0F, 0x3A1, 0x3A1]);
	assert.deepEqual(sp.sites.map((s) => [s.rfss, s.site, s.name, s.marked, s.control.length]),
		[[1, 1, "North Hill", true, 2], [1, 2, "South Hill", true, 2], [1, 10, "East Ridge", false, 3], [2, 300, "Mobile", false, 0]]);
	assert.deepEqual(sp.sites[1].freqs.map((f) => f.hz), [852112500, 853487500, 854012500, 855237500]);
	const pv = previewRrSystem(sp, { skipEncrypted: false });
	assert.deepEqual([pv.sites, pv.controls, pv.unmarked, pv.talkgroups, pv.phase2, pv.encrypted], [3, 7, 1, 85, 85, 43]);

	const m = empty();
	const r = importRrSystem(m, sp, { skipEncrypted: false });
	const x = m.w2systems[0].trunk;
	assert.deepEqual(x.entries.filter((e) => e.cls === 1).map((e) => [e.group, e.rfss, e.site]), [[0, 1, 1], [1, 1, 2], [2, 1, 10]],
		"a site without frequencies is left out");
	assert.deepEqual(x.entries.filter((e) => e.cls === 0 && e.group === 2).map((e) => e.rxHz), [856112500, 857237500, 858362500]);
	assert.ok(r.notes.some((n) => n.code === "phase2_system"));
	assert.ok(r.notes.some((n) => n.code === "phase2" && n.n === 85), "Phase II talkgroups are imported and counted");
	assert.ok(r.notes.some((n) => n.code === "unmarked" && n.n === 1));
	assert.deepEqual(m.zones.map((z) => [z.name, z.channels.length]), [["Big Category", 80], ["Big Category 2", 5]]);
	const d = decode(encode(m));
	assert.equal(d.channels.length, 85);
	assert.equal(d.w2systems[0].trunk.entries.length, 10);
});

test("RadioReference system page: a statewide system is cut to what the radio holds, with room kept for talkgroups", async () => {
	const { parseRrSystem, importRrSystem, systemName } = await import("../static/js/codeplug/rr.js");
	const { empty, encode, decode } = await import("../static/js/codeplug/model.js");
	const rows = [];
	for (let i = 1; i <= 120; i++) rows.push(T("1", String(i), `Site ${i}`, "Ridge", `851.${String(1000 + i).slice(1)}5c`, "860.0125c", "860.5125c"));
	const tgs = Array.from({ length: 600 }, (_, i) => T(String(5000 + i), "D", `Unit ${i}`, `Unit ${i}`, "Law Dispatch"));
	const sp = parseRrSystem(["System Name:\tState Wide Area: Statewide Radio", "System Type:\tProject 25 Phase I", "System ID:\tSysid: 101 WACN: 12345",
		T("RFSS", "Site", "Name", "County", "Freqs"), ...rows, "State Police", "Copy", T("DEC", "MODE", "ALPHA TAG", "DESCRIPTION", "TAG"), ...tgs].join("\n"));
	assert.equal(sp.sites.length, 120);
	assert.equal(sp.sites[4].name, "Site 5");
	const m = empty();
	const r = importRrSystem(m, sp);
	assert.equal(r.counts.system, "State Wide Area");
	assert.ok(r.counts.sites > 5 && r.counts.sites < 120, `some sites: ${r.counts.sites}`);
	assert.ok(r.counts.channels > 50 && r.counts.channels < 600, `some talkgroups: ${r.counts.channels}`);
	assert.ok(r.notes.some((n) => n.code === "too_many_sites" && n.n === 120 - r.counts.sites));
	assert.ok(m.systems[0].entries.length <= 256);
	const d = decode(encode(m));	// the save fits the settings area
	assert.equal(d.channels.length, r.counts.channels);
	assert.equal(systemName("Lake County Public Safety System"), "Lake County");
	assert.equal(systemName("Metro Trunked Radio System"), "Metro");
	assert.equal(systemName("ABCDEFGHIJKLMNOPQRSTUV"), "ABCDEFGHIJKLMNOP");
});

test("RadioReference system page: DMR trunking is refused, and other pages aren't system pages", async () => {
	const { parseRrSystem, importRrSystem, RrError } = await import("../static/js/codeplug/rr.js");
	const { empty } = await import("../static/js/codeplug/model.js");
	const dmr = parseRrSystem([T("System Name:", "Harbor Net"), T("System Type:", "DMR Tier 3 Capacity Max"), T("System Voice:", "DMR"),
		T("System ID:", "HEX: 1f DEC: 31"), T("SITE", "NAME", "COUNTY", "FREQUENCIES", ""), T("001 (1)", "Pier", "Harbor", ""),
		"2 FREQS · 1 CONTROL", "01", "451.1125", "CTRL", "02", "452.2125"].join("\n"));
	assert.equal(dmr.proto, "dmr");
	const m = empty();
	assert.throws(() => importRrSystem(m, dmr), (e) => e instanceof RrError && e.code === "trunk_dmr");
	assert.equal((m.w2systems ?? []).length + m.systems.length, 0, "nothing made");
	assert.equal(parseRrSystem(T("System Type:", "DMR Motorola Connect Plus (TRBO)")).proto, "dmr");
	assert.equal(parseRrSystem([T("System Type:", "Motorola Type II SmartZone"), T("System Voice:", "Analog and APCO-25 Common Air Interface")].join("\n")).proto, "other");
	assert.equal(parseRrSystem("Frequency\tInput\tTone\tAlpha Tag\tMode\n146.835\t146.235\t88.5 PL\tW2X\tFM"), null);
});

test("RadioReference: a copied talkgroup table with ONLINE and ENC badges reads as whole rows", async () => {
	const { parseRr, importRr, tgMode } = await import("../static/js/codeplug/rr.js");
	const { empty } = await import("../static/js/codeplug/model.js");
	const p = parseRr(["County ", "Copy ", TG_HEAD, "501", T("ONLINE", "1f5", "D", "Disp", "Dispatch", "Law Dispatch"),
		T("502", "1f6", "D "), T("ENC", "Tac", "Tac", "Law Tac")].join("\n"));
	assert.deepEqual(p.sections.map((s) => [s.name, s.rows.map((r) => [r.dec, r.mode, r.alpha])]), [["County", [["501", "D", "Disp"], ["502", "D ENC", "Tac"]]]]);
	const m = empty();
	importRr(m, p, { skipEncrypted: true });
	assert.deepEqual(m.contacts.map((c) => c.id), [501]);
	assert.deepEqual(tgMode("DE"), { tdma: false, enc: 2 });
	assert.deepEqual(tgMode("Te"), { tdma: true, enc: 1 });
	assert.deepEqual(tgMode("T enc"), { tdma: true, enc: 1 });
	assert.deepEqual(tgMode("D"), { tdma: false, enc: 0 });
});

test("contact modes (update 20): each contact's mode round-trips in key 0x8025; an NXDN or P25 ID out of its range is a problem", async () => {
	const { decode, encode, empty, newContact, numberAll, validate } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const m = empty();
	m.contacts.push(newContact({ name: "Main", id: 201 }), newContact({ name: "Base", id: 2002, type: "private", mode: "nxdn" }),
		newContact({ name: "PD Ops", id: 1001, mode: "p25" }), newContact({ name: "Joe", id: 9991234, type: "private", mode: "dmr" }));
	numberAll(m);
	const img = encode(m);
	assert.deepEqual([...getValue(decodeArea(img.bytes).entries, 0x8025)], [0b01111000]);
	const d = decode(img);
	assert.deepEqual(d.contacts.map((c) => c.mode ?? "any"), ["any", "nxdn", "p25", "dmr"]);
	d.contacts[1].id = 70000;
	assert.ok(validate(d).some((p) => p.code === "id_mode_range" && p.params.max === 65519));
	// none marked: no key at all
	for (const c of d.contacts) c.mode = "any";
	d.contacts[1].id = 2002;
	assert.equal(getValue(decodeArea(encode(d).bytes).entries, 0x8025), null);
});

test("RadioReference (update 20): transmit only on a Ham tag in an amateur band, never 420-430 MHz; a section all skipped isn't counted", async () => {
	const { parseRr, importRr, previewRr } = await import("../static/js/codeplug/rr.js");
	const { empty } = await import("../static/js/codeplug/model.js");
	const H = ["Frequency", "Input", "Tone", "Alpha Tag", "Mode", "Tag"].join("\t");
	const text = ["Ham", H, ["146.940", "146.340", "88.5 PL", "RPT", "FM", "Ham"].join("\t"), ["423.875", "", "", "TAC", "FM", "Ham"].join("\t"),
		["147.000", "", "", "NOTAG", "FM", "Business"].join("\t"), "Gone", H, ["155.000", "", "", "OLD", "FM", "Deprecated"].join("\t")].join("\n");
	const p = parseRr(text);
	assert.equal(previewRr(p).sections, 1, "the all-deprecated section makes no zone");
	const m = empty();
	importRr(m, p);
	const by = Object.fromEntries(m.channels.map((c) => [c.name, c]));
	assert.equal(by.RPT.rxOnly, false);
	assert.equal(by.TAC.rxOnly, true, "420-430 MHz: Line A land mobile");
	assert.equal(by.NOTAG.rxOnly, true, "in the 2 m band but not tagged Ham");
});

test("undo (update 20): a scan list edit is undone", async () => {
	const { History } = await import("../static/js/editor/undo.js");
	const { empty, newChannel } = await import("../static/js/codeplug/model.js");
	const { newScanList } = await import("../static/js/codeplug/scanlists.js");
	const m = empty();
	const c = newChannel({ name: "A" });
	m.channels.push(c);
	const l = newScanList({ name: "L", channels: [c] });
	m.scanLists = [l];
	const h = new History();
	h.record(m);
	l.name = "Changed";
	l.channels.push(c);
	l.p1.kind = "channel";
	m.scanLists.push(newScanList({ name: "New" }));
	h.undo(m);
	assert.equal(m.scanLists.length, 1);
	assert.equal(m.scanLists[0], l);
	assert.equal(l.name, "L");
	assert.equal(l.channels.length, 1);
	assert.equal(l.p1.kind, "none");
});

test("NXDN alias and talk confirmation (update 20): keys 0x8026 and 0x8027 round-trip; blank removes the alias", async () => {
	const { decode, encode, empty } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const { KEY_NXDN_ALIAS, aliasOk } = await import("../static/js/codeplug/nxdnalias.js");
	const m = empty();
	assert.equal(m.general.nxdnAlias, null);
	m.general = { ...m.general, nxdnAlias: "W2ABC", talkConfirm: 1 };
	let img = encode(m);
	assert.deepEqual([...getValue(decodeArea(img.bytes).entries, KEY_NXDN_ALIAS)], [..."W2ABC"].map((c) => c.charCodeAt(0)));
	const d = decode(img);
	assert.equal(d.general.nxdnAlias, "W2ABC");
	assert.equal(d.general.talkConfirm, 1);
	d.general = { ...d.general, nxdnAlias: null };
	img = encode(d);
	assert.equal(getValue(decodeArea(img.bytes).entries, KEY_NXDN_ALIAS), null);
	assert.ok(aliasOk("DISPATCH UNIT1") && !aliasOk("FIFTEEN CHARS!!") && !aliasOk("BADé"));
});

// The page's newer layout (2026-11): a Ctrl+A copy has no talkgroup header row; each table is its heading with the
// Copy button on the same line, then bare rows (DEC, HEX, Mode, Alpha Tag, Description, Tag); "Online" breaks a row
// under its DEC; encryption reads "Enc" (encrypted) or "enc" (partly)
const RR_BARE = [
	...RR_JUNK_TOP, "Lakeview County Radio", "Lakeview County Radio",
	T("System Name:", "Lakeview County Radio"), T("System Type:", "Project 25 Phase I"),
	T("System ID:", "Sysid: 2C3 WACN: A1B2C"),
	"Sites and Frequencies", "Talkgroups", "Key", "Simulcast",
	"RFSS 1 · 1", "Site 003 · 3", "NAC 2C3", "4 freqs · 2 control", "",
	"451.1000", "Ctrl", "451.2000", "Ctrl", "451.3000", "451.4000",
	"Talkgroups", "Sites", "Grouped", "", "All Talkgroups", "", "New/Updated", "Search talkgroups by ID, alpha, or name", "×",
	"Sheriff Copy ",
	T("1100", "44c", "D", "LC SO All Call", "All Call", "Law Talk"),
	"1101", T("Online", "44d", "D", "LC SO Dispatch", "Sheriff Dispatch", "Law Dispatch"),
	T("1102", "44e", "D Enc", "LC SO Tac 1", "Sheriff Tac 1", "Law Tac"),
	T("1103", "44f", "D enc", "LC SO Tac 2", "Sheriff Tac 2", "Law Tac"),
	"Fire/EMS Copy ", "Fire ground channels for interop with the county.", "",
	"2201", T("Online", "899", "D", "LC Fire Disp", "Fire Dispatch", "Fire Dispatch"),
	T("2202", "89a", "T", "LC Fire Tac 1", "Fire Tac 1", "Fire-Tac"),
	"Rev:", "2.1.9999",
].join("\r\n");

test("RadioReference system page, newer layout: bare talkgroup tables under 'Name Copy' headings", async () => {
	const { parseRrSystem, previewRrSystem, importRrSystem } = await import("../static/js/codeplug/rr.js");
	const { empty } = await import("../static/js/codeplug/model.js");
	const sp = parseRrSystem(RR_BARE);
	assert.deepEqual([sp.proto, sp.wacn, sp.sysid], ["p25", 0xA1B2C, 0x2C3]);
	assert.deepEqual(sp.sites[0].control, [451100000, 451200000]);
	assert.deepEqual(sp.talkgroups.sections.map((s) => [s.name, s.rows.length]), [["Sheriff", 4], ["Fire/EMS", 2]]);
	assert.deepEqual(sp.talkgroups.sections[0].rows.map((r) => [r.dec, r.mode, r.alpha]),
		[["1100", "D", "LC SO All Call"], ["1101", "D", "LC SO Dispatch"], ["1102", "D Enc", "LC SO Tac 1"], ["1103", "D enc", "LC SO Tac 2"]]);
	const pv = previewRrSystem(sp, { skipEncrypted: true });
	assert.deepEqual([pv.talkgroups, pv.categories, pv.encrypted, pv.partial, pv.phase2], [5, 2, 1, 1, 1]);
	const m = empty();
	const r = importRrSystem(m, sp);
	assert.equal(r.counts.channels, 5);
	assert.deepEqual(m.zones.map((z) => [z.name, z.channels.length]), [["Sheriff", 3], ["Fire/EMS", 2]]);
	assert.deepEqual(m.channels.map((c) => c.contact.id), [1100, 1101, 1103, 2201, 2202]);
});

test("trunked contacts (w2wfp.md 28): an import ties its talkgroups to the system, apart from a conventional contact of the same ID; key 0x8028 round-trips", async () => {
	const { parseRrSystem, importRrSystem, importRr, parseRr } = await import("../static/js/codeplug/rr.js");
	const { empty, decode, encode, newContact } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const { KEY_CONTACT_SYS } = await import("../static/js/codeplug/contactmodes.js");
	const m = empty();
	m.contacts.push(newContact({ name: "Conv 1100", id: 1100, type: "group" }));	// a conventional group with a trunked ID
	importRrSystem(m, parseRrSystem(RR_BARE), { skipEncrypted: true });
	const sys = m.w2systems[0].trunk;
	const tg = m.contacts.filter((c) => c.trunk === sys);
	assert.deepEqual(tg.map((c) => c.id).sort(), [1100, 1101, 1103, 2201, 2202]);
	assert.equal(m.contacts.find((c) => c.name === "Conv 1100").trunk, undefined, "the conventional one is left alone");
	assert.ok(m.channels.every((c) => c.contact.trunk === sys), "the system's channels use its own contacts");
	// saved and read: the systems kept, by number
	const img = encode(m);
	const v = getValue(decodeArea(img.bytes).entries, KEY_CONTACT_SYS);
	assert.ok(v && v[0] === 0 && v.some((x) => x === sys.number));
	const d = decode(img);
	const dsys = d.w2systems[0].trunk;
	assert.deepEqual(d.contacts.filter((c) => c.trunk === dsys).map((c) => c.id).sort(), [1100, 1101, 1103, 2201, 2202]);
	assert.equal(d.contacts.find((c) => c.name === "Conv 1100").trunk, undefined);
	// contacts only for a system: a table pasted, no channels made
	const n = d.channels.length;
	const table = ["Extra Copy ", ["3001", "bb9", "D", "Extra TG", "Extra", "Interop"].join("\t")].join("\n");
	const r = importRr(d, parseRr(table), { trunk: 0, tgChannels: false, skipEncrypted: true });
	assert.equal(d.channels.length, n);
	assert.equal(r.counts.contacts, 1);
	assert.equal(d.contacts.find((c) => c.id === 3001).trunk, dsys);
	// none tied: the key goes
	for (const c of d.contacts) delete c.trunk;
	assert.equal(getValue(decodeArea(encode(d).bytes).entries, KEY_CONTACT_SYS), null);
});

test("display styles (update 21): keys 0x8029-0x802C round-trip; absent reads null; the UTC offset is signed", async () => {
	const { decode, encode, empty } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const m = empty();
	for (const k of ["displayStyle", "displayMode", "utcOffset", "styleExtras"]) assert.equal(m.general[k], null, k);
	m.general = { ...m.general, displayStyle: 2, displayMode: 0, utcOffset: -5, styleExtras: 3 };
	const img = encode(m);
	const e = decodeArea(img.bytes).entries;
	assert.deepEqual([...getValue(e, 0x8029)], [2]);
	assert.deepEqual([...getValue(e, 0x802A)], [0]);
	assert.deepEqual([...getValue(e, 0x802B)], [0xFB]);
	assert.deepEqual([...getValue(e, 0x802C)], [3]);
	const d = decode(img);
	assert.equal(d.general.displayStyle, 2);
	assert.equal(d.general.displayMode, 0);
	assert.equal(d.general.utcOffset, -5);
	assert.equal(d.general.styleExtras, 3);
	assert.deepEqual(KEYS.filter((k) => k.key >= 0x8029 && k.key <= 0x802C).map((k) => k.name),
		["displayStyle", "displayMode", "utcOffset", "styleExtras"]);
});

test("audio (w2wfp.md 36): keys 0x802D-0x8031 round-trip; absent reads null; out of range is dropped", async () => {
	const { decode, encode, empty, validate } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const names = ["micSens", "micGain", "rxSens", "eqRx", "eqTx"];
	assert.deepEqual(KEYS.filter((k) => k.key >= 0x802D && k.key <= 0x8031).map((k) => k.name), names);
	const m = empty();
	for (const k of names) assert.equal(m.general[k], null, k);
	m.general = { ...m.general, micSens: 2, micGain: 7, rxSens: 3, eqRx: 1, eqTx: 5 };
	assert.deepEqual(validate(m).filter((p) => names.includes(p.field)), []);
	const img = encode(m);
	const e = decodeArea(img.bytes).entries;
	assert.deepEqual([0x802D, 0x802E, 0x802F, 0x8030, 0x8031].map((k) => getValue(e, k)[0]), [2, 7, 3, 1, 5]);
	const d = decode(img);
	assert.deepEqual(names.map((k) => d.general[k]), [2, 7, 3, 1, 5]);
	// Not set: no key, and the radio keeps its own
	d.general = { ...d.general, eqRx: null };
	assert.equal(getValue(decodeArea(encode(d).bytes).entries, 0x8030), null);
});

test("display styles: Bright / Dark mode is keyfn_t 22, after Night mode and Scan mode", () => {
	assert.equal(KEY_FNS.indexOf("brightDark"), 22);
	assert.ok(KEY_FNS.indexOf("brightDark") > KEY_FNS.indexOf("nightMode"));
});

test("talkgroup and contact folders (w2wfp.md 37): keys 0x8034-0x8037 round-trip; the contact records are left as they were", async () => {
	const { empty, decode, encode, newContact, newChannel, remove } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const { KEY_FOLDERS, KEY_CFOLDER, KEY_CZONE, KEY_CH_CLIST, newFolder, removeFolder, isTalkgroup } =
		await import("../static/js/codeplug/contactfolders.js");
	const m = empty();
	const mhb = newFolder({ name: "MHB", kind: "tg", mode: "dmr" });
	const fire = newFolder({ name: "Fire units", kind: "unit", mode: "nxdn" });
	m.folders = [mhb, fire];
	for (let n = 1; n <= 6; n++) m.contacts.push(newContact({ name: `MHB ${n}`, id: n, type: "group", timeslot: 2, mode: "dmr", folder: mhb }));
	m.contacts.push(newContact({ name: "Statewide", id: 3136, type: "group", mode: "dmr" }));
	const z = { name: "Fire", channels: [] };
	m.zones.push(z);
	m.contacts.push(newContact({ name: "Engine 1", id: 1101, type: "private", mode: "nxdn", folder: fire, zones: [z] }));
	m.contacts.push(newContact({ name: "Will", id: 3105678, type: "private", mode: "dmr" }));
	const ch = newChannel({ name: "Fire Ground", rxHz: 460575000, txHz: 460575000 });
	ch.clist = fire;
	ch.privCalls = true;
	m.channels.push(ch);
	z.channels.push(ch);
	const plain = encode(empty());
	const img = encode(m);
	const e = decodeArea(img.bytes).entries;
	assert.equal(getValue(e, KEY_FOLDERS)[0], 2);
	assert.deepEqual([...getValue(e, KEY_CFOLDER)], [1, 1, 1, 1, 1, 1, 0, 2]);
	assert.deepEqual([...getValue(e, KEY_CZONE)], [0, 0, 0, 0, 0, 0, 0, 1]);
	assert.deepEqual([...getValue(e, KEY_CH_CLIST)], [0x82]);
	const d = decode(img);
	assert.deepEqual(d.folders.map((f) => [f.name, f.kind, f.mode]), [["MHB", "tg", "dmr"], ["Fire units", "unit", "nxdn"]]);
	// A talkgroup has no timeslot of its own (the channel's decides): an override is dropped and written as none
	assert.ok(d.contacts.filter(isTalkgroup).every((c) => c.timeslot === 0));
	const { CONTACTS } = await import("../static/js/codeplug/records.js");	// the open-firmware contact table
	assert.equal(img.bytes[CONTACTS + 0x17], 0x01);
	assert.deepEqual(d.contacts.filter((c) => c.folder === d.folders[0]).map((c) => c.id), [1, 2, 3, 4, 5, 6]);
	assert.equal(d.contacts.find((c) => c.id === 1101).folder, d.folders[1]);
	assert.deepEqual(d.contacts.find((c) => c.id === 1101).zones, [d.zones[0]]);
	assert.equal(d.contacts.find((c) => c.id === 3136).folder, undefined, "a single stays single");
	assert.equal(d.channels[0].clist, d.folders[1]);
	assert.equal(d.channels[0].privCalls, true);
	assert.deepEqual(d.contacts.filter(isTalkgroup).length, 7);
	// The contact records themselves are what they would be without folders: the radio reads them as before
	const n = new Map(d.contacts.map((c) => [c.number, c]));
	for (const c of d.contacts) {
		assert.ok(n.get(c.number) === c);
		assert.equal(typeof c.id, "number");
	}
	const bare = empty();
	bare.contacts = m.contacts.map((c) => newContact({ name: c.name, id: c.id, type: c.type, timeslot: c.timeslot, mode: c.mode }));
	bare.zones.push({ name: "Fire", channels: [] });
	const bareImg = encode(bare);
	assert.deepEqual(img.bytes.slice(CONTACTS, CONTACTS + 24 * 9), bareImg.bytes.slice(CONTACTS, CONTACTS + 24 * 9));
	assert.ok(plain);
	// A group deleted takes its members and leaves no channel naming it; nothing left, the keys go
	removeFolder(d, d.folders[1], (cs) => remove(d, "contacts", cs));
	assert.equal(d.channels[0].clist, null);
	assert.equal(d.contacts.some((c) => c.id === 1101), false);
	removeFolder(d, d.folders[0], (cs) => remove(d, "contacts", cs));
	d.channels[0].privCalls = false;
	const e2 = decodeArea(encode(d).bytes).entries;
	for (const k of [KEY_FOLDERS, KEY_CFOLDER, KEY_CZONE, KEY_CH_CLIST]) assert.equal(getValue(e2, k), null, k.toString(16));
});

test("Auto timeslot (w2wfp.md 39): key 0x8039 round-trips, shows what the radio learned, and exports to CSV", async () => {
	const { empty, decode, encode, newChannel } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue, setValue, dedupe, putArea } = await import("../static/js/codeplug/kv.js");
	const { exportTable, importTable } = await import("../static/js/codeplug/csv.js");
	const { columns } = await import("../static/js/editor/views.js");
	const m = empty();
	for (let n = 1; n <= 6; n++) m.channels.push(newChannel({ name: `CH ${n}`, mode: "dmr", rxHz: 463462500, txHz: 468462500 }));
	m.channels[4].mode = "fm";
	m.channels[1].tsAuto = 1;
	m.channels[4].tsAuto = 1;	// an FM channel has no timeslot: not written
	const img = encode(m);
	assert.deepEqual([...getValue(decodeArea(img.bytes).entries, 0x8039)], [0x04]);	// channel 2 at bits 2-3
	// The radio learned TS2 on channel 2 (state 3) and writes the key: reading it back shows it
	const area = decodeArea(img.bytes);
	putArea(img.bytes, setValue(dedupe(area.entries), 0x8039, new Uint8Array([0x0C])));
	const d = decode(img);
	assert.deepEqual(d.channels.map((c) => c.tsAuto), [0, 3, 0, 0, 0, 0]);
	// The grid's timeslot: Auto with the slot learned; a fixed slot ends Auto, and the key goes with the last one
	const t = (k, p) => (k === "editor.ts.auto_on" ? `Auto (TS${p.ts})` : k === "editor.ts.auto" ? "Auto" : k);
	const ts = columns("channels", d, t).find((c) => c.key === "timeslot");
	assert.equal(ts.get(d.channels[1]), "auto");
	assert.equal(ts.format(ts.get(d.channels[1]), d.channels[1]), "Auto (TS2)");
	assert.equal(ts.format(ts.get(d.channels[0]), d.channels[0]), "1");
	const csv = exportTable(d, "channels");
	assert.match(csv, /Timeslot Auto/);
	assert.match(csv, /Auto TS2/);
	ts.set(d.channels[1], 2);
	assert.equal(d.channels[1].tsAuto, 0);
	assert.equal(d.channels[1].timeslot, 2);
	assert.equal(getValue(decodeArea(encode(d).bytes).entries, 0x8039), null);
	ts.set(d.channels[0], "auto");
	assert.equal(d.channels[0].tsAuto, 1);
	// CSV in: the column sets it
	const back = empty();
	importTable(back, csv, "channels");
	assert.deepEqual(back.channels.map((c) => c.tsAuto), [0, 3, 0, 0, 0, 0]);
});

test("talkgroup groups serve systems; radios in several zones (w2wfp.md 37.4, 37.5); a channel's TX Contact list", async () => {
	const { empty, decode, encode, newContact, newChannel } = await import("../static/js/codeplug/model.js");
	const { decodeArea, getValue } = await import("../static/js/codeplug/kv.js");
	const { KEY_FSYS, KEY_CZONES, KEY_CZONE, newFolder } = await import("../static/js/codeplug/contactfolders.js");
	const { contactOptions, SHOW_ALL } = await import("../static/js/editor/views.js");
	const m = empty();
	m.w2systems = [{ name: "Catholic Health", proto: "dmr" }, { name: "CH Mixed", proto: "mixed" }];
	const ch = newFolder({ name: "CH TGs", kind: "tg", mode: "dmr", systems: [m.w2systems[0], m.w2systems[1]] });
	const nx = newFolder({ name: "CH NXDN", kind: "tg", mode: "nxdn", systems: [m.w2systems[1]] });
	const other = newFolder({ name: "NC LE", kind: "tg", mode: "p25" });
	const units = newFolder({ name: "Security", kind: "unit", mode: "dmr" });
	m.folders = [ch, nx, other, units];
	m.contacts.push(newContact({ name: "SIS SECURITY", id: 13000, type: "group", mode: "dmr", folder: ch }));
	m.contacts.push(newContact({ name: "KMH NX", id: 20, type: "group", mode: "nxdn", folder: nx }));
	m.contacts.push(newContact({ name: "NC LE 1", id: 101, type: "group", mode: "p25", folder: other }));
	m.contacts.push(newContact({ name: "Local 9", id: 9, type: "group" }));
	const z1 = { name: "SIS", channels: [] }, z2 = { name: "SJH", channels: [] };
	m.zones.push(z1, z2);
	m.contacts.push(newContact({ name: "Unit 1101", id: 1101, type: "private", mode: "dmr", folder: units, zones: [z1, z2] }));
	const img = encode(m);
	const e = decodeArea(img.bytes).entries;
	assert.deepEqual([...getValue(e, KEY_FSYS)], [2, 1, 2, 1, 2, 0, 0]);
	assert.deepEqual([...getValue(e, KEY_CZONES)], [5, 0, 2, 1, 2]);
	assert.deepEqual([...getValue(e, KEY_CZONE)], [0, 0, 0, 0, 1]);	// the first zone, as before
	const d = decode(img);
	assert.deepEqual(d.contacts.find((c) => c.id === 1101).zones.map((z) => z.name), ["SIS", "SJH"]);
	// The TX Contact list: a DMR channel of Catholic Health sees its DMR group only; of CH Mixed, the DMR one too (its
	// NXDN group is another mode); a channel of no system, every DMR and any-mode talkgroup; Show all, everything
	const t = (k, p) => (k === "editor.contact.show_all" ? `all ${p.n}` : k === "editor.none" ? "None" : k);
	const names = (opts) => opts.map(([v, l]) => (v === SHOW_ALL ? "*" : l));
	const dmrCh = newChannel({ name: "SIS", mode: "dmr" });
	dmrCh.w2sys = 0;
	assert.deepEqual(names(contactOptions(m, dmrCh, t)), ["None", "SIS SECURITY", "*"]);
	dmrCh.w2sys = 1;
	assert.deepEqual(names(contactOptions(m, dmrCh, t)), ["None", "SIS SECURITY", "*"]);
	const nxCh = newChannel({ name: "KMH", mode: "dmr", kind: 4 });
	nxCh.w2sys = 1;
	assert.deepEqual(names(contactOptions(m, nxCh, t)), ["None", "KMH NX", "*"]);
	dmrCh.w2sys = -1;
	assert.deepEqual(names(contactOptions(m, dmrCh, t)), ["None", "SIS SECURITY", "Local 9", "Unit 1101", "*"]);
	dmrCh.contact = m.contacts[2];	// a contact outside the list stays offered
	assert.ok(names(contactOptions(m, dmrCh, t)).includes("NC LE 1"));
	assert.equal(contactOptions(m, dmrCh, t, true).length, m.contacts.length + 1);
});

test("an NXDN conventional system sits under Conventional in the Talkgroups and Contacts trees, trunked ones under Trunked", async () => {
	const { treeSystems } = await import("../static/js/editor/talkgroups.js");
	const { contactOptions } = await import("../static/js/editor/views.js");
	const { empty, newContact, newChannel } = await import("../static/js/codeplug/model.js");
	const m = empty();
	const kal = { number: 1, type: 4, name: "Kaleida" }, nc = { number: 2, type: 3, name: "Niagara County" };
	m.systems = [kal, nc];
	m.w2systems = [{ name: "Kaleida Health", proto: "nxdn", trunk: kal }, { name: "Niagara County", proto: "p25t", trunk: nc }];
	m.contacts.push(newContact({ name: "KH Security", id: 20, type: "group", mode: "nxdn", trunk: kal }));
	m.contacts.push(newContact({ name: "NC LE 1", id: 101, type: "group", mode: "p25", trunk: nc }));
	assert.deepEqual(treeSystems(m).map((s) => [s.name, s.mode, s.conv]), [["Kaleida Health", "nxdn", true], ["Niagara County", "p25", false]]);
	// An NXDN channel of Kaleida's system offers its group; a DMR channel neither
	const t = (k) => (k === "editor.none" ? "None" : k);
	const nx = newChannel({ name: "KH", mode: "dmr", kind: 4 });
	nx.system = kal;
	assert.ok(contactOptions(m, nx, t).some(([, l]) => l === "KH Security"));
	assert.ok(!contactOptions(m, newChannel({ name: "D", mode: "dmr" }), t).some(([, l]) => l === "KH Security" || l === "NC LE 1"));
});

test("a channel's RX Group List is locked to its system's Group ID Scan list when the system sets one", async () => {
	const { systemRxList, columns } = await import("../static/js/editor/views.js");
	const { empty, newChannel } = await import("../static/js/codeplug/model.js");
	const m = empty();
	const list = { name: "CH Scan", contacts: [] }, own = { name: "Own", contacts: [] };
	m.rxLists.push(list, own);
	m.w2systems = [{ name: "Catholic Health", proto: "dmr", rxList: list }, { name: "Per channel", proto: "dmr", rxList: null }];
	const a = newChannel({ name: "SIS", mode: "dmr" }), b = newChannel({ name: "X", mode: "dmr" });
	a.w2sys = 0;
	b.w2sys = 1;
	a.rxList = own;
	b.rxList = own;
	assert.equal(systemRxList(m, a), list);
	assert.equal(systemRxList(m, b), null);
	const col = columns("channels", m, (k) => k).find((c) => c.key === "rxList");
	assert.equal(col.readOnly(a), true);
	assert.equal(col.readOnly(b), false);
	assert.equal(col.get(a), list, "the grid shows the system's list");
});
