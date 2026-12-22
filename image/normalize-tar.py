#!/usr/bin/env python3
"""Rewrites a mmdebstrap tar for v86's tools: no "./" prefix, no device nodes.

fs2json.py cannot handle either. The kernel creates the device nodes at boot.
Usage: normalize-tar.py IN OUT
"""
import sys
import tarfile

with tarfile.open(sys.argv[1]) as source, tarfile.open(sys.argv[2], "w") as target:
    for member in source:
        member.name = member.name.removeprefix("./")
        if member.name in ("", ".") or member.isdev():
            continue
        if member.islnk():
            member.linkname = member.linkname.removeprefix("./")
        # The old name in the extended header would win over the new one.
        member.pax_headers = {}
        target.addfile(member, source.extractfile(member) if member.isreg() else None)
