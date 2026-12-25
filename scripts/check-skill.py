"""Check the frontend-skill folder that Codex, Claude Code, and Mixdog read."""

from __future__ import annotations

import argparse
import ntpath
import os
import stat
from pathlib import Path, PureWindowsPath
from subprocess import CalledProcessError, check_output, run
from tempfile import TemporaryDirectory

SCRIPT = Path(__file__).resolve()
ROOT = SCRIPT.parents[1]
SOURCE = ROOT / "skills" / "frontend-skill"
REQUIRED_FILES = (
    "SKILL.md",
    "agents/openai.yaml",
    "references/data-and-reading.md",
    "references/product-ui.md",
    "references/verification.md",
    "references/web-pages.md",
)
METADATA_FILES = ("SKILL.md", "agents/openai.yaml")
METADATA_HELPER = SCRIPT.with_name("skill-metadata.mjs")
UPSTREAM = "https://github.com/tribgames/mixdog.git"
# Mixdog v1.5.3 is the first release that lists the description of a skill without when_to_use.
UPSTREAM_REVISION = "382057333e23bb93bc6747289e452ec3cc04cbca"
VALIDATOR = "src/defaults/skills/skill-creator/scripts/validate-skill.mjs"


def skill_entry_mode(path: Path, base: Path) -> int:
    try:
        entry = path.lstat()
    except FileNotFoundError:
        return 0
    if stat.S_ISLNK(entry.st_mode) or (
        os.name == "nt" and entry.st_reparse_tag == stat.IO_REPARSE_TAG_MOUNT_POINT
    ):
        raise SystemExit(f"Expected a regular skill file, not a link: {path.relative_to(base).as_posix()}")
    return entry.st_mode


def skill_files() -> list[str]:
    for path in (SOURCE.parent, SOURCE):
        if not stat.S_ISDIR(skill_entry_mode(path, ROOT)):
            raise SystemExit(f"Missing skill folder: {SOURCE.relative_to(ROOT).as_posix()}")
    names = []
    pending = sorted(SOURCE.iterdir(), reverse=True)
    while pending:
        path = pending.pop()
        mode = skill_entry_mode(path, SOURCE)
        if stat.S_ISDIR(mode):
            pending.extend(sorted(path.iterdir(), reverse=True))
        elif stat.S_ISREG(mode):
            names.append(path.relative_to(SOURCE).as_posix())
    return names


def check_install_paths(names: list[str]) -> None:
    # Include implicit directories: "Docs/a" and "docs/b" also merge at install.
    spellings: dict[str, str] = {}
    for name in names:
        parts = name.split("/")
        for i, part in enumerate(parts, start=1):
            reserved = ntpath.isreserved(part) if hasattr(ntpath, "isreserved") else PureWindowsPath(part).is_reserved()
            if (part.endswith((" ", ".")) or reserved
                    or any(ord(c) < 32 or c in '<>:"\\|?*' for c in part)):
                raise SystemExit(f"Skill path cannot be installed on Windows: {name!r}")
            prefix = "/".join(parts[:i])
            previous = spellings.setdefault(prefix.casefold(), prefix)
            if previous != prefix:
                raise SystemExit(f"Skill paths collide on installation: {previous!r} and {prefix!r}")


def check_metadata(name: str) -> None:
    try:
        result = run(["node", METADATA_HELPER, SOURCE.name, name], cwd=ROOT, input=(SOURCE / name).read_bytes())
    except FileNotFoundError:
        raise SystemExit("Checking requires Node.js and the dependencies installed by npm ci.") from None
    if result.returncode:
        raise SystemExit(result.returncode)


def validate_official() -> None:
    # Keep the validator's CLI path canonical even when node_modules is a junction.
    with TemporaryDirectory(dir=ROOT, prefix=".mixdog-validator-") as tmp:
        upstream = Path(tmp) / "mixdog"
        # A calling Git hook or an alternate index belongs to the project checkout.
        local_names = check_output(["git", "rev-parse", "--local-env-vars"], cwd=ROOT, text=True).splitlines()
        # Git omits the receive hook's quarantine marker from --local-env-vars.
        local_names.append("GIT_QUARANTINE_PATH")
        git_env = {key: value for key, value in os.environ.items() if key not in local_names}

        def git(*args: str) -> None:
            run(["git", "-C", upstream, *args], env=git_env, check=True)

        upstream.mkdir()
        try:
            git("init", "-q")
            git("remote", "add", "origin", UPSTREAM)
            git("sparse-checkout", "set", "--no-cone", f"/{VALIDATOR}", "/src/runtime/shared/")
            git("fetch", "-q", "--depth=1", "--filter=blob:none", "origin", UPSTREAM_REVISION)
            git("checkout", "-q", "--detach", UPSTREAM_REVISION)
            run(["node", upstream / VALIDATOR, SOURCE], check=True)
        except CalledProcessError as error:
            raise SystemExit(f"Official Mixdog validator failed (exit {error.returncode}).") from None


def check(*, official: bool = False) -> None:
    names = skill_files()
    check_install_paths(names)
    for required in REQUIRED_FILES:
        if required not in names:
            raise SystemExit(f"Missing required skill file: {required}")
    for name in METADATA_FILES:
        check_metadata(name)
    if official:
        validate_official()
        print("Skill folder passed the local checks and the official Mixdog validator.")
    else:
        print("Skill folder passed the local checks.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--official", action="store_true",
                        help="Also run the pinned official Mixdog validator (needs network access).")
    check(official=parser.parse_args().official)
