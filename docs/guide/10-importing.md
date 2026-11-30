<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (c) 2026 The RadioFoundry Authors -->

# 10. Importing: the EZ Importer

[Guide home](README.md) · Back: [Audio](09-audio.md) · Next: [Troubleshooting](11-troubleshooting.md)

Typing in a whole county by hand takes hours. The CPS can build channels, zones, talkgroups and even a P25 trunked
system from a page you copy off RadioReference.com.

Click **EZ Importer…** on the **Mode/Channel**, **Zone**, **Talkgroups** or **Contacts** tab. It takes a RadioReference
page or CSV, or your own spreadsheet (see [Your own spreadsheet](#your-own-spreadsheet)).

## Frequencies (a county or agency page)

1. Open the county or agency page on RadioReference.
2. Select a table with the mouse, or the whole page (**Ctrl+A**), and copy it (**Ctrl+C**).
3. In the CPS, click **EZ Importer…** and paste (**Ctrl+V**).
4. Check the preview. Each heading on the page (like "Fire Dispatch") becomes a zone.
5. Click **Import**.

What comes in:

| On RadioReference | In the CPS |
|---|---|
| Frequency / Input | RX and TX frequency. No input means simplex |
| Tone like `114.8 PL` or `023 DPL` | FM tone |
| `NAC 293` | A P25 channel |
| `CC 1` | A DMR channel |
| `RAN 5` | An NXDN channel |
| FM, FMN, DMR, P25, NXDN48, NXDN96 | The mode and bandwidth |
| AM, P25 Phase II and others | Skipped and counted |

**Transmit:** a channel can transmit only if RadioReference tags it **Ham** and both frequencies are in a ham band (not
420-430 MHz). Everything else comes in **receive only**.

You can also open a **CSV file** downloaded from RadioReference.

## A P25 trunked system

1. Open the trunked system's page on RadioReference.
2. Press **Ctrl+A** then **Ctrl+C** to copy the **whole page**.
3. In the CPS, click **EZ Importer…** and paste.
4. The preview shows the system name, WACN, System ID, the sites and control channels, the talkgroups, and warnings
   (Phase II, encrypted).
5. Click **Import**.

The CPS makes:

- a **P25 Trunked** system, **listen only**;
- its **sites** and **control channels** (the frequencies marked CTRL on the page);
- a **contact** for each talkgroup, tied to this system;
- a **receive-only channel** for each talkgroup, in a zone per category ("Law Enforcement", "Fire"...).

Import the same system again later and it is **updated**, not doubled: new talkgroups are added, and the ones you
already have are left alone.

**Skip encrypted talkgroups** is on by default. You can't hear them anyway.

## Talkgroups only

On the **Talkgroups** tab, **EZ Importer…** takes a talkgroup table. Pick which trunked system they belong to (or
**Contacts only (conventional)**). Turn off **Also make a receive-only channel for each talkgroup** if you only want
the names.

## Your own spreadsheet

Make the sheet in Excel with these column names in the first row, then save it as **CSV** or copy the cells, and open
or paste it in the **EZ Importer**.

| Column | What goes in it |
|---|---|
| Name | The channel name (16 characters) |
| Mode | FM or DMR |
| RX Frequency, TX Frequency | In MHz. TX the same as RX for simplex |
| Color Code, Timeslot | DMR |
| Talkgroup | The DMR talkgroup number. The contact is made if you don't have it |
| TX Contact | The talkgroup's name (optional) |
| RX Tone, TX Tone | FM: `114.8`, or `D023N` for DPL |
| Zone | The zone the channel goes in |
| RX Only | **No** for channels you are licensed to transmit on. Without this column everything is receive only |

A contacts sheet takes **Name**, **ID** and **Call Type** (Group or Private). Nothing you already have is replaced:
the rows are added.

## Size limits

The radio holds 1024 channels, 1024 contacts and 68 zones, and trunked sites and talkgroups share a 4 KB settings area.
A very large system may not fit whole. The preview warns you first. The import never fails: it leaves out the last
talkgroups and tells you how many.

## After an import

- Look through the new zones and delete what you don't need.
- Check the **Problems** tab.
- **Write** to the radio.
- Undo removes the whole import in one step if you don't like it.
