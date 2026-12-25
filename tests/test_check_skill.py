import importlib.util
import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path
from shutil import copy2, copytree
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
REQUIRED_RESOURCES = (
    "agents/openai.yaml",
    "references/data-and-reading.md",
    "references/product-ui.md",
    "references/verification.md",
    "references/web-pages.md",
)
CODEX_FIELDS = {
    "display_name": "Example UI",
    "short_description": "Design interfaces",
    "default_prompt": "Use $frontend-skill to refine this interface.",
}
# A local stand-in for the official validator: it must resolve yaml and read the checked folder.
FAKE_VALIDATOR = (
    "import { readFileSync } from 'node:fs';\n"
    "import { join, resolve } from 'node:path';\n"
    "import { fileURLToPath } from 'node:url';\n"
    "import 'yaml';\n"
    "if (resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {\n"
    "  const actual = readFileSync(join(process.argv[2], 'reference.md'), 'utf8');\n"
    "  if (actual.startsWith('First line.')) console.log('reference accepted');\n"
    "  else { console.error('reference rejected'); process.exitCode = 1; }\n"
    "}\n"
)


def skill_with_description(description):
    value = json.dumps(description, ensure_ascii=False)
    return f"---\nname: frontend-skill\ndescription: {value}\n---\n\nBody.\n".encode("utf-8")


def load_checker():
    spec = importlib.util.spec_from_file_location("check_skill", ROOT / "scripts/check-skill.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class RepositorySkillTest(unittest.TestCase):
    def test_repository_skill_passes_local_checks(self):
        result = subprocess.run(
            [sys.executable, "scripts/check-skill.py"], cwd=ROOT, capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class InstallPathTest(unittest.TestCase):
    def test_paths_that_collide_or_cannot_be_installed_on_windows_are_rejected(self):
        checker = load_checker()
        checker.check_install_paths(["SKILL.md", "references/web-pages.md", "references/product-ui.md"])
        cases = [
            (["reference.md", "Reference.md"], "collide on installation"),
            (["reference.md", "Reference.md/child"], "collide on installation"),
            (["Notes/a", "notes/b"], "collide on installation"),
            (["CON"], "cannot be installed on Windows"),
            (["draft."], "cannot be installed on Windows"),
            (["what?.md"], "cannot be installed on Windows"),
        ]
        for names, message in cases:
            with self.subTest(names=names):
                with self.assertRaises(SystemExit) as raised:
                    checker.check_install_paths(names)
                self.assertIn(message, str(raised.exception))


class SkillFixture(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        local_names = subprocess.check_output(["git", "rev-parse", "--local-env-vars"],
                                              cwd=self.root, text=True).splitlines()
        # Git omits this receive-hook variable from --local-env-vars.
        local_names.append("GIT_QUARANTINE_PATH")
        self.env = {k: v for k, v in os.environ.items() if k not in local_names}
        self.script = self.root / "scripts/check-skill.py"
        self.script.parent.mkdir()
        copy2(ROOT / "scripts/check-skill.py", self.script)
        copy2(ROOT / "scripts/skill-metadata.mjs", self.script.with_name("skill-metadata.mjs"))
        copy2(ROOT / "package.json", self.root)
        copy2(ROOT / "package-lock.json", self.root)
        copytree(ROOT / "node_modules/yaml", self.root / "node_modules/yaml")
        self.skill = self.root / "skills/frontend-skill"
        self.skill.mkdir(parents=True)
        self.manifest = self.skill / "SKILL.md"
        self.manifest.write_bytes(skill_with_description("Example"))
        self.codex = self.skill / "agents/openai.yaml"
        for name in REQUIRED_RESOURCES:
            resource = self.skill / name
            resource.parent.mkdir(exist_ok=True)
            resource.write_bytes(json.dumps({"interface": CODEX_FIELDS}).encode() if resource == self.codex else b"Fixture\n")

    def git(self, *args, cwd=None):
        return subprocess.check_output(["git", *args], cwd=cwd or self.root, env=self.env, text=True)

    def check(self, *args, check=True, env=None):
        return subprocess.run(
            [sys.executable, str(self.script), *args], cwd=self.root, env=env or self.env,
            check=check, capture_output=True, text=True,
        )

    def assert_rejected(self, message):
        failed = self.check(check=False)
        self.assertNotEqual(failed.returncode, 0, failed.stdout + failed.stderr)
        self.assertNotIn("Traceback", failed.stderr)
        self.assertIn(message, failed.stderr)

    def replace_directory_with_link(self, path, target):
        path.rename(target)
        if os.name == "nt":
            subprocess.run(["cmd", "/d", "/c", "mklink", "/J",
                            path.relative_to(self.root), target.relative_to(self.root)],
                           cwd=self.root, env=self.env, check=True, capture_output=True)
        else:
            path.symlink_to(target, target_is_directory=True)

    def use_local_upstream(self):
        # A local upstream exercises the official check without network access.
        upstream = self.root / "upstream"
        validator = upstream / "src/defaults/skills/skill-creator/scripts/validate-skill.mjs"
        validator.parent.mkdir(parents=True)
        validator.write_text(FAKE_VALIDATOR, encoding="utf-8")
        self.git("init", "-q", cwd=upstream)
        self.git("add", "src", cwd=upstream)
        self.git("-c", "user.name=test", "-c", "user.email=test@localhost",
                 "-c", "commit.gpgsign=false", "commit", "-qm", "fixture", cwd=upstream)
        revision = self.git("rev-parse", "HEAD", cwd=upstream).strip()
        script = self.script.read_text(encoding="utf-8")
        script = re.sub(r'^UPSTREAM = ".*"$', f'UPSTREAM = "{upstream.as_uri()}"', script, flags=re.M)
        script = re.sub(r'^UPSTREAM_REVISION = ".*"$', f'UPSTREAM_REVISION = "{revision}"', script, flags=re.M)
        # Keep LF on Windows too, as the checkout does.
        self.script.write_text(script, encoding="utf-8", newline="\n")
        (self.skill / "reference.md").write_bytes(b"First line.\n")


class FixtureIsolationTest(unittest.TestCase):
    @staticmethod
    def check_with_caller_settings():
        fixture = SkillFixture()

        def check_caller():
            fixture.assertEqual(os.environ["GIT_QUARANTINE_PATH"], os.environ["GIT_WORK_TREE"])
            value = subprocess.check_output(["git", "config", "--get", "fixture.empty"],
                                            cwd=os.environ["GIT_WORK_TREE"], text=True)
            fixture.assertEqual(value, "\n")

        try:
            fixture.setUp()
            fixture.use_local_upstream()
            fixture.assertIn("reference accepted", fixture.check("--official").stdout)
            check_caller()
        finally:
            fixture.doCleanups()
        check_caller()

    def test_fixture_runs_git_without_writing_caller_repository(self):
        caller = Path(self.enterContext(TemporaryDirectory()))
        env = dict(os.environ, GIT_DIR=str(caller / ".git"), GIT_WORK_TREE=str(caller),
                   GIT_INDEX_FILE=str(caller / "caller.index"), GIT_QUARANTINE_PATH=str(caller),
                   GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="fixture.empty", GIT_CONFIG_VALUE_0="")
        # GIT_CONFIG restricts git config to a file, hiding the caller setting above.
        env.pop("GIT_CONFIG", None)
        result = subprocess.run(
            [sys.executable, "-c", "from test_check_skill import FixtureIsolationTest as T; T.check_with_caller_settings()"],
            cwd=Path(__file__).parent, env=env, capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(list(caller.iterdir()), [])


class SkillCheckTest(SkillFixture):
    def test_valid_fixture_passes(self):
        self.assertIn("passed the local checks", self.check().stdout)

    def test_invalid_skill_frontmatter_is_rejected(self):
        sources = {
            b"---\nname: wrong-skill\ndescription: Example\n---\n\nBody.\n": "must match the skill folder",
            b"---\nname: frontend-skill\ndescription:\n---\n\nBody.\n": "description must be a nonempty string",
            b"---\nname: frontend-skill\ndescription: 1e3\n---\n\nBody.\n": "description must be a nonempty string",
            b"---\nname: frontend-skill\ndescription: Design <pages>\n---\n\nBody.\n": "without angle brackets",
            b"---\nname: frontend-skill\ndescription: Example\nmetadata:\n  team: a\n  team: b\n---\n\nBody.\n":
                "Map keys must be unique",
            b"---\nname: frontend-skill\ndescription: Example\nmetadata:\n  1e3: a\n  1000: b\n---\n\nBody.\n":
                "Map keys must be unique",
            b"---\n{name: frontend-skill, description: Example}\n---\n\nBody.\n": "must be a YAML block mapping",
            b"---\nname: frontend-skill\ndescription: Example\n\nBody without a closing fence.\n": "closed by a --- line",
            b"\xef\xbb\xbf" + skill_with_description("Example"): "UTF-8 without BOM",
        }
        for source, message in sources.items():
            with self.subTest(source=source):
                self.manifest.write_bytes(source)
                self.assert_rejected(message)

    def test_description_over_the_mixdog_listing_is_rejected(self):
        for description in ["x" * 101, "x" * 99 + "\U0001f3a8"]:
            with self.subTest(description=description):
                self.manifest.write_bytes(skill_with_description(description))
                self.assert_rejected("at most 100 UTF-16 code units")

    def test_equivalent_standard_frontmatter_is_accepted(self):
        sources = [
            b"---\nname: frontend-skill\ndescription: On\n---\n\nBody.\n",
            b'---\nname: frontend-skill\ndescription: "1e3"\n---\n\nBody.\n',
            b"---\nname: frontend-skill\ndescription: Example\nwhen_to_use: Design pages\n---\n\nBody.\n",
            b"---\n  name: frontend-skill\n  description: Example\n---\n\nBody.\n",
            skill_with_description(" " + "x" * 100 + " "),
            skill_with_description("\ufeff" + "x" * 98 + "\U0001f3a8"),
        ]
        for source in sources:
            with self.subTest(source=source):
                self.manifest.write_bytes(source)
                self.check()

    def test_missing_required_resource_is_rejected(self):
        for name in ("SKILL.md", *REQUIRED_RESOURCES):
            with self.subTest(name=name):
                resource = self.skill / name
                original = resource.read_bytes()
                resource.unlink()
                try:
                    self.assert_rejected(f"Missing required skill file: {name}")
                finally:
                    resource.write_bytes(original)

    def assert_linked_directory_rejected(self, path, diagnostic_path):
        self.replace_directory_with_link(path, self.root / "link-target")
        self.assert_rejected(f"Expected a regular skill file, not a link: {diagnostic_path}\n")

    def test_linked_skills_directory_is_rejected(self):
        self.assert_linked_directory_rejected(self.skill.parent, "skills")

    def test_linked_skill_root_is_rejected(self):
        self.assert_linked_directory_rejected(self.skill, "skills/frontend-skill")

    def test_linked_references_directory_is_rejected(self):
        self.assert_linked_directory_rejected(self.skill / "references", "references")

    def test_linked_skill_file_is_rejected(self):
        try:
            (self.skill / "linked.md").symlink_to(self.skill / "references/web-pages.md")
        except OSError as error:
            # Windows can create symlinks without elevation when Developer Mode is enabled.
            if os.name == "nt" and getattr(error, "winerror", None) == 1314:
                self.skipTest("Creating a file symbolic link requires a missing Windows privilege (WinError 1314)")
            raise
        self.assert_rejected("Expected a regular skill file, not a link: linked.md\n")

    def test_codex_interface_with_tags_and_escapes_is_accepted(self):
        self.codex.write_bytes(
            b"interface:\n  display_name: On\n  short_description: '123'\n"
            b'  brand_color: "#112233"\n'
            b"  default_prompt: !!str >-\n    Use $frontend-skill\n    to design a page.\n"
            b'other: !example "escaped \\0, \\e and \\x7f"\n'
        )
        self.check()

    def test_unusable_codex_interface_is_rejected(self):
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
            source = (b"interface:\n  display_name: " + tagged_value +
                      b"\n  short_description: Design\n  default_prompt: Help\n")
            cases.append((source, "interface.display_name"))
        for key, value in [("display_name", None), ("short_description", 32), ("default_prompt", " \n\t\u0085")]:
            fields = dict(CODEX_FIELDS)
            if value is None:
                del fields[key]
            else:
                fields[key] = value
            cases.append((json.dumps({"interface": fields}).encode(), f"interface.{key}"))
        for source, diagnostic in cases:
            with self.subTest(source=source):
                self.codex.write_bytes(source)
                self.assert_rejected(diagnostic)

    def test_codex_emoji_must_not_be_encoded_as_surrogate_escapes(self):
        fields = dict(CODEX_FIELDS, display_name="🎨", short_description=r"Literal \ud83c\udfa8")
        metadata = {"interface": fields}
        self.codex.write_bytes(json.dumps(metadata, ensure_ascii=False).encode("utf-8"))
        self.check()

        self.codex.write_bytes(json.dumps(metadata).encode("ascii"))
        self.assert_rejected("surrogate escape")

    def test_codex_reads_direct_aliases_but_does_not_inherit_merged_fields(self):
        common = b"common: &common " + json.dumps(CODEX_FIELDS).encode() + b"\n"
        self.codex.write_bytes(common + b"interface: *common\n")
        self.check()

        for directive, key in [(b"%YAML 1.1\n---\n", b"<<"), (b"", b"!!merge <<")]:
            with self.subTest(key=key):
                self.codex.write_bytes(directive + common + b"interface:\n  " + key + b": *common\n")
                self.assert_rejected("interface.display_name")

    def test_missing_prerequisite_is_reported_without_installing(self):
        installed = self.root / "node_modules/yaml"
        installed.rename(self.root / "removed-yaml")
        self.assert_rejected("Run npm ci")
        self.assertFalse(installed.exists())

    def test_official_validator_checks_the_skill_folder_and_propagates_failure(self):
        modules = self.root / "node_modules"
        target = self.root / "shared" / "node_modules"
        target.parent.mkdir()
        self.replace_directory_with_link(modules, target)
        self.use_local_upstream()
        # Settings of a calling Git hook belong to the project, not to the validator checkout.
        self.git("init", "-q")
        hook_env = dict(self.env, GIT_DIR=str(self.root / ".git"), GIT_INDEX_FILE=str(self.root / "hook.index"),
                        GIT_QUARANTINE_PATH=str(self.root / ".git" / "objects"))
        passed = self.check("--official", env=hook_env)
        self.assertIn("reference accepted", passed.stdout)

        (self.skill / "reference.md").write_bytes(b"Rejected reference.\n")
        failed = self.check("--official", env=hook_env, check=False)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("reference rejected", failed.stderr)
        self.assertIn("Official Mixdog validator failed", failed.stderr)
        self.assertEqual([p.name for p in self.root.iterdir() if p.name.startswith(".mixdog-validator-")], [])
