# harness-score

## 1.24.0

### Minor Changes

**Scores:** SNS-01 ("a test runner exists") stops warning wrongly in repositories that do have tests, so some scores rise. On the 5,954 repositories of the State of Harness corpus about 635 score 5 or 6 points higher and 4 change level; none falls and no repository without tests gains credit. Every other check is unchanged.

- b8314df: SNS-01 now recognizes Python tests that need no configuration file: `unittest` (and Django) test cases, and pytest functions when the file imports pytest or the repository declares it. `[tool:pytest]` in `setup.cfg` counts too. A file that is only named like a test (`test_model.py`) still does not count. Some repositories will score higher.

### Patch Changes

- 82921bf: SNS-01 now reads Gradle scripts in the Groovy DSL (`build.gradle`), as it already did for `build.gradle.kts`. Test dependencies count only with test sources of the repository's own under `src/test/`, because the Android project template declares JUnit in every new project. Some repositories will score higher.
- 4045137: SNS-01 now recognizes Julia packages with a `test/runtests.jl`, the file that `Pkg.test()` runs. Some repositories will score higher.
- 274dc02: SNS-01 now also looks for tests in nested projects outside the conventional workspace folders (`api/package.json`, `frontend/app/pubspec.yaml`), up to three folders deep and only when the project holds a test file that is not a framework template. The other sensor checks are unchanged. Some repositories will score higher.
- 2bfaefe: SNS-01 now recognizes testthat and tinytest suites in R packages. Some repositories will score higher.

## 1.23.2

### Patch Changes

**Scores:** CTX-02 can now pass for a repository whose `AGENTS.md` (or `CLAUDE.md`) is only a short pointer to another guide that has the real instructions. Such a repository used to fail CTX-02 and gains its points, and one level in some cases (a project with a good `CLAUDE.md` and a one-line `AGENTS.md` link went from L0 to L1). No score goes down; repositories without a pointer file score exactly as before.

- ca49c2c: **CTX-02 follows an instruction file that only points to another one.** A project with a good `CLAUDE.md` and an `AGENTS.md` that only links to it (or the reverse, a `CLAUDE.md` that only imports `AGENTS.md`) used to lose CTX-02, because the check judged the short pointer and not the file it points to. A pointer is now judged by its target: a file with at most five lines of text besides headings and comments, one of them naming another project guide that exists (`@CLAUDE.md`, a Markdown link or a plain file name). Pointers are followed up to the file that holds the instructions, and cycles stop. A thin file that points nowhere still fails, and the evidence says which file was judged. The 20-line rule itself is unchanged.
- 3132c20: **`init` writes an `AGENTS.md` that only points to an existing `CLAUDE.md`.** When the repository already has `CLAUDE.md`, `.claude/CLAUDE.md` or `GEMINI.md`, `init` used to write no `AGENTS.md` at all, so tools that read `AGENTS.md` (Codex, Cursor, Copilot and others) saw nothing. It now writes a three-line `AGENTS.md` that links to the existing file, which keeps one source of instructions. It never writes a full second copy. It relies on CTX-02 judging a pointer by its target.

## 1.23.1

### Patch Changes

**Scores:** unchanged. Every change below is in what `harness-score init` writes; scanning, scores, levels and the `--json` output are identical to 1.23.0.

- 4d282d3: `init` now writes a command into `AGENTS.md` only when the repository backs it. `cargo clippy` is listed only with a `clippy.toml`, a `[lints.clippy]` table or a CI/Makefile run (it used to be added to every Rust project, ripgrep included, and without `-D warnings`, which a project's own CI may not deny); `go vet ./...` only when CI or a Makefile runs it; `mypy` without a `.` when the config names its own `files`, `packages` or `modules`; and `pytest` from `tox.ini` only when that file mentions pytest.
- 7ece5a9: `init` wrote a hook that runs the project's `lint` script after every edit for any Node project with one, so `yarn lint` on strapi (a whole-monorepo chain) ran after each change, with a 60 second timeout in the Cursor and Copilot files. The hook is now written only when the script is one linter over the project: Biome, oxlint, ruff, Deno, ESLint with `--cache`, or plain ESLint on a project with at most 500 JavaScript/TypeScript files. The 500 is a guess backed by one timing: plain ESLint (typescript-eslint recommended) took 3.8 s syntactic and 8.8 s type-aware on 4 cores for 1,500 small TypeScript files, and real files are larger, so 1,500 would cost 10 to 30 seconds after every edit. A chain (`&&`, `;`, `|`), a task runner (nx, turbo, lerna), or a script that fixes files in place stays out of the hook and remains a command in the "Before you finish" gate. RuboCop and `composer lint` are no longer hooked either. The preview says that the hook runs over the whole project after every edit.
- 97a089c: The "Before you finish" section that `init` writes no longer says "fix what fails. Do not report work as done while they fail." On a repository whose lint already fails on a clean checkout (`ruff check .` exited with findings on 13 of 25 sampled Python projects with a ruff config, using the current ruff release), that sentence sends the agent to rewrite unrelated code. It now asks the agent to fix the failures its own change causes, and to say so when a check was already failing.
- 3f8b5f7: `init` no longer writes an `AGENTS.md` next to an existing `CLAUDE.md`, `GEMINI.md` or other instruction file. The generated file is a few lines thick; Claude Code reads only `CLAUDE.md` when both exist, and the scanner prefers `AGENTS.md`, so in 10 of 366 sampled repositories `init` replaced a real 30-line `CLAUDE.md` in the "agent context file is substantive" check (CTX-02) and lowered the maturity level (L1 to L0). The preview now says why the file was not generated.
- 4c10b98: `init` no longer copies README lines that are not descriptions into the generated `AGENTS.md`: list items (vite's "💡 Instant Server Start"), lines that start with an emoji or markup, lines with leftover `**` emphasis, all-caps taglines and framework template text such as "A new Flutter project". When the first prose line is not a description, `init` writes none. Descriptions from `package.json`, `pyproject.toml`, `Cargo.toml` and `composer.json` are unchanged.
- cd4e6b7: `init` cited the first strict `tsconfig.json` anywhere in the tree as the project's TypeScript convention, so a test fixture (`.../fixtures/scan-jsx-runtime/tsconfig.json` in vite) or an `examples/` project could end up in the generated `AGENTS.md`. It now reads only `tsconfig*.json` files in the repository root.

## 1.23.0

### Minor Changes

- f364316: `--conflicts` now also reports instruction text that has drifted from the repository. New finding kinds: `missing-reference` (a path cited in a root `AGENTS.md`, `CLAUDE.md` or Copilot instructions file that does not exist; first 5 per file; skips gitignored paths, submodules, `@imports`, globs, build/dist/node_modules, scratch dot-directories, translations, templates, archives and absolute paths), `missing-script` (an npm script run in the instructions that `package.json` does not declare) and `diverged-copy` (near copies of instruction files that differ in at least two content lines, not only in title, tool name or front matter). The first two have one side. Still rule-based and informational: no change to the score, the level or the exit code.
  
  How much to trust it, measured on 1,832 public repositories with an agent file, with labels written by an AI (Claude), not by a person: in a random sample of 60 cited-but-missing paths, about 70% were real stale links (84% counting ambiguous ones) after the rule was narrowed to root files. The benchmark and the labels are in `packages/cli/bench/conflicts/`.
- b8a1728: `--conflicts` now catches more: it compares the instruction files with the repository's own declarations (root lockfile, `.nvmrc`/`.node-version`/`.tool-versions`/`.python-version`/`.ruby-version`, `go.mod`, `engines.node`, `requires-python`, and the `[*]` indentation in `.editorconfig`), compares package managers in sub-directory `AGENTS.md`/`CLAUDE.md` files (skipped when the sub-directory has its own `package.json` or lockfile, and for files under docs, documentation, website, wiki, examples, templates, configs, fixtures and dot-directories, which often describe the product rather than the repository), and reads more wordings (`two spaces`, `Python 3.10+` and `Go 1.23+` in requirement lists). It also stops treating `npm install -g pnpm`, `npm install @scope/pkg` and version ranges such as `Python 3.10-3.13` as statements. Still deterministic, informational, and no change to the score, level or exit code.
- 9220e22: `--conflicts` now reads the structure of instruction files instead of single lines: a file that says never to use a package manager contradicts another that tells agents to use it, statements made only under a condition or inside one directory ("on Windows", "if you use Docker", "in the web/ package") no longer contradict unconditional ones, and text pulled in with a Claude `@path` import counts as part of the importing file. Still rule-based, informational and never scored.
- 8184cd9: `--conflicts` compares the package manager an instruction file gives for a job (`Test: yarn test`) with the one the repository's own GitHub-style workflows run for the same job, and reports a new `instruction-vs-ci` finding when they differ. Matrix workflows, release and deploy workflows, commands run inside a sub-package or a quoted wrapper, and jobs where CI also uses the instructed manager are skipped. Informational, never scored.

### Patch Changes

- 1673590: CI-02 now recognizes RSpec (`bundle exec rspec`, `bin/rspec`, `rake spec`), tox, nox, `python -m unittest`, CTest (`ctest`) and `cargo nextest run`. None of these commands has a standalone `test` word, so CI that ran its suite only through one of them failed with "CI configuration does not appear to run tests". `rspec`, `tox`, `nox` and `ctest` count only as a whole word, so paths like `.rspec`, `.tox` or `tox.ini` do not pass.
  
  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change in [#345](https://github.com/paladini/harness-score/pull/345).
  
  - **Scores:** repositories whose CI ran tests only through one of these commands now pass CI-02; no score goes down.
- 833ad43: **HYG-02 now requires `.gitignore` to cover env variants, not just `.env`.** A `.gitignore` naming only `.env` (or individual variants such as `.env.local`) no longer passes, because `.env.production` could still be staged; `.env.*`, `.env*` and equivalent patterns pass, and a negation that re-includes a variant fails again. HYG-03's gitignore matching follows git's own wildmatch behaviour for `**` runs and character classes, so a file git would stage is not reported as ignored.
  
  Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#346](https://github.com/paladini/harness-score/pull/346).
  
  - **Scores:** repositories whose `.gitignore` covers `.env` but not its variants lose the HYG-02 point (for example hono went from 43 to 40 because `.env.production` was not ignored; no level changed in the sample that was checked).
- e10f4fd: HYG-08 no longer flags an obvious documentation placeholder after a Bearer/Basic scheme in MCP config (`Bearer <YOUR_TOKEN>`, `Bearer your-token-here`, `Bearer changeme`, `Bearer xxxxxxxx`) as a committed credential. Real-looking literal tokens still fail. Reported by @paladini in #339 from the State of Harness rescore.
  
  Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#344](https://github.com/paladini/harness-score/pull/344).
  
  - **Scores:** a repository whose MCP config held only such a placeholder now passes HYG-08; no score goes down.
- 7951d6d: `--verify` now stops a command or hook that produces more than 16 MiB of output instead of letting it fill the disk until the timeout; only the output tail was ever read back, and that read no longer loads the whole captured file into memory.
  
  Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#327](https://github.com/paladini/harness-score/pull/327).
  
  - **Behaviour:** a `--verify` command that prints more than 16 MiB now fails with an explanation (it used to run until its timeout). No score or level changes.

## 1.22.1

### Patch Changes

- **The Action's `verify` and scan reports no longer break the repository's own lint.** The Action wrote `harness-verify.json` (and the scan JSON) inside the workspace, where a repository's formatter or linter picked it up and failed the job (affects 1.21.0 and 1.22.0). Both files are now written to the runner's temporary directory. Scores and CLI output are unchanged.

## 1.22.0

### Minor Changes

- e21dedb: **`--verify` tests GitHub Copilot hooks.** `--verify` now also reads `.github/hooks/*.json` (`version: 1`, camelCase events). `preToolUse` hooks are treated as gates and receive Copilot's documented payload (`toolName` plus `toolArgs` as a JSON string, with tools such as `bash`, `view`, `edit`, `create`); a gate counts as blocking when it prints `permissionDecision: "deny"` or exits non-zero. The risky calls are only text in the event, as before. The `bash` (or `powershell` on Windows) command is run, falling back to `command`; `type: "http"` and `prompt` hooks and PascalCase (VS Code format) events are listed as skipped. The remaining formats are tracked in issue 310. Available from 1.22.0.
- abfb394: **`--verify` tests Gemini CLI hooks.** `--verify` now also reads the `hooks` in `.gemini/settings.json`. `BeforeTool` hooks are treated as gates and receive Gemini's tool names (`run_shell_command`, `read_file`, `write_file`, `replace`) in sample events; the risky calls are only text in the event, as before. Other hook events get a harmless sample event. The remaining formats are tracked in issue 310. Available from 1.22.0.

### Patch Changes

**Scores (applies to the four CI-02/CI-03 fixes below):** a repository whose only test or lint evidence in CI was a commented-out command, a command that swallows its failure (`|| true`, `; exit 0`) or a step with `continue-on-error`/`allow_failure`/`soft_fail` loses the CI-02 and CI-03 points it was wrongly given; a nested Cloud Build config now gains them. In our audit of 43 real repositories one changed (redis/redis, CI-03 3 to 0, score 42 to 39, level unchanged).

- 6202d19: CI-02 and CI-03 no longer credit commented-out commands: a `# npm test` line inside a workflow `run: |` block, or a trailing `# npm run lint` comment, used to pass the test/lint checks even though nothing executed. Shell comments are now stripped (quote-aware, so a quoted `#` or a URL fragment is untouched) before the CI command content is matched, including before composer script expansion.
  
  Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#222](https://github.com/paladini/harness-score/pull/222).
- 745b372: CI-02/CI-03 no longer pass when the only test or lint invocation swallows its own failure (`npm test || true`, `pytest || echo failed`, `npm run lint; exit 0`): a sensor that cannot turn CI red does not gate anything. Retries and handlers that exit non-zero still count, as does a real invocation next to a swallowed one.
  
  Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#231](https://github.com/paladini/harness-score/pull/231).
- 9773f7f: CI-02 and CI-03 no longer count test/lint commands whose failure cannot turn CI red: GitHub/Forgejo steps and jobs with `continue-on-error: true`, GitLab jobs with `allow_failure: true` (including via the `default:` block, unless a job opts back out), and Buildkite steps with `soft_fail: true`. Only a literal `true` neutralises; expression values still count.
  
  Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#242](https://github.com/paladini/harness-score/pull/242).
- 26a1e07: CI-02 and CI-03 now inspect Cloud Build configs nested below a sub-repository (for example `backend/cloudbuild/test/test.yml`), matching how CI-01 already detects them at any depth. Previously only a root-level `cloudbuild/` directory had its `args`/`entrypoint`/`script` commands read, so nested configs were reported as running no tests or lint.
  
  Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#219](https://github.com/paladini/harness-score/pull/219).

## 1.21.0

### Minor Changes

- cec1290: **GitHub Action: `verify` input.** `verify: 'true'` runs `harness-score --verify` in the Action and reports findings as annotations and in the job summary; `verify-strict` fails the step on a verification error and `verify-timeout` sets the per-process limit. It is off by default. Because it runs repository code, the step skips itself with a warning on pull requests from forks, on `pull_request_target`, `issue_comment`, `workflow_run` and other events that can carry untrusted code, and when the checkout left credentials in `.git/config`. The new `verify-errors` output counts error findings. Needs harness-score 1.20.0 or later (1.21.0 for `verify-strict`). Available from 1.21.0.
  
  - **Safety:** this input runs repository code, so keep it off unless you trust the repository's tests and hooks. It is off by default. It has never run in a real GitHub workflow before this release; it is covered by tests only, so try it first on a repository you trust.
- b821bc5: **`scan.exclude` hides paths from every check.** List exact repo-relative files or directories (for example test fixtures or vendored samples) in `.harness-score.json` under `scan.exclude`. Available from 1.21.0.
  
  - **Scores:** unchanged unless you set it. When set, every report lists the excluded paths and the checks whose result they changed (`scan.exclude.changedChecks`), or says that none changed. Exclusions are always listed in reports.
  - **Safety:** the credential checks (`HYG-03`, `HYG-04`, `HYG-06`, `HYG-08`) always look at every path, so an exclusion cannot hide a leaked secret. A baseline measured with different excluded paths is flagged in diffs.
  - **Policy and teams:** a policy can set `noExclude: true`, and a required check that passes only because of `scan.exclude` is a `required-excluded` violation. Team reports list `scanExclude` per repository and mark it in the terminal, Markdown and HTML views.
- 431f8d2: **`--verify-strict`: let a failed verification fail the command.** With `--verify --verify-strict`, harness-score exits 1 when verification finds an error: a command or hook that fails or times out, a gate hook that blocks even a harmless call, or one that lets a risky call it mentions through. Missing tools only warn. It is off by default, so `--verify` alone still never changes the exit code, and the score and level are never affected. Needs `--verify`; not available in team mode. Available from 1.21.0.
- 9b3500c: **`"warn"` check severity.** `.harness-score.json` `rules` and presets now accept `"warn"`. A warn check is scored exactly like `"error"`, so scores and levels stay comparable between repositories; it is only labelled advisory in the terminal and Markdown reports and as a warning in SARIF and Code Quality. Available from 1.21.0; older versions reject it.
  
  - **Scores:** unchanged for every repository. A `warn` check still counts toward the score and level exactly like an `error`; the label is the only difference.

### Patch Changes

- 094c83c: Harness Score now recognizes Command Code project memory, nested skills, slash commands, custom agents, and hook settings as a distinct harness while keeping existing check IDs and score weights unchanged. Hook validation covers Command Code's documented events and command handlers, including project directory environment variables. `.commandcode/AGENTS.md` is treated as project context rather than a Codex rule.
  
  A repository without Command Code files scores the same as before; only the remediation text now mentions `.commandcode/` paths. Thanks to [@arianebrandao](https://github.com/arianebrandao) for reporting this feature gap, delivered in [#301](https://github.com/paladini/harness-score/pull/301).
- ea5f3e0: HYG-08 now treats `Authorization`, `Cookie`, and `credential(s)` fields as credential-shaped: a literal `Authorization: Bearer …` or `Cookie: session=…` header in MCP configuration used to pass the env-interpolation check whenever the value matched no known token signature, even though the whole header value is a committed credential. Interpolated values such as `Bearer ${API_KEY}` still pass.
  
  **Scores:** a repository with a literal header value in an MCP config loses the 3 points of HYG-08; configs that use `${VAR}` keep them.
  
  Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#224](https://github.com/paladini/harness-score/pull/224).
- 4fde592: HYG-08 now fails on credentials embedded in MCP URLs — a userinfo password (`https://user:password@host/mcp`) or a credential-shaped query parameter (`?api_key=…`) — instead of only checking credential-shaped field names. Interpolated values such as `https://user:${PASSWORD}@host/mcp` still pass. **Scores:** a repository with such a literal credential in an MCP URL loses the 3 points of HYG-08.
- c614b3d: HKS-03 now recognizes declarative guardrails when the tool-native directory itself is the scan root (`.claude/settings.json` permissions/sandbox, `.codex/rules/*.rules`, `.kiro/settings/sandbox.json`), matching how hook configs are already read from native roots (#46). Scores change only when you scan a tool-native directory itself as the root. Thanks to @marcelo-lima-clickbus for the original native-root report in [#46](https://github.com/paladini/harness-score/issues/46), delivered in [#217](https://github.com/paladini/harness-score/pull/217).
- e1e1a41: CTX-04/CTX-05 now classify rules by their canonical path, so auto-loaded rules without frontmatter (`.claude/rules/*.md`, `.continue/rules/*`, `.cline/rules/*.md`, `.github/copilot-instructions.md`) no longer fail when the tool-native directory itself is the scan root, and path-scoped Claude rules still count as scoped there. Scores change only when you scan a tool-native directory itself as the root, where rules that lacked frontmatter now pass CTX-04. Follow-up to the native-root report in #46 by @marcelo-lima-clickbus, delivered in [#218](https://github.com/paladini/harness-score/pull/218).

## 1.20.0

### Minor Changes

- cab16fc: **Company policies and waivers.** A shared, local policy file (`--policy`, or `"policy"` in `.harness-score.json`) can require checks and a minimum level for every repository, cap how long a waiver may run (`maxWaiverDays`) and forbid waiving chosen checks (`noWaiver`). A repository records justified exceptions in `"waivers"`, each with a check, reason, owner and expiry date. Violations exit 1.
  
  - **Scores:** unchanged for every repository. A waiver never alters points, percent, level or any check result; it only changes the new `policy` verdict, which every terminal, Markdown and JSON report lists with each waiver's owner, expiry and status.
  - **Dates:** expiry is judged against today's date (UTC), recorded as `policy.asOf`. `--as-of YYYY-MM-DD` pins it, so results are reproducible and testable.
  - **Safety:** the policy is read from disk only, never fetched, and a policy path in a repository's own config must stay inside that repository. Unless you pass `--verify`, harness-score never runs code from a scanned repository, and it never prints a policy file's content in an error. Leaked-credential checks (`HYG-03`, `HYG-04`, `HYG-06`) can never be waived, turning a required check off is a violation, and `allowRepoWaivers: false` makes a policy ignore waivers written in the repository itself.
  - **Compatibility:** repositories without `policy` or `waivers` get the same reports as before; the `policy` key is simply absent.
  
  - **JSON:** `report.policy` lists waivers and violations as findings (`id`, `severity`, `message`, `fix`, `docsUrl`) and is declared in `report.schema.json`. It is the one optional section that changes the exit code; `policy.asOf` is the date expiry was judged, not a timestamp.
- e662e3f: **`--verify` (available from 1.20.0): check that hooks and test commands really run.** An opt-in flag that executes the detected test, lint and type commands and sends a harmless sample event to each command hook in `.claude/settings.json`, `.codex/hooks.json` and `.cursor/hooks.json`. For gate hooks it also checks that a harmless call passes and that the risky calls the hook mentions (`rm -rf`, `git push --force`, `.env`…) are blocked; those calls are only text in the event and are never run.
  
  - **Safety:** off by default and never part of a normal scan, team mode or `/try/`. It lists every command first and asks for confirmation (`--yes` outside an interactive terminal), stops each process after `--verify-timeout` seconds (default 120) and withholds environment variables that hold tokens or credentials. It is not sandboxed (files in your home directory stay readable): use it only on repositories you trust. The confirmation screen shows script bodies and strips control characters from repository text.
  - **Scores:** unchanged. Results depend on the machine, so they appear in their own section and in the JSON `verify` field, never in the score, level or exit code.
  - **JSON:** the optional `verify` section follows the JSON contract: `findings` with stable ids (`verify-command-failed`, `verify-gate-misses-risky-call`…), `severity`, `message` and `fix`; durations and raw output are under `experimental`.

## 1.19.0

### Minor Changes

- b560281: Add `--packages`: score each workspace package of a monorepo in addition to the repository score. Packages come from real workspace definitions (npm/Yarn/pnpm workspaces, Lerna, Rush, Nx, Turborepo, Cargo, Go, Gradle, Maven, Bazel, uv, .NET solutions, Dart, Elixir umbrellas). A package inherits root files and hidden root folders such as `.github`, and each passing check says whether its evidence is `package` or `inherited`. Results appear in the terminal, `--json`, `--md` and team reports. The repository score, level and exit code do not change.
  
  - **Scores:** unchanged for every repository, with or without workspaces. Package scores appear only with `--packages`. A package with no source of its own is marked "inherits everything" and left out of the package average.
- 2a20bbd: `--html report.html` now works for a single repository too, not only in team mode (available from 1.19.0 for one repository). It writes one self-contained page with the level and score, the dimensions, what to fix first (each failing check with its fix, biggest first), every check with its evidence and, with `--diff`, the comparison with a baseline. The page has no scripts and loads nothing from the internet, so it can be emailed, attached to a ticket or opened offline; every value from the report is escaped. `renderHtml` is exported.
  
  - **Scores:** unchanged.
- e917d2d: Team mode (`--repos` or several paths) now accepts `--sarif`, `--junit` and `--codequality`, available from 1.19.0. One file covers every repository: one SARIF run for the whole team (`automationDetails.id` is `harness-score/team`; GitHub accepts at most 20 runs per file), with every result anchored on its own repository and labelled in its message, one JUnit suite per repository and dimension, and Code Quality entries prefixed with the repository path and fingerprinted per repository. Like the single-repository outputs they never change the score or the exit code, and only one of `--json`, `--md -`, `--sarif -`, `--junit -` or `--codequality -` may write to stdout.
  
  - **Scores:** unchanged.

### Patch Changes

- afd5173: Scoring packages with `--packages` is faster on large monorepos: parsed CI workflow commands are remembered by file content and CI-02 and CI-03 share one parse. Output is unchanged.
  
  - **Scores:** unchanged.
- 5471741: The team HTML report (`--repos --packages --html`) now shows each repository's package count, average and lowest scoring packages under its row.
  
  - **Scores:** unchanged.

## 1.18.0

### Minor Changes

- 0000001: **Publish pre-commit hooks.** `harness-score` (report) and `harness-score-gate` (blocks the push below L2), run at pre-push or manually and pinned to the release.
  
  - **Scores:** unchanged.
- 91b6a48: **Add a `sarif` input to the GitHub Action.** `sarif: harness.sarif` writes the SARIF 2.1.0 report next to the badge, ready for `github/codeql-action/upload-sarif`.
  
  - **Scores:** unchanged.
- e234cf8: **Detect more CI providers.** CI-01, CI-02 and CI-03 now read GitLab `include:` files under `.gitlab-ci/`, Semaphore (`.semaphore/*.yml`), AppVeyor, Cirrus CI (`.cirrus.yml`) and Codefresh (`codefresh.yml`).
  
  - **Scores:** repositories whose pipeline sits in one of these layouts can gain CI Feedback points. No repository loses points.
- c3bd11d: **Add `--codequality` output.** `harness-score --codequality <file|->` writes a GitLab Code Quality report with one issue per failed scored check and a stable fingerprint.
  
  - **Scores:** unchanged. Not available in team mode.
- d423314: **Add `--junit` output.** `harness-score --junit <file|->` writes JUnit XML (one suite per dimension, one testcase per check) for the test-report tab of Jenkins, GitLab, Azure Pipelines, CircleCI and others.
  
  - **Scores:** unchanged. Not available in team mode.
- a852838: **Add `--sarif` output.** `harness-score --sarif <file|->` writes a SARIF 2.1.0 report with one rule per check and one result per failed scored check, ready for GitHub Code Scanning.
  
  - **Scores:** unchanged. Not available in team mode.
  
  - **Anchor:** each finding points at the first existing of `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `README.md` or `package.json`, relative to the Git root. `--sarif -` now suppresses the terminal view and exits 2 when combined with `--json` or `--md -`.
- 8ee2fca: Make the `--json` output a stable contract and explain every check from the command line.
  
  - Every JSON document now starts with `schemaVersion` (1) and `kind` (`report`, `report-diff`, `team`, `team-diff`, `init`, `check-explanation`, `check-list`). Both are new fields: nothing was removed or renamed, so existing consumers keep working. `--json --diff` and team `--diff` now print `kind: "report-diff"` and `kind: "team-diff"` around the same `current`, `baseline` and `diff` keys.
  - A JSON Schema (draft 2020-12) for each document ships in the package under `schemas/v1/` and is published at `https://paladini.github.io/harness-score/schemas/v1/`. Tests validate real output against strict copies of the schemas, so a field cannot ship without a schema entry.
  - Each failed, applicable check now carries `fix`: a paste-ready instruction for an agent or a person, the same on every run. Team reports repeat it on `summary.topFailingChecks`.
  - New `harness-score explain <check>` and `harness-score --list-checks` (both accept `--json`) say what a check looks for and which files count, why it matters to an agent, and how to pass it. The "what it looks for" text is generated from the check table in the English documentation, and a test fails when the two drift apart.
  - New [JSON contract](https://paladini.github.io/harness-score/reference/json-contract) page with the compatibility promise, the conventions for new fields, and the changes that must wait for 2.0.
  
  - **Scores:** unchanged.

### Patch Changes

- 0000002: Docs: add a CI recipes page for GitHub Actions, GitLab, Azure Pipelines, Jenkins, CircleCI, Bitbucket and pre-commit, in all five languages.
- 0000000: **What was and was not tested.** The SARIF, JUnit and Code Quality files validate against their published schemas, and the CI recipes ran as scripts in the vendors' own container images (GitLab through gitlab-ci-local). The recipes were **not** run in real GitLab, Azure DevOps, Jenkins, CircleCI or Bitbucket pipelines, and the SARIF upload to GitHub Code Scanning was not run either; tracked in [#294](https://github.com/paladini/harness-score/issues/294). Scores on 37 public repositories across many stacks are identical to 1.17.0.
- 7015fd9: The GitHub Action's sticky pull-request comment now shows how to fix each newly failing check (title, points and the fix) in a collapsible list, and is posted even when the run fails the `min-level` gate, with a line saying so. Before, a failing gate skipped the comment, and a base branch that could not be scanned or compared failed the whole job. The comment steps now never fail the job: if there is nothing to compare against, the comment is skipped and the gate result stands.
- cbb5c6f: Docs: remove the claim that a sample of the corpus was checked against a blind human review, from the README and the landing page in all five locales. No such review exists yet; the pages now say independent human validation is still open. Requested by Paladini.
- 8e7615b: The browser scorer at `/try/` can now download the result as a 1200x630 PNG card, drawn from the same SVG card the CLI writes with `--card`.
- a260e56: The browser scorer at `/try/` now handles large repositories such as Next.js and VS Code. Bodies are fetched in small batches in the order the scanner asks for them, so checks that stop at their first match no longer pull every candidate file. Next.js dropped from over 5,000 file reads to about 1,400, VS Code from over 1,500 to about 300, and both match the CLI's level and score.

## 1.17.0

### Minor Changes

- 36f2f40: **Recognize more CI providers.** CI-01, CI-02 and CI-03 now read Gitea Actions (`.gitea/workflows/`), Travis CI (`.travis.yml`), Woodpecker (`.woodpecker/*.yaml`, `.woodpecker.yaml`), Drone (`.drone.yml`) and the default Google Cloud Build file, a root `cloudbuild.yaml`. In Travis CI only `before_script` and `script` count as commands.
  
  - **Scores:** repositories whose only pipeline is one of these can gain up to 11 points in CI Feedback. No repository loses points.
- bb111b3: **Read .NET analyzers and centrally declared test SDKs.** SNS-02 had no .NET evidence at all, and SNS-01 only saw `Microsoft.NET.Test.Sdk` when it was written in the test project itself, so solutions that use Central Package Management (`Directory.Packages.props`) or `Directory.Build.props` got no test credit.
  
  - SNS-01 also passes when `Directory.Build.props`, `Directory.Build.targets`, `Directory.Packages.props` or `Packages.props` declares `Microsoft.NET.Test.Sdk` or `MSTest.Sdk`, in a repository that has a real (non-vendored) .NET project.
  - SNS-02 passes on Roslyn analyzers: StyleCop.Analyzers, Roslynator, SonarAnalyzer, Meziantou.Analyzer or Microsoft.CodeAnalysis analyzers in a project or MSBuild props file, `EnableNETAnalyzers`, `AnalysisMode`, `AnalysisLevel` or `EnforceCodeStyleInBuild`, or rule severities (`dotnet_diagnostic.*`, `dotnet_analyzer_diagnostic.*`, `dotnet_code_quality`) in `.editorconfig` or `.globalconfig`. Code-style preferences alone (`dotnet_style_*`) and `TreatWarningsAsErrors` do not count.
  - Vendored trees (`deps/`, `third_party/`, `vendor/`, `external/`) and non-.NET repositories never earn this credit.
  
  - **Scores:** .NET repositories can gain up to 11 points in Sensors & Feedback (Dapper 33% to 39%, Serilog 36% to 41%). No repository loses points.
- 44078a4: **`harness-score init` also writes Gemini CLI and GitHub Copilot hooks, and its output is tighter.** A repository with `GEMINI.md` or `.gemini/` gets `.gemini/settings.json` with an `AfterTool` lint hook; one with `.github/copilot-instructions.md` or `.github/hooks/` gets `.github/hooks/lint-after-edit.json` with a `postToolUse` lint hook. Kiro is left out until its hook format is confirmed.
  
  - **Fast hooks only:** the after-edit hook runs only linters that finish in about a second (eslint, ruff, rubocop, composer lint). Compile-bound ones (clippy, golangci-lint) stay in the `AGENTS.md` checklist instead of stalling every edit.
  - **Less noise in `AGENTS.md`:** dot-directories are no longer listed in the layout, only CI workflows that test, build or lint are named, and a description that is one word, a bare name, a link or a cut-off sentence is dropped.
  - **Correct `dotnet` commands:** they now point at the solution file when it is not at the repository root, and are omitted when the target is ambiguous.
  - **Current deny syntax:** force-push rules use `Bash(git push --force *)`, the form in the current Claude Code docs.
- fafe70e: **Generate the missing harness files with `harness-score init`.** From the score to the fix: `init` reads facts from the repository (package scripts and lockfile, `pyproject.toml`, `go.mod`, `Cargo.toml`, Makefile targets, linter configs, top-level directories, CI workflows) and writes an `AGENTS.md` with the repository's real commands, plus a `.claude/settings.json` with a force-push deny rule, a `.env` read deny rule when such files exist, and a feedback hook that runs the detected formatter or linter.
  
  - **Safe by default:** it only previews, with the evidence for each file and the level before and after (computed on the files it would write). `--write` creates files that do not exist; `--force` is the only way to overwrite; symbolic links are never written through.
  - **No padding:** sections and files without detected facts are left out, so a bare repository can stay below the CTX-02 threshold. What cannot be read from the repository is listed as still needing a human.
  - **Still deterministic:** no LLM, no network, no new runtime dependencies. Scores of existing scans do not change.
- 1c5ab5d: **`harness-score init` writes files for the tools a repository already uses.** A repository with `.cursor/` or `.cursorrules` gets `.cursor/hooks.json` with a lint feedback hook; one with `.codex/` gets `.codex/rules/default.rules` with a `forbidden` force-push rule (HKS-03 reads it). Claude Code stays the default when no tool is visible, and `AGENTS.md` is written either way. Cursor gate hooks need a script, so none is generated.
- 08e9aaf: Add `--conflicts`: an opt-in, informational check that compares `AGENTS.md`, `CLAUDE.md`, Copilot instructions and always-on rules and reports contradictions with file and line (package manager, indentation, runtime version, labelled test/lint/build commands). Requested by a Product Hunt commenter. It never changes the score, the level or the exit code; the JSON report gains an optional `conflicts` field. Programmatic API: `score(root, { conflicts: true })`.
- 74b8947: **Recognize C projects built with Make or autotools.** C/C++ was only detected through `CMakeLists.txt`, `meson.build`, Conan or vcpkg, so Lua, jq, zstd, Redis and git earned no compiler credit for SNS-03 and no test credit for SNS-01.
  
  - A root `Makefile`, `GNUmakefile`, `configure.ac` or `Makefile.am` identifies a C/C++ project when at least three non-vendored `.c`/`.cc`/`.cpp`/`.cxx` files exist. A bare `Makefile` only counts when no other ecosystem manifest (`package.json`, `pyproject.toml`, `go.mod`, a .NET project and so on) owns the root, because many JavaScript and Python repositories use a Makefile as a task runner. Autotools files are C-specific and need no such guard.
  - SNS-01 passes on a `check:`, `test:`, `tests:` or `unittest:` target in the root Makefile, or `TESTS =` / `check-local:` in `Makefile.am`.
  - SNS-03 gives the usual compiler-enforced credit to these projects, as for CMake projects.
  
  - **Scores:** C repositories using Make or autotools can gain up to 8 points in Sensors & Feedback (measured against 1.16.0: jq 30% to 37% and Redis 34% to 40%, both including the other corrections in this release, zstd 31% to 37%, Lua 16% to 20%). No repository loses points.
- e911cf1: **Read Swift, Dart/Flutter, C/C++, Elixir, Scala and Terraform sensors.** None of these stacks could pass SNS-01 to SNS-04 on its own tooling, and Kotlin, Swift, Scala, Dart, Elixir, C/C++ and PHP test files were not counted by SNS-05.
  
  - SNS-01: SwiftPM `testTarget`, `.xctestplan`, Dart `test`/`flutter_test`, CTest and Meson `test()`, ExUnit `test/*_test.exs`, Scala test frameworks (ScalaTest, MUnit, utest, specs2, ZIO Test, mill TestModule) and Terraform `*.tftest.hcl`.
  - SNS-02: SwiftLint, clang-tidy, Dart analyzer (`analysis_options.yaml`), Credo, scalafix/Scalastyle, TFLint, checkov and trivy configs.
  - SNS-03: Swift, Dart, C/C++ and Scala count as compiler-enforced; Elixir needs Dialyzer.
  - SNS-04: swift-format/SwiftFormat, clang-format, scalafmt, `mix format` (`.formatter.exs`), `dart format` and `terraform fmt`.
  - SNS-05: `*Test(s).kt|swift|php`, `*Spec|Suite|Test(s).scala`, `*_test.dart|exs|c|cpp`, `*.tftest.hcl` and a `Tests/` directory.
  - Vendored trees (`deps/`, `third_party/`, `vendor/`, `external/`) never earn C/C++ credit.
  
  - **Scores:** repositories on these stacks gain up to 14 points in Sensors & Feedback. No repository loses points.
- 85ec7d9: A repository can now declare `"reportOnly": true` in its own `.harness-score.json`: it is still scanned, scored, listed and counted in team averages, but a level below `--min-level` does not fail the run. Terminal, Markdown, JSON (`enforcement`) and team reports say that the minimum was not enforced and why, and the GitHub Action follows the same decision and exposes it as the `enforced` output. CI owners can ignore the declaration with `--enforce-min-level` or the Action input `enforce-min-level`. Invalid configuration and incomplete gated scans still exit 2, and repositories without the key behave as before. Older versions reject the new key, so upgrade every pinned CLI and Action before committing it.
  
  Thanks to [William Silva](https://www.linkedin.com/in/williamsilva2005/) for suggesting this in [#216](https://github.com/paladini/harness-score/issues/216).
- 4278e5c: **Read Ruby and .NET sensors.** Both ecosystems were detected, but no Ruby or .NET project could pass SNS-01 or SNS-04 on its own tooling.
  
  - SNS-01 passes on `.rspec`, an RSpec, Minitest or test-unit gem in the root `Gemfile`, or a `.csproj` that references `Microsoft.NET.Test.Sdk` or uses `MSTest.Sdk`.
  - SNS-02 also reads the `rubocop`, `rubocop-rails-omakase` and `standard` gems.
  - SNS-04 credits RuboCop and Standard, `dotnet format` for C# and Visual Basic projects (built into the .NET SDK, like `gofmt`), and `ruff.toml`, which previously counted only when written as `[tool.ruff]` in `pyproject.toml`.
  - SNS-05 counts `*_test.rb` and `*Test.cs`/`*Tests.cs` files outside a `test/` directory.
  
  - **Scores:** Ruby repositories can gain up to 16 points in Sensors & Feedback, .NET up to 11, and Python repositories using `ruff.toml` 3. No repository loses points.
- 7a646f0: **Read Ruby static type checkers.** SNS-03 had no Ruby evidence, so Ruby projects that use Sorbet or Steep got no type-checking credit.
  
  - SNS-03 passes on `sorbet/config`, a `Steepfile`, or `sorbet`, `sorbet-static`, `sorbet-static-and-runtime` or `steep` declared in the root `Gemfile` or as a dependency in a root `.gemspec`, in a repository that has a Ruby `Gemfile`.
  - `sorbet-runtime` alone does not count (it only checks types at run time), and commented-out gems do not count.
  
  - **Scores:** Ruby repositories with Sorbet or Steep gain up to 4 points in Sensors & Feedback (Shopify/tapioca 44% to 48%). No repository loses points.
- 125d3d8: Make the score easy to share. `--card <file>` writes a 1200×630 SVG share card for your own repository (level, level name, score and the six dimensions) that follows the viewer's light or dark mode. `--badge-snippet` prints the README badge markdown and a ready-to-commit workflow that keeps the badge current, using the repository's `origin` remote when it is on GitHub. Both run locally: no network, no new dependencies. Also exported from the programmatic API as `renderCard` and `renderBadgeSnippet`.
- 001b542: Team mode can now compare against an earlier run. Save a team report with `harness-score --repos ~/work --json > last-month.json`, then run `harness-score --repos ~/work --diff last-month.json` to see which repositories improved or regressed, which checks now fail or were fixed in each, how the level spread shifted, and which fixes now reach more or fewer repositories. `--json` and `--md` include the comparison too. If the two runs used different versions of `harness-score`, the report warns that part of the movement may come from the scoring model. `computeTeamDiff` is exported for programmatic use.
- 75c004d: Team mode can group repositories by team. `--teams teams.json` reads `{"teams": {"Payments": ["api", "ledger"]}}` (repository folder names) and adds a per-team average, lowest level and level spread to the terminal, Markdown and JSON reports. Repositories listed under no team appear as "Unassigned", and a listed name that was not scanned is flagged. `groupTeamReport` and `readTeamsFile` are exported.
- c3b415d: Team mode can keep a history. `--history <dir>` saves each run as `<dir>/YYYY-MM-DD.json` (plain files you own; a second run on the same day replaces that day's file) and, when no `--diff` is given, compares the run with the latest earlier snapshot. A weekly CI job therefore shows what moved since last week with no extra flag. `saveSnapshot`, `latestBefore` and `loadSnapshots` are exported for programmatic use.
- a291a5d: Team mode can write one self-contained HTML report. `--html report.html` shows the level spread, teams, what moved since the baseline, the fixes that help the most repositories and, with `--history`, the average score over time. The page has no scripts and loads nothing from the internet, so it can be emailed, attached to a ticket or opened offline; every repository and team name is escaped. `renderTeamHtml` is exported.
- b083808: **Credit sensors configured inside workspace packages, and ignore vendored .NET projects.** Monorepos that keep tests, linters and type checks in each package (`packages/*`, `apps/*`, `services/*`, `libs/*`, `pkgs/*`, `crates/*`, workspace globs from `package.json`, `pnpm-workspace.yaml`, `Cargo.toml` and `go.work`) earned nothing for them because SNS-01 to SNS-04 only looked at the repository root.
  
  - When SNS-01 to SNS-04 fail at the root, they are retried inside each workspace package (at most 24, sorted) with the same evidence rules; the evidence names the package. A root pass is never replaced.
  - Repositories with no manifest at the root (for example `backend/` + `frontend/`) are read one level down.
  - `examples/`, `fixtures/`, `docs/`, vendored trees, hidden folders and packages nested deeper than the workspace folder are ignored. Gradle keeps its own multi-module logic.
  - A `.sln` or `.csproj` under `deps/`, `third_party/`, `vendor/` or `external/` no longer makes a repository a .NET repository, which previously gave it a free SNS-03 and SNS-04 pass.
  
  - **Scores:** two directions. Monorepos with per-package tooling gain up to 14 points in Sensors & Feedback (dart-lang/http 30% to 45% against 1.16.0). Repositories whose only .NET marker is vendored lose SNS-03 and SNS-04 credit they never earned (on its own this took Redis from 34% to 30%; the Make and autotools credit in this same release lifts it to 40%); a repository that also has a real `.sln` or `.csproj` outside the vendored folders keeps it. No point values or level thresholds change.

### Patch Changes

- 1129ee6: An invalid minimum level no longer passes the gate. The GitHub Action now exits 2 when `min-level` is not an integer from 0 to 4: values such as `L2`, `2.0` or an empty string used to print a shell warning and enforce nothing. In the CLI, `--min-level ""` was read as 0 and now exits 2 too. If a workflow fills the value from a variable that can be empty, set it to `0` to keep reporting without a minimum.
- 7901a37: Fix the `--card` share card for long repository names: the title now shrinks and truncates so it stays left of the divider, including names with wide capitals or non-Latin characters.
- 69b1399: CI-02 no longer counts the shell `test` builtin as a test run. A workflow whose only "test" was a condition such as `test -f dist/index.js`, `if test -n "$CI"` or `test -z "$(gofmt -l .)"` passed with `CI invokes tests ("test")`. The builtin at command position is now skipped, so `make test`, `turbo run test` and other task-runner invocations still count, and the evidence names the real test command when both appear.
  
  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change in [#161](https://github.com/paladini/harness-score/pull/161).

  - **Scores:** A pipeline whose only "test" was such a condition loses CI-02's points; in the State of Harness sample, 2 of 90 repositories dropped with no level change. Nothing else changes.
- 5661422: CI-03 no longer reads "directory" as a Rector run. The `rector` pattern had no word boundaries, so any CI command containing "directory" or "director", such as `dotnet test --results-directory TestResults` or `uv run --directory api pytest`, passed with `CI invokes static checks ("rector")` even when nothing lint-related ran. It now matches `rector` as a whole word, like `pint`, `phpcs` and `ecs` already do.
  
  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change in [#223](https://github.com/paladini/harness-score/pull/223).

  - **Scores:** A pipeline whose only "lint" was such a command loses CI-03's 3 points (kubernetes-sigs/kind 44% to 41%, no level change). Nothing else changes.
- f600021: CI-02 and CI-03 now read command lists written at the same indent as their key, a common YAML style in GitLab CI, Buildkite and Bitbucket Pipelines (`script:` followed by `- npm test` in the same column). Those pipelines were reported as running no tests or lint, losing up to 7 points.
- 96503ca: HYG-05 now recognizes other common license file names at the repository root: per-license files such as `LICENSE-MIT` and `LICENSE-APACHE` (the usual dual-license layout in Rust projects), `LICENCE`, `UNLICENSE`, `LICENSE.rst` and lowercase spellings. Those repositories were reported as having no license.
- 494e72b: HYG-08 no longer fails a Codex MCP server that reads its headers from the environment. Values in `[mcp_servers.<id>.env_http_headers]` name environment variables, so `X-Api-Key = "SVC_KEY"` there is not a literal credential. A value there that cannot be a variable name still fails, and so does a literal in an `http_headers` table.
- d29c435: Scans no longer slow down on a `phpstan.neon` or `.codex/config.toml` that contains thousands of consecutive blank lines. Matching took quadratic time, so a file of a few hundred kilobytes could stall a scan. Results are unchanged.
- c27f46e: A closed pipe no longer crashes the CLI. `harness-score | head`, `harness-score --json | jq -r .level.name | head -1` and similar used to print a Node `EPIPE` stack trace on stderr when the reader exited before the report was written; the command now ends quietly with its normal exit code. Output and scores are unchanged.
- 8f051f8: Docs: the README and the npm README now show `harness-score init` and the team flags `--teams`, `--html` and `--history`, which were only documented in the guide. Docs only; scores and check behavior are unchanged.
- cf8dedc: New (beta): score any public GitHub repository in your browser at `/try/` on the project site, with no install. This page is a beta that has only been checked on the fixtures and this repository so far. The page bundles the same scanner the CLI runs, reads the repository's file list and the files the checks inspect from GitHub, and reports the level, score and top fixes. The result matches the CLI for the same commit (tests compare both on the fixtures and this repository). This mode uses the network; the CLI still runs fully local. Share a result with `/try/?repo=owner/repo`.
- 7ebc751: Add a "Supported stacks" guide page in all five locales: what earns test, lint, type and formatter credit for 14 stacks, how monorepos and vendored folders are handled, platforms, and what is not covered yet. Docs only; scores and check behavior are unchanged.

### Maintenance (dev-only)

- Pin the dev dependency `@types/node` to `^18.19.0`, the Node floor in `engines`, so type checking only sees APIs that exist on the oldest supported Node. No change to the published package.
- Dependabot now ignores major updates of `tsup` and `@types/node`. tsup 9 needs Node 22.18 or newer, and the CLI keeps supporting Node 18, so the build and the Node 18 CI job stay as they are. No change to the published package.
- Dev dependencies: `@changesets/cli` 3.1.0 → 3.2.0 and `@types/node` 26.6.11 → 26.6.12 (supersedes Dependabot #166). Build tooling and type definitions only; no change to the published package, runtime behavior or scores.
- Update the dev-only `semver` dependency to 7.8.6 in the lockfile, which fixes a regular-expression denial of service in range parsing ([GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)). `semver` is only reached through `@changesets/cli` and `@arethetypeswrong/cli`, so it is not part of the published package or its runtime dependencies and nothing changes for users.

## 1.16.0

### Minor Changes

- 09ff3b0: Recognize JetBrains Junie as a 13th tool (`junie`). The legacy `.junie/guidelines.md` counts as a context guide (CTX-01/02), and `.junie/AGENTS.md` keeps counting as a nested `AGENTS.md` rule (CTX-03..06), as in 1.15.0; `.junie/rules/*.md` and the legacy `.junie/guidelines/` folder count as always-on rules; `.junie/skills/*/SKILL.md`, `.junie/commands/*.md`, `.junie/agents/*.md` and `.junie/mcp/mcp.json` count as skills, commands, subagents and MCP config. Junie subagents take their name from the file name, so AGT-02 only needs a `description`. Junie's project hooks file (`.junie/config.json`) is ignored by Junie unless passed with `--config-location`, so it is not read. User-level `~/.junie/` folders map to the same paths for the effective score. Part of [#44](https://github.com/paladini/harness-score/issues/44).
- 8da90fe: Recognize Kilo Code as a 14th tool (`kilo`), in place of Roo Code, whose extension shut down on 2026-05-15. `.kilo/rules/*.md` (and legacy `.kilocode/rules/`) count as always-on rules; `.kilo/skills/*/SKILL.md`, `.kilo/commands/*.md` (and legacy `.kilocode/workflows/`), `.kilo/agents/*.md` and the `mcp` key of `kilo.json[c]` or `.kilo/kilo.json[c]` count as skills, commands, subagents and MCP config. Kilo agents are named after their file, so AGT-02 only needs a `description`. Kilo plugins (`.kilo/plugin/`) are code and only identify the tool, like OpenCode's. Part of [#44](https://github.com/paladini/harness-score/issues/44).
- e8a3eb3: Detect Windsurf's legacy Cascade hooks file, `.windsurf/hooks.json`, without scoring it. Cascade was removed from Devin Desktop, whose Devin Local agent runs `.devin/hooks.v1.json` (and offers to migrate Windsurf hooks there), so these hooks may never run; the file only identifies Windsurf and does not count toward HKS-01..05. Part of [#44](https://github.com/paladini/harness-score/issues/44).
- 31955cd: **HKS-03 now accepts declarative guardrails, not only gate hooks.** The check is renamed "Risky operations are gated" and passes on a gate hook (as before) or on a committed permission or sandbox rule that the tool enforces without running repository code: Claude Code `permissions.deny` / `permissions.ask` or `sandbox.enabled: true` in `.claude/settings.json`, Codex `.codex/rules/*.rules` with a `prefix_rule` whose decision is `forbidden` or `prompt`, OpenCode `ask`/`deny` permission rules in `opencode.json(c)` (V2 `permissions` or V1 `permission`, global or per agent), and Kiro `.kiro/settings/sandbox.json` with `"enabled": true`. Points, dimension totals and level thresholds are unchanged, so no score goes down; a repository that already declared such rules but had no gate hook gains HKS-03's 4 points. In the 5,979-repository study corpus, 36 repositories (0.6%) gain 3 to 4 points and 2 move from L3 to L4. Rules kept outside the repository (Kiro `permissions.yaml`, user-level Grok Build rules) are not read. Fixes [#181](https://github.com/paladini/harness-score/issues/181), reported by [@paladini](https://github.com/paladini) from the December 2026 tool-support audit.
- **Scores:** files under `.junie/` (except `.junie/AGENTS.md`, already read as a nested rule), `.kilo/`, `.kilocode/rules/`, `.kilocode/workflows/`, and `kilo.json` or `kilo.jsonc` in any folder, were not read before 1.16.0 (`.junie/playbook.md`, `.junie/config.json` and Kilo plugins only identify the tool). They now go through the same quality checks as every other tool's files, so a repository that already has them can lose points where they fall short: an always-on rule added to rules that are all always-on (CTX-05), a rule over 500 lines (CTX-06), a `SKILL.md` without `name`/`description` front matter (SKL-02) or with a description under 40 characters (SKL-04), a subagent without a `description` (AGT-02), credential-like text in a guide, rule, skill, command or subagent (HYG-06), or credentials or invalid JSON in MCP config such as `.junie/mcp/mcp.json` or `kilo.json` (HYG-04/08; `kilo.jsonc` may hold comments). Repositories without Junie or Kilo files are not affected by this.

### Patch Changes

- A repository whose only nested `AGENTS.md` is `.junie/AGENTS.md` no longer lists Codex and Devin among the detected tools. The file still counts as a nested rule, so scores are unchanged.
- When several hook configs tie on depth, one with a gate hook now wins over one with only feedback hooks, even if the feedback-only config has more events. Before, adding another tool's feedback-only hooks next to a gate-only config swapped HKS-03 (4 pts) for HKS-04 (2 pts). With default rules scores can only go up; a repository that turns `HKS-03` off and has a gate-only and a feedback-only config side by side can lose HKS-04 (2 pts).
- When several hook configs tie on depth and gate/feedback coverage, the one whose hook scripts all exist now wins before the one with more events. Before, adding a second tool's hooks whose script was missing (for example a `.cursor/hooks.json` or a Kiro hook folder with more events next to a working `.claude/settings.json`) could replace a working config and fail HKS-05. Scores can only go up.
- c4bd825: Docs and fix hints now name every supported tool. After 1.15.0 several reference pages still described the 1.14 tool set: the check reference (CTX-03/04/05, SKL-01, SKL-03, AGT-01, HKS-01/03/04, HYG-04), the dimension table in Metrics & Codes, the maturity model's tool list and the multi-harness guide (OR-semantics examples, hook selection rule, the "sparse column" tip that still said Cline and Antigravity hooks are not read, and the user-scope table, which lacked Gemini CLI). All five locales now list the Gemini CLI, Kiro and Grok Build (`.grok/`) paths and the Antigravity, Cline, Gemini CLI and Kiro gate and feedback events. CLI remediation hints for CTX-03, SKL-01, SKL-03, AGT-01 and HYG-04 mention the same paths, and the npm package description no longer calls the scanner "Cursor-flagship, expanding to other tools". Scores and check behavior are unchanged.

## 1.15.0

### Minor Changes

- c4a7d6d: **Hooks: recognize Antigravity and Cline hooks, detect OpenCode plugins.** HKS-01..05 now read Antigravity's `.agents/hooks.json` (named hooks with an optional `enabled` flag; `PreToolUse` is a gate, `PostToolUse` and `Stop` are feedback) and Cline's file-per-event hooks in `.cline/hooks/` and `.clinerules/hooks/` (`PreToolUse`, or `PreToolUse.ps1` on Windows; `PreToolUse` is a gate, `PostToolUse` and `TaskComplete` are feedback). User scope adds `~/.gemini/config/hooks.json`, `~/.cline/hooks/` and `~/Documents/Cline/Hooks/`. OpenCode plugins in `.opencode/plugins/*.{ts,js}` (and `~/.config/opencode/plugins/`) now identify OpenCode, but are not scored as hooks because they are code with no declarative contract. Repositories that only had these hooks can score higher on the Hooks & Guardrails dimension; nothing else changes. Fixes [#178](https://github.com/paladini/harness-score/issues/178), part of [#44](https://github.com/paladini/harness-score/issues/44).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#178](https://github.com/paladini/harness-score/issues/178).
- 44f3799: Recognize Codex custom subagents and rules. Standalone TOML agents in `.codex/agents/*.toml` (and `~/.codex/agents/` for the effective score) now count toward AGT-01, and AGT-02 reads their top-level `name` and `description` keys. Starlark execpolicy files in `.codex/rules/*.rules` (and `~/.codex/rules/`) identify Codex in `detectedHarnesses` but are not scored yet; scoring command-permission rules is tracked in [#181](https://github.com/paladini/harness-score/issues/181). Fixes [#176](https://github.com/paladini/harness-score/issues/176).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#176](https://github.com/paladini/harness-score/issues/176).
- 69aecd8: **Gemini CLI is now a supported tool (`gemini-cli`).** The scanner reads the project files documented by Gemini CLI: hooks and `mcpServers` in `.gemini/settings.json`, subagents in `.gemini/agents/*.md`, custom commands in `.gemini/commands/**/*.toml` (subfolders are namespaces), and skills in `.gemini/skills/*/SKILL.md`. Hooks reuse the matcher-group schema shared with Claude Code: `BeforeTool` counts as a gate (HKS-03), `AfterTool` and `AfterAgent` as feedback (HKS-04), and `$GEMINI_PROJECT_DIR/...` script paths resolve for HKS-05. A `settings.json` without a `hooks` or `mcpServers` key still identifies the tool but is not scored as a hooks or MCP config. Nested `GEMINI.md` files are now attributed to Gemini CLI; a root `GEMINI.md` detects both Gemini CLI and Antigravity, as before. With `--scope user`, `~/.gemini/{skills,commands,agents}/`, `~/.gemini/settings.json` and `~/.gemini/GEMINI.md` are read too. Repositories without `.gemini/` files score the same as before. Fixes [#177](https://github.com/paladini/harness-score/issues/177); part of [#44](https://github.com/paladini/harness-score/issues/44). Thanks to [@paladini](https://github.com/paladini) for reporting this in [#177](https://github.com/paladini/harness-score/issues/177).
- 2e61b78: **Kiro and Grok Build (`.grok/`) support.** Two new tool ids, `kiro` and `grok-build`, read each tool's documented project files through the existing checks (no new check IDs, points or thresholds):
  
  - **Kiro:** steering in `.kiro/steering/*.md` (no front matter means always-on; `inclusion: fileMatch` counts as scoped), skills in `.kiro/skills/*/SKILL.md`, workflows in `.kiro/workflows/*.{json,yaml,yml}`, custom agents in `.kiro/agents/*.{md,json}` (the path is the agent's name, so only a description is required), hooks in `.kiro/hooks/*.json` (`PreToolUse` and `PermissionRequest` count as gates, `PostToolUse`, `PostFileSave`, `Stop` and `SubagentStop` as feedback), and MCP in `.kiro/settings/mcp.json`. `.kiro/specs/`, `.kiro/settings/sandbox.json` and the shared `.agents/skills/` identify Kiro without scoring. User-level `~/.kiro/` steering, skills, agents, workflows and MCP count toward the effective score.
  - **Grok Build terminal UI:** rules in `.grok/rules/*.md` (always-on, since Grok strips rule front matter), skills in `.grok/skills/*/SKILL.md`, and `[mcp_servers.*]` in `.grok/config.toml`. `.grok/hooks/`, `.grok/plugins/` and `.grok/sandbox.toml` identify Grok Build but are not scored until its hooks format is documented. `.cursor/` keeps counting as before.
  
  Reports now print the current tool names: `Cursor / Grok Build`, `Devin Local`, `Windsurf (legacy)`, `Kiro` and `Grok Build (.grok/)`. JSON tool ids are unchanged. Repositories with Kiro or `.grok/` files can score higher; nothing scores lower. Fixes [#180](https://github.com/paladini/harness-score/issues/180), part of [#44](https://github.com/paladini/harness-score/issues/44).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#180](https://github.com/paladini/harness-score/issues/180).

### Patch Changes

- 9886a00: docs: correct the multi-harness support matrix against vendor docs as of December 2026. `.gemini/rules/` and `.zed/commands/` are marked as undocumented paths the scanner still reads; the Windsurf row is labelled as now Devin Desktop; and the sparse-columns tip lists which tools have no scanned hook format. Scanner behavior and scores are unchanged. Closes [#175](https://github.com/paladini/harness-score/issues/175).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#175](https://github.com/paladini/harness-score/issues/175).
- **Adding another tool's hooks can no longer lower HKS-03 or HKS-04.** When several hook configurations sit at the same depth, the scanner now prefers the one that covers a gate (HKS-03) and a feedback hook (HKS-04) before the one with the most events. Before, a Gemini CLI, Kiro, Antigravity or Cline config with more events but no gate could replace a Claude Code config that had one. Kiro keeps one hook per file in `.kiro/hooks/`, so the valid files of that folder are now scored together as one configuration, without `ignored-hook-config` warnings. Repositories with a single hook configuration score the same as before; a repository whose second configuration covers a check the first one missed can only go up.
- 929c978: **Docs: the multi-harness support matrix is now generated from the scanner's registry.** Every path spec in `registry.ts` carries its matrix label, an example path, the vendor page it was checked against and a verified-on date. `npm run docs:matrix` renders the table in all five locales, with a new column linking each tool's vendor docs and the date they were checked, and `npm test` fails when the table drifts from the registry or when a path regex stops matching its documented example. No scanner behavior changes. Fixes [#182](https://github.com/paladini/harness-score/issues/182).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#182](https://github.com/paladini/harness-score/issues/182).
- 49d4e92: **Docs: current tool names and a precise support claim.** The README, npm README, landing page and multi-harness guide (all five locales) now say "Cursor / Grok Build" (Cursor was renamed Grok Build on 2026-11-30 and still reads `.cursor/`) and fold Windsurf/Cascade into "Devin Local (including legacy Windsurf files)" (Windsurf became Devin Desktop on 2026-06-02). The "works across any tool" wording is replaced by what is actually true: native config per supported tool (12 with this release), tool-agnostic checks for any tool that reads `AGENTS.md`, and a link to the dated support matrix for per-tool coverage. No scanner behavior changes. Fixes [#174](https://github.com/paladini/harness-score/issues/174).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#174](https://github.com/paladini/harness-score/issues/174).
- 7c20ea1: **Scanner: widen vendor path specs and attributions.** Rules in Cursor / Grok Build rule subfolders (`.cursor/rules/frontend/x.mdc`) and OpenCode agents in subfolders (`.opencode/agents/team/reviewer.md`) now count. Cline workflows in `.cline/workflows/*.md` and `.clinerules/workflows/*.md` count as commands, and shared `.agents/skills/` now also identifies Cline. Devin Local's legacy `.windsurf/skills/*/SKILL.md` counts as skills. Continue PR checks in `.continue/checks/*.md` and `.agents/checks/*.md` identify Continue but are not scored yet (scoring declarative PR sensors is tracked in [#181](https://github.com/paladini/harness-score/issues/181)). Repos using these paths can only gain points. Fixes [#179](https://github.com/paladini/harness-score/issues/179).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#179](https://github.com/paladini/harness-score/issues/179).
- **Maintenance: a monthly vendor docs review.** On the 1st of each month a workflow opens a "Vendor docs review" issue with a checklist of every supported tool's official docs, so renamed paths and new formats are caught early. A test fails when a tool in the registry has no entry in the checklist. No scanner behavior changes. Fixes [#183](https://github.com/paladini/harness-score/issues/183).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#183](https://github.com/paladini/harness-score/issues/183).

## 1.14.0

### Minor Changes

- 89ef6e7: **Team mode: one command for every repository you own.** Pass several paths, or `--repos <dir>` to scan every Git repository directly inside a folder, and get one report for the whole team:
  
  ```bash
  npx harness-score --repos ~/work                 # every Git repo in ~/work
  npx harness-score ./api ./web ./mobile           # an explicit list
  npx harness-score --repos ~/work --md team.md    # a Markdown report to share
  npx harness-score --repos ~/work --min-level 2   # CI: fail if any repo is below L2
  ```
  
  - A table with each repository's level, score and detected AI tools.
  - The level spread (L0 to L4), the average score and the lowest level.
  - **Fixes with the widest reach**: the failing checks that recur across the most repositories, each with its fix, so one change can lift many repos at once.
  - `--json` for dashboards, `--md` for a report you can paste into a doc or issue, and `--min-level` to gate CI on every repository.
  
  Each repository is scanned exactly as a single run scans it, with its own `.harness-score.json`. When repositories configure different gates, pass `--gate` so they are all measured the same way. Still deterministic, local and free: no LLM calls, no network, no account.

## 1.13.2

### Minor Changes

- Compare literal npm script mentions in root instructions with the root package manifest in informational reference reports, without executing commands or treating examples as broken.

  Thanks to [@gabriee7](https://github.com/gabriee7) for contributing this change in [#153](https://github.com/paladini/harness-score/pull/153), built on their reference checker from [#115](https://github.com/paladini/harness-score/pull/115).
- SNS-01 recognizes Rust functions marked with `#[test]` in Cargo projects' `src/` files. `#[cfg(test)]` alone does not count. Crates whose tests live next to their code no longer require a `tests/` directory to receive credit. Attributes inside comments and string literals do not count. This is static evidence, not a guarantee that Cargo discovers or runs a test.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change in [#138](https://github.com/paladini/harness-score/pull/138).

### Patch Changes

- 2bce1e2: Require a Rust `#[test]` function for SNS-01; `#[cfg(test)]` alone no longer earns test evidence.

  Thanks to [@paladini](https://github.com/paladini) for identifying this scoring false positive in [#163](https://github.com/paladini/harness-score/pull/163).
- Make CI-04 remediation reuse a detected Node.js test script and package manager while preserving the general fallback for other repositories.
- Show locations and evidence for a bounded set of ambiguous references in terminal and Markdown reports, so readers can review them without treating examples as broken.

  Thanks to [@gabriee7](https://github.com/gabriee7) for contributing this change in [#150](https://github.com/paladini/harness-score/pull/150), built on their reference checker from [#115](https://github.com/paladini/harness-score/pull/115).
- Clarify that detected harness names reflect recognized artifact paths, including shared paths, and do not establish active tool usage. The detected tools and score are unchanged.

  Thanks to [@diegomfloripa](https://github.com/diegomfloripa) for raising the original question about shared skill paths, which led to [#116](https://github.com/paladini/harness-score/issues/116) and [#155](https://github.com/paladini/harness-score/pull/155).
- Run sticky pull-request comments on GitHub's Node.js 24 action runtime in both GitHub Action entrypoints. Self-hosted runners need GitHub Actions Runner v2.327.1 or later for this step.

  Thanks to [@dependabot](https://github.com/apps/dependabot) for proposing the update in [#42](https://github.com/paladini/harness-score/pull/42).
- Avoid false HKS-05 failures for leading shell environment assignments and recognized output paths.
- Correct HKS-05 evidence and guide text to distinguish filesystem presence from Git-tracked hook scripts.
- Add a documented local example for summarizing recurring findings across complete, comparable JSON reports.
- Add filesystem-level regression cases for reported PHP, Buildkite, and Gradle Kotlin DSL detection gaps, with positive and negative scan outcomes.

  Thanks to [@andersonRogani](https://github.com/andersonRogani) for reporting a PHP detection gap in [#72](https://github.com/paladini/harness-score/issues/72).
  Thanks to [@diegomfloripa](https://github.com/diegomfloripa) for reporting a Buildkite detection gap in [#113](https://github.com/paladini/harness-score/issues/113).
  Thanks to [@romulofreires1](https://github.com/romulofreires1) for reporting a Gradle Kotlin DSL detection gap in [#132](https://github.com/paladini/harness-score/issues/132).
- 7ddd0bd: Clarify the Rust test evidence recognized by SNS-01 across all guide locales.

## 1.12.5

### Patch Changes

- bd26d87: Detect configured tests, linters, formatters, and JVM or Android plugins in Gradle Kotlin DSL projects. Resolve applied plugin aliases and JUnit or Kotlin Test dependencies from the default version catalog, and follow literal directory mappings for declared subprojects.

  Thanks to [@romulofreires1](https://github.com/romulofreires1) for reporting the missing Gradle Kotlin DSL signals.

## 1.12.4

### Patch Changes

- d204a70: Frontmatter values that wrap onto indented lines are now read in full. A skill or subagent `description:` that started on the line after the key read as empty, so SKL-02 and AGT-02 reported it missing, and one that wrapped after a few words was cut to its first line, which could fail SKL-04's 40-character bar. The parser reads indented continuations in plain and quoted values and excludes YAML comments outside the value. A key followed by a list or a nested map still reads as empty.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.

## 1.12.3

### Patch Changes

- 1f1b2cd: HYG-02 and HYG-03 now check that `.gitignore` really ignores each env file. Before, any line starting with `.env` counted, so a `.gitignore` listing only `.envrc` or `.env.local` passed both checks, and a committed `.env` was reported as covered. Patterns now follow gitignore rules (wildcards, `**`, root-anchored `/.env`, `!` negation and ignored directories), and HYG-03 names the env files that no pattern matches.

  HYG-03 also reads the git index (including split and sparse indexes) and fails on env files git already tracks, since `.gitignore` doesn't untrack a committed file. If the scan root is in a git repository whose index can't be read or fails its checksum, HYG-03 fails instead of trusting `.gitignore`. Scan contexts expose this as an optional `ScanContext.isTracked()`.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.

## 1.12.2

### Patch Changes

- 15b7f1b: CI-04 now recognizes every main config name lefthook reads: `lefthook` or `.lefthook` with a `.yml`, `.yaml`, `.toml`, `.json` or `.jsonc` extension at the root, and the undotted `lefthook.<ext>` names in `.config/`. Before, only `lefthook.yml` and `.lefthook.yml` counted. The evidence now names the file that was found.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
- e25494d: CTX-02 no longer counts `#` comment lines inside code blocks as headings. An AGENTS.md with no real headings but a fenced shell snippet such as `# install` used to pass the "≥2 headings" bar. Headings are now read with the same Markdown scanner the reference check uses, so code blocks, HTML comments and frontmatter are skipped, and setext headings (a line underlined with `===` or `---`) also count.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
- 67c774f: HYG-07 now accepts `pdm.lock` and `pylock.toml` (the PEP 751 standard lockfile) for Python projects, and `npm-shrinkwrap.json` for Node projects. Before, a project locked with one of these failed with "Manifest present but no lockfile". npm v12 no longer reads `npm-shrinkwrap.json`, so it only locks installs on npm 11 and earlier; the check catalog notes this.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
- 677a18e: SNS-04 now recognizes every config file name Prettier documents, including `.prettierrc.json5`, `.prettierrc.mjs` and the TypeScript forms (`.prettierrc.ts`, `prettier.config.mts`, and so on). Before, these only passed when `prettier` was also listed in the root `package.json`, which misses monorepo packages and non-Node repos.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.

## 1.12.1

### Patch Changes

- ade2841: HYG-08 now accepts each MCP client's documented secret syntax, not only `${VAR}`: `${VAR:-}` (Claude Code), `${env:VAR}` (Cursor, VS Code), `${input:id}` (VS Code), `{env:VAR}` (OpenCode), and `${{ secrets.NAME }}` (Continue). Codex keys such as `bearer_token_env_var` hold a variable name, and VS Code `inputs` only declare prompts, so neither is read as a literal credential anymore. A non-empty `${VAR:-value}` fallback on a credential still fails, since the fallback is a committed literal.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.

## 1.12.0

### Minor Changes

- 37b0930: Detect Buildkite YAML pipelines and inspect their `command` and `commands` steps for CI test and lint checks.


  Thanks to [@diegomfloripa](https://github.com/diegomfloripa) for reporting this false negative.

## 1.11.0

### Minor Changes

- 61f4ab4: Add an opt-in reference check. `harness-score --references` (or `score(root, { references: true })`) verifies that the files, directories, glob patterns and Markdown anchors cited in `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` (plus a root `AGENT.md` or `AGENTS.local.md`, the same project guides CTX-01 accepts), scoped rules, skills and OpenSpec documents exist in the repository, and reports each occurrence with its position and one of five states: consistent, inconsistent, not evaluable, not supported or ambiguous. A missing target is inconsistent only when a Markdown link or a rule scope field names it; a missing path written in inline code or a code block is ambiguous, because code does not show that the path is meant as a target. A missing anchor is not supported when an `<a name>` or `<a id>` tag declares it, and inconsistent otherwise. The result is informational: it appears as a separate terminal and Markdown section and as the optional `references` field of the JSON report, and it never changes the score, the level, the checks or the exit code. Without the flag the output is unchanged. The same section also recognizes an OpenSpec structure and reports three independent properties: whether the structure exists, whether each active document has minimum content, and the states of the references those documents contain; archived changes are counted but not assessed. Every outcome carries a documented rule id (exported as `RULES`), and `packages/cli/REFERENCE-CHECK.md` specifies the exact behavior.


  `ScanContext` gains two optional read-only methods: `hasDirectory(relPath)` reports whether any scanned file lives under a directory (empty directories are not detected), and `matchingGlob(pattern)` returns the scanned files matching a glob (literal segments, `*`, `?` and `**`), or `null` for unsupported syntax such as negation, braces or character classes. Both are optional, so existing implementations of `ScanContext` keep compiling.


  Thanks to [@gabriee7](https://github.com/gabriee7) for contributing this change.

## 1.10.0

### Minor Changes

- e48b57c: Count newly recognized project and user-level configuration files from Copilot, Cline, Devin Local, Codex, OpenCode, and Zed toward their matching existing checks, so equivalent harness setups can earn the same points. Preserve documented legacy paths; the checks, point values, dimensions, and maturity thresholds stay unchanged.

## 1.9.0

### Minor Changes

- 4599f57: Improve the JSR package's generated API documentation and TypeScript declarations, document Deno usage, and test the published source entrypoints with Deno and Bun. Expand npm search keywords for supported coding-agent ecosystems.

## 1.8.5

### Patch Changes

- c3c6d1e: Recognize oxfmt as a formatter. SNS-04 accepts `.oxfmtrc.json`, `.oxfmtrc.jsonc`, `oxfmt.config.ts`, `oxfmt.config.mts`, and `oxfmt` in the root `package.json` dependencies.


  Thanks to [@jirayusueb](https://github.com/jirayusueb) for contributing this change.

## 1.8.4

### Patch Changes

- 165e6b9: Document the GitHub Dependency Review workaround for SHA-pinned Actions with unknown license metadata. Thanks to [@pavel-kalmykov](https://github.com/pavel-kalmykov) for reporting the issue.

## 1.8.3

### Patch Changes

- ca08b79: Allow repositories to opt exact paths back into scans when useful harness configuration lives inside normally skipped generated directories, and detect `.githooks/pre-commit` hooks.

  Thanks to [@renatospaka](https://github.com/renatospaka) for reporting this issue.

## 1.8.2

### Patch Changes

- 9e8b0cb: Limit CI test and static-check detection to executed commands, ignoring workflow labels.

  Thanks to [@paladini](https://github.com/paladini) for reporting this issue.

## 1.8.1

### Patch Changes

- 6f5ff5a: Recognize Node's built-in test runner (`node:test`) as a configured test runner for SNS-01, including repositories with no package.json. When test files exist without a runner, SNS-01 names them instead of claiming that no runner was found.

  Thanks to [@lglucas](https://github.com/lglucas) for reporting this.

## 1.8.0

### Minor Changes

- 99eb3f4: HYG-05 is not applicable when a repository has no LICENSE file and the root `composer.json` or `package.json` `license` is `proprietary` or `UNLICENSED`. HYG-08 is not applicable when the repository has no MCP config. Not-applicable checks stay in the report with `checks[].applicable: false` and drop out of the score numerator and denominator. Adopting MCP later, or removing a closed-source license declaration, shows up in `--diff` as an applicability change.

  Thanks to [@andersonRogani](https://github.com/andersonRogani) for reporting this.

## 1.7.5

### Patch Changes

- 3be2590: Recognize Astral ty as a Python type checker. SNS-03 accepts `ty.toml` and `[tool.ty]` tables (including nested projects), and CI-03 accepts `ty check` in CI, including `uv run` and `uvx`.

  Thanks to [@hiagot](https://github.com/hiagot) for contributing this change.

## 1.7.4

### Patch Changes

- 77dc691: No scanner changes. Corrects release attribution for the Claude Code context scoring fix ([#80](https://github.com/paladini/harness-score/issues/80)).

  Thanks to [Renato Spakauskas](https://www.linkedin.com/in/renatospakauskas/) for originally reporting this via LinkedIn. Thanks to [@paladini](https://github.com/paladini) for release maintenance.

## 1.7.3

### Patch Changes

- 6d4d281: Treat Claude Code `.claude/CLAUDE.md` and `.claude/AGENTS.md` as project guides (CTX-01/02) instead of scoped rules, and recognize `.claude/rules/**/*.md` for CTX-03..06 with optional `paths` frontmatter.

  **Score impact:** Repositories whose only rule-like file was `.claude/CLAUDE.md` or `.claude/AGENTS.md` lose 11 context points and can drop from L4 to L1; guide credit remains via CTX-01. Repos with `.claude/rules/` or nested context files in code directories keep or gain rule points.

  Thanks to [Renato Spakauskas](https://www.linkedin.com/in/renatospakauskas/) for originally reporting this via LinkedIn ([#80](https://github.com/paladini/harness-score/issues/80)). Thanks to [@paladini](https://github.com/paladini) for filing the GitHub issue and shipping the fix.

## 1.7.2

### Patch Changes

- 251d254: Recognize Claude Code and Cursor plugin default layouts when scanning a plugin repository root (`.claude-plugin/plugin.json` or `.cursor-plugin/plugin.json`), and include user-scoped Claude Code plugin installs from `~/.claude/plugins/installed_plugins.json` in the effective score when `--scope user` is enabled.

  Thanks to [@almerindo](https://github.com/almerindo) for reporting this.

## 1.7.1

### Patch Changes

- 19feb7d: Recognize PHP sensor tooling (PHPUnit/Pest, PHPStan/Psalm, PHPCS/Rector, Pint/PHP-CS-Fixer) and resolve Composer script bodies when inspecting CI workflows.

  Thanks to [@andersonRogani](https://github.com/andersonRogani) for reporting the gap and suggesting detection signals in issue #72.

## 1.7.0

### Minor Changes

- 5bebb05: Recognize Devin skills (`.devin/skills/*/SKILL.md`) and hooks (standalone `.devin/hooks.v1.json` or the `hooks` key in `.devin/config.json`), including event validation, config precedence, and `${DEVIN_PROJECT_DIR}` script path resolution.

  Thanks to [@diegoflassa](https://github.com/diegoflassa) for contributing this
  change.

## 1.6.5

### Patch Changes

- c1f6b16: Skip `.devbox/` during scans. Devbox provisions this directory with binary
  symlinks (e.g. `.devbox/bin/devbox`) that resolve outside the repo root,
  which previously made the whole scan report incomplete via
  `outside-root-symlink`.

  Thanks to [@PAHJunior](https://github.com/PAHJunior) for contributing this
  fix.

## 1.6.4

### Patch Changes

- Synchronize the compact check catalog with the implemented Harness Score weights in English,
  Portuguese, Spanish, Simplified Chinese, and Hindi. Documentation tests now protect check
  weights, complete table rows, dimension totals, detailed catalog headings, overall totals,
  and maturity thresholds across all five locales.

## 1.6.3

### Patch Changes

- 4212dab: Detect Forgejo Actions workflows in `.forgejo/workflows/` for CI checks.

## 1.6.2

### Patch Changes

- 9b55d4f: Detect Google Cloud Build CI configurations under `cloudbuild/` for CI checks.

## 1.6.1

### Patch Changes

- 7124092: Detect non-GitHub CI configuration files in nested workspace projects. Thanks
  to [@felipecontratres-gupy](https://github.com/felipecontratres-gupy) for
  reporting the issue and contributing the initial fix.
  Thanks also to [@dbtorrico](https://github.com/dbtorrico) for catching the
  guide locale parity gap and providing translation suggestions.

## 1.6.0

### Minor Changes

- 22767b4: Scan the complete repository tree without a production depth cap, raise the
  file-count fuse to 1,000,000, and decide incomplete-scan failures from the
  selected gate while preserving authoritative maturity outputs. Discovered
  paths that cannot be inspected and symlinks that escape the scan root now also
  make the affected snapshot incomplete.

## 1.5.3

### Patch Changes

- 0007d96: Fail closed when repository or effective-scope filesystem walks are incomplete, with deterministic verdict reasons, diagnostic-only provisional output, and safe CLI, badge, diff, and GitHub Action behavior.
- 653de57: Recognize supported tool directories as scan roots, select hook configurations deterministically,
  and validate the current Claude Code event and handler contract with forward-compatible warnings.

## 1.5.2

### Patch Changes

- 98e1127: Credit Birgitta Böckeler (not Martin Fowler) for the harness engineering articles, and fix related secondary attributions.
- 9959ce8: Keep the navigation header legible after scrolling in dark mode.

## 1.5.1

### Patch Changes

- Prepare the GitHub Action for its Marketplace launch with concise metadata,
  version-aligned execution, hardened input handling, stable `v1` usage, and an
  end-to-end CI smoke test.
- Keep the CLI, JSR manifest, lockfile, and both GitHub Action entrypoints
  version-aligned automatically during future releases.

## 1.5.0

### Minor Changes

- cbc7b98: Add ESLint-flavored team customization to `.harness-score.json`: `extends` (named, maintainer-curated presets) and `rules` (per-check severity override, `"off"` or `"error"`). Ships one built-in preset, `no-hooks`, for environments where local hook execution is disallowed by policy.

  Excluded checks are removed from both the numerator and denominator of their dimension's score — never penalized, never silently hidden. If a preset excludes every check in a dimension a maturity-level requirement depends on, that level is now correctly reported as `capped` (with a `capReason`) instead of showing a misleading "0%, keep trying" gap — L4 in particular is definitionally tied to the Hooks & Guardrails dimension, so a repo under `no-hooks` can climb every other dimension freely but stays capped at L3.

  New additive `Report` fields: `preset` (what customization was actually applied), `checks[].severity`, `dimensions[].applicable`, `level.capped`/`level.capReason`. `--diff` gains a `presetChanged` flag mirroring the existing `maturityModelChanged`.

## 1.3.3

### Patch Changes

- bed0c5c: Improve navigation contrast and control colors in the dark theme.
- 6c80f21: Add the Harness Maturity Showcase to the shared documentation navigation.
- 1fc1a2e: Expose the GitHub Action at the repository root so dependency-review can resolve the repository's MIT license.
- 71a4f70: Align the documentation header with the Harness Maturity Showcase product shell.

## 1.3.2

### Patch Changes

- Fix the v1.3.1 release foot-gun: `sync-version.mjs` now biome-formats `jsr.json` after rewriting it (so release commits stay CI-green), and `package.json` uses npm 11's canonical `bin` / `repository.url` forms so Trusted Publishing no longer warns that the CLI bin was "invalid and removed".

## 1.3.1

### Patch Changes

- 4f4d771: Extend `--scope user` allowlist to cover all multi-harness tools with documented global paths (Windsurf, Cline, Continue, Zed, Antigravity), including path aliases where tools store globals outside the repo layout.

## 1.3.0

### Minor Changes

- 64bee8d: Add harness scope configuration (`.harness-score.json`, `--scope`, `--gate`) with dual maturity/effective scores and global user-level overlay scanning.

## 1.2.0

### Minor Changes

- aa4b498: Add Hindi (`hi-IN`) documentation locale with full guide translation and VitePress i18n wiring. Includes previously unreleased zh-CN docs locale from the same release train.

## 1.1.0

### Minor Changes

- Fix `HKS-05` (hook scripts exist in the repository) to resolve both Claude Code interpolation forms for hook command paths:
  - **Unbraced `$VAR/...` form:** `hookCommandPathsResolve` only stripped the braced `${VAR}/...` prefix before checking whether a hook command references a committed file. The unbraced form (`$CLAUDE_PROJECT_DIR/.claude/hooks/setup.sh`) is equally valid Claude Code syntax and was reported as a missing script even when the file exists and is committed — a false negative costing 2 points.
  - **`node_modules/.bin/` binaries:** a hook command referencing a package-manager-installed binary (e.g. `${CLAUDE_PROJECT_DIR}/node_modules/.bin/block-no-verify`) is now treated as resolved. These are populated by `npm install`, not scripts a repository is expected to commit — the previous "commit the script" remediation didn't apply to them.
- Add full VitePress guide translations in English (default), Portuguese (Brazil), and Latin American Spanish, with translated landing pages and language switcher on home and guide.

## 1.0.0

### Major Changes

- **Harness Score 1.0.0** — first stable major release.

  Harness Score is now a general-purpose harness-maturity platform, not a
  Cursor-specific tool: one scan scores the harness a repository builds for
  Cursor, Claude Code, Windsurf, Cline, Continue, Codex, and other AI coding
  tools, with OR semantics across equivalent artifacts.

  With 1.0, the public surface is stable under semantic versioning:

  - Check IDs (`CTX-01` … `HYG-08`) are stable identifiers.
  - The `Report` JSON shape (`--json` and the typed programmatic API) only
    gains fields in minors; removals/renames are major.
  - CLI flags and exit codes (`0` pass, `1` gate failure, `2` usage error)
    are stable.
  - Maturity-model evolution (new checks, point totals, thresholds) ships in
    minor versions and is flagged by `--diff`'s `maturityModelChanged`.
  - The determinism invariants — zero LLM calls, zero network access, zero
    runtime dependencies, same input ⇒ same output — are permanent.

  No breaking changes relative to v0.6.0: scores, output shapes, and flags are
  identical. The major bump marks API stability, not disruption.

## 0.6.0

### Minor Changes

- 0e35129: Surface detected harnesses in the human-readable reports. The terminal report
  gains a `Detected: Cursor, Claude Code` line under the maturity header and the
  markdown report gains a `**Detected harnesses:**` line — the same list `--json`
  has exposed as `detectedHarnesses` since v0.4.0, now visible without parsing
  JSON. New public exports: `TOOL_DISPLAY_NAMES` and `toolDisplayName()` from the
  harness registry. Reports with an empty list (no tool configured) render
  exactly as before.

## 0.5.0

### Minor Changes

- 5f55685: Fix three multi-harness equivalence gaps found by field-testing v0.4.0 against a corpus of differently-shaped repositories:

  - **Hooks (regression fix):** a hook-less `.claude/settings.json` (e.g. permissions only) no longer shadows a fully-configured `.cursor/hooks.json` — of all parseable hooks configs, the one with the most registered events now wins, so adopting a second tool can never lower HKS-02…05.
  - **CTX-04:** `.continue/rules/*.md` without frontmatter now pass at the repository root too (the path check previously only matched in subdirectories).
  - **CTX-03/04/05 (scoring change, minor):** nested context files (`AGENTS.md`/`CLAUDE.md`/`GEMINI.md` in subdirectories) now count as scoped rules — they are the directory-scoped rules mechanism of Claude Code, Codex, and Gemini. A fully-harnessed Claude Code repository can now progress past L1 without any `.cursor/` paths.

## 0.4.0

### Minor Changes

- 6c7a64b: Migrate the build to tsup (smaller, bundled `dist/`, an explicit `"types"` field and `"types"` export condition), memoize `ctx.matching()` for a measurable scan-time win on large repositories, and add packaging-level type/exports verification (`attw`, a consumer-facing type smoke test) to CI. No public API or output changes — verified against a golden-output regression snapshot and an external-consumer `npm pack` smoke test.
- f3ad4b6: Rename public terminology from "rubric" to **maturity model** (aligned with DORA/SAMM/CMMI framing). Breaking API rename: `ReportDiff.rubricChanged` → `maturityModelChanged`. Issue template `rubric_change.yml` → `check_change.yml`; test `rubric-sync.test.ts` → `maturity-sync.test.ts`.
- b879862: Recognize equivalent AI harness artifacts across Cursor, Windsurf, Claude Code, Codex/Antigravity, OpenCode, Cline, Continue, Copilot instructions, and Zed using OR semantics — a single configured tool is enough to satisfy existing checks without requiring `.cursor/` paths.

### Patch Changes

- f3ad4b6: Reconcile the two plugin generators that collided when #18 and #13 merged: registry-derived path hints now live in the generated `plugins/shared/tool-paths.mjs`, the hand-maintained `plugins/shared/tools.mjs` imports its paths from it, and `npm run plugins:sync-check` (previously shadowed by a duplicate script key) runs both sync gates.
