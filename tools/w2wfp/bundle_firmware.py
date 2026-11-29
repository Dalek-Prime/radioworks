#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 The RadioFoundry Authors
"""W2WFP (docs/spec/w2wfp.md 34): the record of the firmware the CPS ships with, static/firmware/bundled.json, which its
flasher reads to install and update without the build service.

    bundle_firmware.py IMAGE BOARD VERSION GIT > bundled.json
"""
import hashlib
import json
import os
import sys

NAME = "RadioWorks Firmware"


def main(argv):
	if len(argv) != 5:
		sys.exit(__doc__)
	image, board, version, git = argv[1:]
	with open(image, "rb") as f:
		data = f.read()
	json.dump({"name": NAME, "board": board, "version": version, "git": git, "image": os.path.basename(image),
		   "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}, sys.stdout, indent=1)
	sys.stdout.write("\n")


if __name__ == "__main__":
	main(sys.argv)
