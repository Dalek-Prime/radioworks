#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 The RadioFoundry Authors
"""scan_watch: follow a scan over the debug link and print a line whenever it changes.

    python tools/scan_watch.py --port COM5 [--seconds 60] [--out scan.log]

Each line: the time, then what changed among the scan's phase and stop, the DMR call state, the slot and color code
heard, the call's source and target, and the call counters (calls, played, late entries, bursts dropped for the
wrong slot or color code). Start the scan on the radio, then run this; Ctrl+C ends it. Reads only: it sends no keys.
"""
import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rfoundry_debug import DebugLink, DebugLinkError  # noqa: E402

SECTIONS = ["core", "dmr", "dmr_call", "dmr_stats"]
KEYS = ("scan", "scan_phase", "scan_probes", "scan_synced", "channel_number", "zone_pos", "dmr.state", "dmr.phase",
	"dmr.cc", "dmr.ts", "dmr.rx_cc", "dmr.rx_ts", "dmr.rmo", "dmr.repeater_up", "dmr.target_id", "dmr.hear_all", "dmr.ts_auto", "dmr.ts_learn_ch", "dmr.ts_learn_ts")
PREFIXES = ("call.src", "call.dst", "call.group", "call.to_us", "call.encrypted", "call.fid", "call.svc", "call.pi_",
	"call.emergency", "call.late_entry", "call.rx_calls",
	"call.rx_late_entries", "call.rx_ts_dropped", "call.rx_cc_dropped", "call.rx_end_")


def wanted(k):
	return k in KEYS or k.startswith(PREFIXES)


def main():
	ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
	ap.add_argument("--port")
	ap.add_argument("--seconds", type=float, default=60)
	ap.add_argument("--out", help="also write the lines to this file")
	a = ap.parse_args()
	out = open(a.out, "w") if a.out else None
	last = {}
	t0 = time.time()
	with DebugLink(a.port) as dl:
		try:
			while time.time() - t0 < a.seconds:
				try:
					v = dl.view(SECTIONS)
				except DebugLinkError as e:
					print(f"(read failed: {e})")
					time.sleep(0.2)
					continue
				now = {k: val for k, val in v.items() if wanted(k)}
				diff = {k: val for k, val in now.items() if last.get(k) != val}
				if diff:
					line = f"{time.time() - t0:7.2f}s " + " ".join(f"{k}={val}" for k, val in diff.items())
					print(line)
					if out:
						out.write(line + "\n")
						out.flush()
				last = now
				time.sleep(0.05)
		except KeyboardInterrupt:
			pass
	if out:
		out.close()


if __name__ == "__main__":
	main()
