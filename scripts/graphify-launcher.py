"""Inicia as cópias instaladas do monitor e dos alertas sem criar um console."""

from pathlib import Path
import subprocess
import sys


def main(args):
    watch = len(args) == 3 and args[0] == "watch"
    if not watch and not (len(args) == 2 and args[0] == "alerts"):
        return 2
    node = Path(args[1])
    if not node.is_absolute() or node.name.lower() != "node.exe":
        return 2
    script = Path(__file__).with_name("graphify-" + args[0] + ".mjs")
    command = [node, script]
    if watch:
        binary = Path(args[2])
        if not binary.is_absolute() or binary.name.lower() != "graphify.exe":
            return 2
        command.extend(["--background", binary])
    return subprocess.run(
        command, creationflags=subprocess.CREATE_NO_WINDOW,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    ).returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
