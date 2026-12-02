"""Build or verify the Mixdog ZIP using the staged frontend-skill files."""

from __future__ import annotations

import argparse
import json
import ntpath
import os
from io import BytesIO
from pathlib import Path, PureWindowsPath
from subprocess import PIPE, CalledProcessError, Popen, check_output, run
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo

SCRIPT = Path(__file__).resolve()
ROOT = SCRIPT.parents[1]
SOURCE = ROOT / "skills" / "frontend-skill"
OUTPUT = ROOT / "packages" / "frontend-skill-mixdog.zip"
TRIGGER = "Design/review visuals and interactions: UIs, charts, reports"
REQUIRED_FILES = (
    "SKILL.md",
    "agents/openai.yaml",
    "references/data-and-reading.md",
    "references/product-ui.md",
    "references/web-pages.md",
)
MANIFEST_HELPER = SCRIPT.with_name("mixdog-manifest.mjs")
UPSTREAM = "https://github.com/tribgames/mixdog.git"
UPSTREAM_REVISION = "8382c929c3d7ae5c6692136c67c63be821838bc0"
VALIDATOR = "src/defaults/skills/skill-creator/scripts/validate-skill.mjs"


def run_yaml_helper(name: str, payload: bytes) -> bytes:
    try:
        result = run(
            ["node", MANIFEST_HELPER, SOURCE.name, name], cwd=ROOT, input=payload, stdout=PIPE,
        )
    except FileNotFoundError:
        raise SystemExit("Packaging requires Node.js and the dependencies installed by npm ci.") from None
    if result.returncode:
        raise SystemExit(result.returncode)
    return result.stdout


def read_staged_blob(batch: Popen, object_name: str) -> bytes | None:
    request = object_name.encode("utf-8")
    batch.stdin.write(request + b"\n")
    batch.stdin.flush()
    header = batch.stdout.readline()
    if header == request + b" missing\n":
        return None
    fields = header.split()
    if len(fields) != 3 or not fields[2].isdigit():
        raise SystemExit(f"Could not read staged Git object: {object_name}")
    _, object_type, size = fields
    # Blob data may contain any byte. Read its declared length and then the separator.
    length = int(size)
    data = batch.stdout.read(length)
    if len(data) != length or batch.stdout.read(1) != b"\n":
        raise SystemExit(f"Incomplete staged Git object: {object_name}")
    return data if object_type == b"blob" else None


def check_staged_generator(batch: Popen, tree: str) -> None:
    for path in (SCRIPT, MANIFEST_HELPER, ROOT / "package.json", ROOT / "package-lock.json"):
        relative = path.relative_to(ROOT).as_posix()
        staged = read_staged_blob(batch, f"{tree}:{relative}")
        if staged is not None and path.is_file():
            # Ignore checkout line-ending conversion in generator inputs.
            staged_text = staged.decode("utf-8").replace("\r\n", "\n").replace("\r", "\n")
            if staged_text == path.read_text(encoding="utf-8"):
                continue
        raise SystemExit(f"Stage the packaging input before building: git add -- {relative}")


def check_staged_zip(batch: Popen, tree: str, rebuilt: Path) -> bytes:
    archive_path = OUTPUT.relative_to(ROOT).as_posix()
    staged = read_staged_blob(batch, f"{tree}:{archive_path}")
    if staged is None:
        raise SystemExit(f"Missing staged ZIP: git add -- {archive_path}")
    if staged != rebuilt.read_bytes():
        raise SystemExit(
            "Staged ZIP differs from staged sources. "
            f"Run python scripts/package-mixdog.py, then git add -- {archive_path}"
        )
    return staged


def extract_verified(staged_zip: bytes, destination: Path) -> None:
    with ZipFile(BytesIO(staged_zip)) as archive:
        archive.extractall(destination)
        installed = {path.relative_to(destination).as_posix() for path in destination.rglob("*") if path.is_file()}
        if installed != set(archive.namelist()):
            raise SystemExit("Extracted skill paths differ from the staged ZIP.")
        for name in installed:
            if (destination / name).read_bytes() != archive.read(name):
                raise SystemExit(f"Extracted contents differ from the staged ZIP: {name!r}")


def validate_release(staged_zip: bytes) -> None:
    # Keep the validator's CLI path canonical even when node_modules is a junction.
    with TemporaryDirectory(dir=ROOT, prefix=".mixdog-release-") as tmp:
        upstream = Path(tmp) / "mixdog"
        extracted = Path(tmp) / "package"
        extract_verified(staged_zip, extracted)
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
            run(["node", upstream / VALIDATOR, extracted / SOURCE.name], check=True)
        except CalledProcessError as error:
            raise SystemExit(f"Official Mixdog release check failed (exit {error.returncode}).") from None


def check_install_paths(files: dict[str, str]) -> None:
    # Include implicit directories: "Docs/a" and "docs/b" also merge at install.
    spellings: dict[str, str] = {}
    for name in files:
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


def build(*, check_only: bool = False, release: bool = False) -> None:
    check_only = check_only or release
    tree = check_output(["git", "write-tree"], cwd=ROOT).decode().strip()
    with Popen(["git", "cat-file", "--batch"], cwd=ROOT, stdin=PIPE, stdout=PIPE) as batch:
        check_staged_generator(batch, tree)
        skill_tree = f"{tree}:{SOURCE.relative_to(ROOT).as_posix()}"
        tracked = check_output(["git", "ls-tree", "-r", "-z", skill_tree], cwd=ROOT)
        files = {}
        for record in tracked.decode("utf-8").split("\0")[:-1]:
            header, name = record.split("\t", 1)
            mode, _, oid = header.split()
            if mode not in {"100644", "100755"}:
                raise ValueError(f"Expected a regular skill file: {name}")
            files[name] = oid
        check_install_paths(files)
        for required in REQUIRED_FILES:
            if required not in files:
                raise SystemExit(f"Missing required staged skill file: {required}")
        if not check_only:
            OUTPUT.parent.mkdir(exist_ok=True)
        # Build beside the destination for atomic replacement, or outside the checkout for a check.
        with TemporaryDirectory(dir=None if check_only else OUTPUT.parent) as tmp:
            rebuilt = Path(tmp) / OUTPUT.name
            with ZipFile(rebuilt, "w") as archive:
                # Git order and fixed ZIP metadata keep builds identical across checkouts.
                for name, oid in files.items():
                    entry = ZipInfo(f"{SOURCE.name}/{name}")
                    entry.create_system = 3
                    entry.external_attr = 0o100644 << 16
                    data = read_staged_blob(batch, oid)
                    if data is None:
                        raise SystemExit(f"Missing staged skill blob: {name}")
                    if name == "SKILL.md":
                        # Keep arbitrary trigger text (including control characters) out of OS arguments.
                        data = run_yaml_helper(name, json.dumps(TRIGGER).encode("ascii") + b"\n" + data)
                    elif name == "agents/openai.yaml":
                        run_yaml_helper(name, data)
                    archive.writestr(entry, data)
            if check_only:
                staged_zip = check_staged_zip(batch, tree, rebuilt)
                if not release:
                    extract_verified(staged_zip, Path(tmp) / "install")
            batch.stdin.close()
            if batch.wait():
                raise SystemExit("Could not read staged Git blobs.")
            if not check_only:
                rebuilt.replace(OUTPUT)
    if release:
        validate_release(staged_zip)
    if check_only:
        print("Staged ZIP matches staged sources.")
    else:
        print(OUTPUT.relative_to(ROOT).as_posix())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    checks = parser.add_mutually_exclusive_group()
    checks.add_argument("--check", action="store_true", help="Verify the staged ZIP without replacing it.")
    checks.add_argument("--check-release", action="store_true", help="Verify the staged ZIP and run the pinned official validator.")
    args = parser.parse_args()
    build(check_only=args.check, release=args.check_release)
