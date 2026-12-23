"""Usage: tools.py ROOT. Completes tools.json in a new system: replaces the packages of each
tool by its programs and menu entries, which osb-agent deletes when the user removes the tool."""
import json
import os
import sys

root = sys.argv[1]
path = root + "/usr/share/os-browser/tools.json"
FOLDERS = ("/usr/bin/", "/usr/sbin/", "/usr/games/", "/usr/share/applications/")


def target(name):
    """Follows symbolic links as the new system would."""
    for _ in range(10):
        if not os.path.islink(root + name):
            break
        name = os.path.normpath(os.path.join(os.path.dirname(name), os.readlink(root + name)))
    return name


links = {}
for folder in FOLDERS:
    for name in sorted(os.listdir(root + folder)) if os.path.isdir(root + folder) else []:
        if os.path.islink(root + folder + name):
            links.setdefault(target(folder + name), []).append(folder + name)

with open(path) as file:
    tools = json.load(file)
for tool in tools:
    files = set(tool.get("files", []))
    for package in tool.pop("packages", []):
        with open(f"{root}/var/lib/dpkg/info/{package}.list") as file:
            owned = [line.rstrip("\n") for line in file]
        files.update(name for name in owned if name.startswith(FOLDERS))
    for name in list(files):
        files.update(links.get(target(name), []))
    if not files or not all(os.path.lexists(root + name) for name in files):
        sys.exit(f"{path}: {tool['id']} has no programs")
    tool["files"] = sorted(files)
with open(path, "w") as file:
    json.dump(tools, file)
