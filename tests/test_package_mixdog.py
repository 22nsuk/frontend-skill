import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path
from shutil import copy2, copytree
from tempfile import TemporaryDirectory
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
ARCHIVE_PATH = "packages/frontend-skill-mixdog.zip"
REQUIRED_RESOURCES = (
    "agents/openai.yaml",
    "references/data-and-reading.md",
    "references/product-ui.md",
    "references/web-pages.md",
)
CODEX_FIELDS = {
    "display_name": "Example UI",
    "short_description": "Design interfaces",
    "default_prompt": "Use $frontend-skill to refine this interface.",
}


def with_trigger(script, trigger):
    line = b"TRIGGER = " + json.dumps(trigger, ensure_ascii=False).encode("utf-8")
    return re.sub(rb"^TRIGGER = .*$", lambda _: line, script, count=1, flags=re.M)


def skill_with_description(description):
    value = json.dumps(description, ensure_ascii=False)
    return f"---\nname: frontend-skill\ndescription: {value}\n---\n\nBody.\n".encode("utf-8")


class ShippedMixdogPackageTest(unittest.TestCase):
    def test_shipped_zip_matches_staged_sources(self):
        result = subprocess.run(
            [sys.executable, "scripts/package-mixdog.py", "--check"], cwd=ROOT,
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class MixdogPackageFixture(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        local_names = subprocess.check_output(["git", "rev-parse", "--local-env-vars"],
                                              cwd=self.root, text=True).splitlines()
        # Git omits this receive-hook variable from --local-env-vars.
        local_names.append("GIT_QUARANTINE_PATH")
        self.env = {k: v for k, v in os.environ.items() if k not in local_names}
        self.script = self.root / "scripts/package-mixdog.py"
        self.script.parent.mkdir()
        copy2(ROOT / "scripts/package-mixdog.py", self.script)
        self.helper = self.script.with_name("mixdog-manifest.mjs")
        copy2(ROOT / "scripts/mixdog-manifest.mjs", self.helper)
        copy2(ROOT / "package.json", self.root)
        copy2(ROOT / "package-lock.json", self.root)
        copytree(ROOT / "node_modules/yaml", self.root / "node_modules/yaml")
        self.skill = self.root / "skills/frontend-skill"
        self.skill.mkdir(parents=True)
        body = "".join(f"[Card]({name})\n" for name in REQUIRED_RESOURCES if name.startswith("references/"))
        (self.skill / "SKILL.md").write_bytes(skill_with_description("Example") + body.encode("utf-8"))
        self.codex = self.skill / "agents/openai.yaml"
        for name in REQUIRED_RESOURCES:
            resource = self.skill / name
            resource.parent.mkdir(exist_ok=True)
            resource.write_bytes(json.dumps({"interface": CODEX_FIELDS}).encode() if resource == self.codex else b"Fixture\n")
        (self.skill / "reference.md").write_bytes(b"First line.\nSecond line.\n")
        (self.root / ".gitattributes").write_bytes(b"* text=auto eol=lf\n")
        self.git("init", "-q")
        self.git("add", "--", ".gitattributes", "package.json", "package-lock.json", "scripts", "skills")
        self.archive = self.root / ARCHIVE_PATH

    def git(self, *args, cwd=None):
        return subprocess.check_output(["git", *args], cwd=cwd or self.root, env=self.env, text=True)

    def build(self, *args, check=True):
        return subprocess.run(
            [sys.executable, str(self.script), *args], cwd=self.root, env=self.env,
            check=check, capture_output=True, text=True,
        )


class FixtureIsolationTest(unittest.TestCase):
    @staticmethod
    def build_with_caller_settings():
        fixture = MixdogPackageFixture()

        def check_caller():
            fixture.assertEqual(os.environ["GIT_QUARANTINE_PATH"], os.environ["GIT_WORK_TREE"])
            value = subprocess.check_output(["git", "config", "--get", "fixture.empty"],
                                            cwd=os.environ["GIT_WORK_TREE"], text=True)
            fixture.assertEqual(value, "\n")

        try:
            fixture.setUp()
            fixture.build()
            fixture.assertTrue(fixture.archive.is_file())
            check_caller()
        finally:
            fixture.doCleanups()
        check_caller()

    def test_fixture_stages_and_builds_without_writing_caller_repository(self):
        caller = Path(self.enterContext(TemporaryDirectory()))
        env = dict(os.environ, GIT_DIR=str(caller / ".git"), GIT_WORK_TREE=str(caller),
                   GIT_INDEX_FILE=str(caller / "caller.index"), GIT_QUARANTINE_PATH=str(caller),
                   GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="fixture.empty", GIT_CONFIG_VALUE_0="")
        # GIT_CONFIG restricts git config to a file, hiding the caller setting above.
        env.pop("GIT_CONFIG", None)
        result = subprocess.run(
            [sys.executable, "-c", "from test_package_mixdog import FixtureIsolationTest as T; T.build_with_caller_settings()"],
            cwd=Path(__file__).parent, env=env, capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(list(caller.iterdir()), [])


class MixdogPackageTest(MixdogPackageFixture):
    def test_trigger_remains_visible_in_a_crowded_mixdog_listing(self):
        self.build()
        with ZipFile(self.archive) as archive:
            manifest = archive.read("frontend-skill/SKILL.md").decode("utf-8")
        frontmatter = manifest.split("---", 2)[1].splitlines()
        [value] = [line.split(":", 1)[1] for line in frontmatter if line.startswith("when_to_use:")]
        trigger = json.loads(value)
        self.assertTrue(trigger.strip())
        self.assertLessEqual(len(trigger.encode("utf-16-le")) // 2, 60)

    def assert_not_shipped(self, message):
        original = self.archive.read_bytes()
        for args in [(), ("--check",)]:
            failed = self.build(*args, check=False)
            self.assertNotEqual(failed.returncode, 0)
            self.assertNotIn("Traceback", failed.stderr)
            self.assertIn(message, failed.stderr)
        self.assertEqual(self.archive.read_bytes(), original)

    def test_source_manifest_mixdog_cannot_parse_is_not_shipped(self):
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        duplicate = "Remove when_to_use from skills/frontend-skill/SKILL.md"
        sources = {
            b"---\nname: wrong-skill\ndescription: Example\n---\n\nBody.\n": "must match the packaged folder",
            b"---\nname: frontend-skill\ndescription:\n---\n\nBody.\n": "description must be a nonempty string",
            b"---\nname: frontend-skill\ndescription: 1e3\n---\n\nBody.\n": "description must be a nonempty string",
            b"---\nname: frontend-skill\nwhen_to_use: Existing\ndescription: Example\n---\n\nBody.\n": duplicate,
            b'---\nname: frontend-skill\n"when_to_\\u0075se": Existing\ndescription: Example\n---\n\nBody.\n': duplicate,
            b"---\n  name: frontend-skill\n  when_to_use: Existing\n  description: Example\n---\n\nBody.\n": duplicate,
            b"---\nname: frontend-skill\ndescription: Example\nmetadata:\n  team: a\n  team: b\n---\n\nBody.\n":
                "Map keys must be unique",
            b"---\nname: frontend-skill\ndescription: Example\nmetadata:\n  1e3: a\n  1000: b\n---\n\nBody.\n":
                "Map keys must be unique",
            b"---\n{name: frontend-skill, description: Example}\n---\n\nBody.\n": "must be a YAML block mapping",
            b"---\nname: frontend-skill\ndescription: Example\n\nBody without a closing fence.\n": "closed by a --- line",
        }
        for source, message in sources.items():
            with self.subTest(source=source):
                (self.skill / "SKILL.md").write_bytes(source)
                self.git("add", "--", "skills/frontend-skill/SKILL.md")
                self.assert_not_shipped(message)

    def test_missing_required_staged_resource_is_not_shipped(self):
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        for name in REQUIRED_RESOURCES:
            with self.subTest(name=name):
                path = f"skills/frontend-skill/{name}"
                self.git("rm", "--cached", "--", path)
                try:
                    self.assert_not_shipped(name)
                finally:
                    self.git("add", "--", path)

    def test_staged_skill_with_leading_bom_is_not_shipped(self):
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        manifest = self.skill / "SKILL.md"
        original = manifest.read_bytes()
        manifest.write_bytes(b"\xef\xbb\xbf" + original)
        self.git("add", "--", manifest)
        manifest.write_bytes(original)
        self.assert_not_shipped("UTF-8 without BOM")

    def test_staged_codex_interface_is_packaged_verbatim(self):
        staged = (
            b"interface:\n  display_name: On\n  short_description: '123'\n"
            b'  brand_color: "#112233"\n'
            b"  default_prompt: !!str >-\n    Use $frontend-skill\n    to design a page.\n"
            b'other: !example "escaped \\0, \\e and \\x7f"\n'
        )
        self.codex.write_bytes(staged)
        self.git("add", "--", self.codex)
        self.codex.write_bytes(b"interface: null\n")
        self.build()
        with ZipFile(self.archive) as archive:
            self.assertEqual(archive.read("frontend-skill/agents/openai.yaml"), staged)

    def test_unusable_staged_codex_interface_is_not_shipped(self):
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        valid = self.codex.read_bytes()
        cases = [
            (b"interface: [", "agents/openai.yaml"),
            (json.dumps(CODEX_FIELDS).encode(), "interface"),
            (b"interface: []", "interface"),
            (json.dumps({"interface": {**CODEX_FIELDS, "brand_color": ["#112233"]}}).encode(), "interface.brand_color"),
        ]
        for raw in [b"\x1b", b"\x00", b"\x7f"]:
            cases.append((valid.replace(b"Example UI", b"Example" + raw + b" UI"), "non-printable"))
        for tagged_value in [b"!!map Frontend Skill", b"!!int 12x"]:
            staged = (b"interface:\n  display_name: " + tagged_value +
                      b"\n  short_description: Design\n  default_prompt: Help\n")
            cases.append((staged, "interface.display_name"))
        for key, value in [("display_name", None), ("short_description", 32), ("default_prompt", " \n\t\u0085")]:
            fields = dict(CODEX_FIELDS)
            if value is None:
                del fields[key]
            else:
                fields[key] = value
            cases.append((json.dumps({"interface": fields}).encode(), f"interface.{key}"))
        for staged, diagnostic in cases:
            with self.subTest(staged=staged):
                self.codex.write_bytes(staged)
                self.git("add", "--", self.codex)
                self.codex.write_bytes(valid)
                self.assert_not_shipped(diagnostic)

    def test_codex_emoji_must_not_be_encoded_as_surrogate_escapes(self):
        fields = dict(CODEX_FIELDS, display_name="🎨", short_description=r"Literal \ud83c\udfa8")
        metadata = {"interface": fields}
        utf8 = json.dumps(metadata, ensure_ascii=False).encode("utf-8")
        self.codex.write_bytes(utf8)
        self.git("add", "--", self.codex)
        self.build()
        with ZipFile(self.archive) as archive:
            self.assertEqual(archive.read("frontend-skill/agents/openai.yaml"), utf8)
        self.git("add", "--", ARCHIVE_PATH)

        self.codex.write_bytes(json.dumps(metadata).encode("ascii"))
        self.git("add", "--", self.codex)
        self.assert_not_shipped("surrogate escape")

    def test_codex_reads_direct_aliases_but_does_not_inherit_merged_fields(self):
        common = b"common: &common " + json.dumps(CODEX_FIELDS).encode() + b"\n"
        self.codex.write_bytes(common + b"interface: *common\n")
        self.git("add", "--", self.codex)
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        self.build("--check")

        for directive, key in [(b"%YAML 1.1\n---\n", b"<<"), (b"", b"!!merge <<")]:
            with self.subTest(key=key):
                self.codex.write_bytes(directive + common + b"interface:\n  " + key + b": *common\n")
                self.git("add", "--", self.codex)
                self.assert_not_shipped("interface.display_name")

    def test_equivalent_standard_frontmatter_is_packaged(self):
        sources = [
            b"---\nname: frontend-skill\ndescription: On\n---\n\nBody.\n",
            b'---\nname: frontend-skill\ndescription: "1e3"\n---\n\nBody.\n',
            b"---\nname: frontend-skill\ndescription: Example\nmetadata:\n  when_to_use: Nested\n---\n\n"
            b"when_to_use: shown as body text.\n",
            b"---\n  name: frontend-skill\n  description: Example\n---\n\nBody.\n",
        ]
        for source in sources:
            with self.subTest(source=source):
                (self.skill / "SKILL.md").write_bytes(source)
                self.git("add", "--", "skills/frontend-skill/SKILL.md")
                self.build()
                with ZipFile(self.archive) as archive:
                    manifest = archive.read("frontend-skill/SKILL.md")
                indent = re.match(rb"---\n( *)", source)[1]
                self.assertTrue(manifest.startswith(b"---\n" + indent + b'when_to_use: "'), manifest)
                self.assertTrue(manifest.endswith(source.removeprefix(b"---\n")), manifest)

    def test_missing_build_prerequisite_is_reported_without_installing(self):
        installed = self.root / "node_modules/yaml"
        installed.rename(self.root / "removed-yaml")
        result = self.build(check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Run npm ci", result.stderr)
        self.assertFalse(installed.exists())
        self.assertFalse(self.archive.exists())

    def test_trigger_outside_the_listing_contract_is_not_shipped(self):
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        script = self.script.read_bytes()
        for trigger in [" ", "x" * 61, "x" * 59 + "\U0001f3a8", "Design <pages>"]:
            with self.subTest(trigger=trigger):
                self.script.write_bytes(with_trigger(script, trigger))
                self.git("add", "--", "scripts/package-mixdog.py")
                self.assert_not_shipped("TRIGGER must")

    def test_description_over_the_mixdog_limit_is_not_shipped(self):
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        for description in ["x" * 1025, "x" * 1023 + "\U0001f3a8"]:
            with self.subTest(description=description):
                (self.skill / "SKILL.md").write_bytes(skill_with_description(description))
                self.git("add", "--", "skills/frontend-skill/SKILL.md")
                self.assert_not_shipped("at most 1024 UTF-16 code units")

    def test_exact_text_limits_are_accepted_after_trimming(self):
        script = self.script.read_bytes()
        cases = [
            (" " + "x" * 1024 + " ", " " + "x" * 60 + " "),
            ("\ufeff" + "x" * 1022 + "\U0001f3a8", "\ufeff" + "x" * 58 + "\U0001f3a8"),
        ]
        for description, trigger in cases:
            with self.subTest(description=description, trigger=trigger):
                (self.skill / "SKILL.md").write_bytes(skill_with_description(description))
                self.script.write_bytes(with_trigger(script, trigger))
                self.git("add", "--", "skills", "scripts")
                self.build()
                self.git("add", "--", ARCHIVE_PATH)
                self.build("--check")

    def test_check_uses_staged_zip_even_when_worktree_has_a_different_copy(self):
        self.build()
        missing = self.build("--check", check=False)
        self.assertNotEqual(missing.returncode, 0)
        self.assertIn("Missing staged ZIP", missing.stderr)

        self.git("add", "--", ARCHIVE_PATH)
        (self.skill / "reference.md").write_bytes(b"Updated reference.\n")
        self.git("add", "--", "skills/frontend-skill/reference.md")
        self.build()
        stale = self.build("--check", check=False)
        self.assertNotEqual(stale.returncode, 0)
        self.assertIn("Staged ZIP differs", stale.stderr)

        self.git("add", "--", ARCHIVE_PATH)
        self.archive.write_bytes(b"Unstaged changes.\n")
        self.build("--check")
        self.assertEqual(self.archive.read_bytes(), b"Unstaged changes.\n")

    def test_release_runs_validator_on_staged_files_and_propagates_failure(self):
        modules = self.root / "node_modules"
        target = self.root / "shared" / "node_modules"
        target.parent.mkdir()
        modules.rename(target)
        if os.name == "nt":
            subprocess.run(["cmd", "/d", "/c", "mklink", "/J", modules.name, target.relative_to(self.root)],
                           cwd=self.root, env=self.env, check=True, capture_output=True)
        else:
            modules.symlink_to(target, target_is_directory=True)
        # A local upstream fixture exercises the release command without network access.
        upstream = self.root / "upstream"
        validator = upstream / "src/defaults/skills/skill-creator/scripts/validate-skill.mjs"
        validator.parent.mkdir(parents=True)
        validator.write_text(
            "import { readFileSync } from 'node:fs';\n"
            "import { join, resolve } from 'node:path';\n"
            "import { fileURLToPath } from 'node:url';\n"
            "import 'yaml';\n"
            "if (resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {\n"
            "  const actual = readFileSync(join(process.argv[2], 'reference.md'), 'utf8');\n"
            "  if (actual.startsWith('First line.')) console.log('reference accepted');\n"
            "  else { console.error('reference rejected'); process.exitCode = 1; }\n"
            "}\n",
            encoding="utf-8",
        )
        self.git("init", "-q", cwd=upstream)
        self.git("add", "src", cwd=upstream)
        self.git("-c", "user.name=test", "-c", "user.email=test@localhost",
                 "-c", "commit.gpgsign=false", "commit", "-qm", "fixture", cwd=upstream)
        revision = self.git("rev-parse", "HEAD", cwd=upstream).strip()
        script = self.script.read_text(encoding="utf-8")
        script = re.sub(r'^UPSTREAM = ".*"$', f'UPSTREAM = "{upstream.as_uri()}"', script, flags=re.M)
        script = re.sub(r'^UPSTREAM_REVISION = ".*"$', f'UPSTREAM_REVISION = "{revision}"', script, flags=re.M)
        # Keep LF on Windows too, as the checkout does; Git would warn about CRLF.
        self.script.write_text(script, encoding="utf-8", newline="\n")
        self.git("add", "--", "scripts")
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        (self.skill / "reference.md").write_bytes(b"Rejected reference.\n")
        self.archive.write_bytes(b"Unstaged ZIP.\n")
        selected = self.root / "release.index"
        (self.root / ".git/index").rename(selected)
        self.env["GIT_INDEX_FILE"] = str(selected)
        self.env["GIT_QUARANTINE_PATH"] = str(self.root / ".git" / "objects")
        passed = self.build("--check-release")
        self.assertIn("reference accepted", passed.stdout)
        self.assertEqual(self.archive.read_bytes(), b"Unstaged ZIP.\n")

        self.git("add", "--", "skills")
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        self.build("--check")
        failed = self.build("--check-release", check=False)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("reference rejected", failed.stderr)

    def test_ship_index_contents_not_worktree_edits(self):
        self.build()
        original = self.archive.read_bytes()
        resource = self.skill / "reference.md"
        resource.write_bytes(b"First line.\r\nSecond line.\r\n")
        (self.skill / "SKILL.md").write_bytes(b"Unstaged, not ready to ship.\n")
        (self.skill / "draft.md").write_bytes(b"Untracked.\n")
        self.build()
        self.assertEqual(self.archive.read_bytes(), original)

        resource.write_bytes(b"Ready for release.\n")
        self.git("add", "--", "skills/frontend-skill/reference.md")
        resource.write_bytes(b"Next edit, not staged.\n")
        self.build()
        with ZipFile(self.archive) as archive:
            self.assertEqual(archive.read("frontend-skill/reference.md"), b"Ready for release.\n")
            self.assertNotIn("frontend-skill/draft.md", archive.namelist())

    def test_package_preserves_empty_and_repeated_binary_blobs_in_git_order(self):
        binary = (bytes(range(256)) + b"\nobject missing\n\0") * 1024
        blobs = {"a blob.bin": binary, "empty.bin": b"", "z duplicate.bin": binary}
        for name, data in blobs.items():
            (self.skill / name).write_bytes(data)
        self.git("add", "--", "skills")

        self.build()
        with ZipFile(self.archive) as archive:
            self.assertEqual(archive.namelist(), [
                f"frontend-skill/{name}"
                for name in sorted(["SKILL.md", "reference.md", *blobs, *REQUIRED_RESOURCES])
            ])
            for name, data in blobs.items():
                self.assertEqual(archive.read(f"frontend-skill/{name}"), data)
            install = self.root / "install"
            archive.extractall(install)
            extracted = {p.relative_to(install).as_posix(): p.read_bytes()
                         for p in install.rglob("*") if p.is_file()}
            self.assertEqual(extracted, {name: archive.read(name) for name in archive.namelist()})
        self.git("add", "--", ARCHIVE_PATH)
        self.build("--check")

    def test_case_collisions_in_staged_files_and_directories_are_not_shipped(self):
        self.build()
        self.git("add", "--", ARCHIVE_PATH)
        # Stage the two Git paths even on a case-insensitive checkout.
        self.git("config", "core.ignorecase", "false")
        oid = self.git("rev-parse", ":skills/frontend-skill/reference.md").strip()
        for name in ["Reference.md", "Reference.md/child", "Notes/a"]:
            self.git("update-index", "--add", "--cacheinfo", f"100644,{oid},skills/frontend-skill/{name}")
            if name == "Notes/a":
                self.git("update-index", "--add", "--cacheinfo", f"100644,{oid},skills/frontend-skill/notes/b")
            with self.subTest(name=name):
                self.assert_not_shipped("collide on installation")
            self.git("update-index", "--force-remove", "--", f"skills/frontend-skill/{name}")

    def test_generator_change_must_be_staged_before_replacing_zip(self):
        self.build()
        original = self.archive.read_bytes()
        script = self.script.read_bytes()
        self.script.write_bytes(with_trigger(script, "Revised: design pages"))

        failed = self.build(check=False)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("git add -- scripts/package-mixdog.py", failed.stderr)
        self.assertEqual(self.archive.read_bytes(), original)

        self.git("add", "--", "scripts/package-mixdog.py")
        self.build()
        with ZipFile(self.archive) as archive:
            self.assertIn(b'when_to_use: "Revised: design pages"', archive.read("frontend-skill/SKILL.md"))

    def test_parser_helper_and_dependency_pins_must_be_staged(self):
        self.build()
        for path in [self.helper, self.root / "package.json", self.root / "package-lock.json"]:
            with self.subTest(path=path.name):
                original = path.read_bytes()
                path.write_bytes(original + b"\n")
                self.assert_not_shipped(f"git add -- {path.relative_to(self.root).as_posix()}")
                path.write_bytes(original)
