# Metrics & Codes संदर्भ

`harness-score` जो कुछ भी रिपोर्ट करता है उसका संक्षिप्त संदर्भ: scores, scopes,
levels, dimensions, check IDs, configuration keys, CLI flags, Action inputs,
और JSON fields। Remediation recipes
[अध्याय 8 — मापन और सुधार](./measure-and-improve#the-check-catalog) में हैं।

## स्कोर: maturity vs effective {#scores-maturity-vs-effective}

| Code | क्या शामिल है | उपयोग |
|---|---|---|
| **maturity** | केवल repository files (`scopes: repo`) | Default CI gate, badge, `--min-level`, official team maturity |
| **effective** | Repo ∪ configured global/extra scopes | Local: “इस मशीन पर agent को क्या दिखता है” जब user/system harness enabled हो |

जब कोई extra scope configured नहीं, `effective` `maturity` के बराबर (same level,
score, और checks)। Report हमेशा stable JSON के लिए दोनों blocks शामिल करता है।

CI में कौन-सा score gate करे, `gate` config में, `--gate`, या Action `gate`
input से set करें (`maturity` default)।

## स्कोप {#scopes}

| Scope | अर्थ | क्या scan होता है |
|---|---|---|
| `repo` | हमेशा on | वह directory जो आप `harness-score` को pass करते हैं (default `.`)। जब scan root Claude Code / Cursor **plugin repository** हो (`.claude-plugin/plugin.json` या `.cursor-plugin/plugin.json` root पर), default plugin `skills/`, `commands/`, `agents/`, `hooks/hooks.json` `.claude/...` / `.cursor/...` की तरह गिने जाते हैं। |
| `user` | Opt-in | Allowlisted paths repo-relative shapes में map: `~/.cursor/*`, `~/.claude/*`, `~/.claude/plugins/installed_plugins.json` से user-scoped Claude Code plugins, `~/.codeium/windsurf/*` (Windsurf alias), `~/Documents/Cline/Rules` → `.clinerules/`, `~/.continue/{rules,prompts}`, `~/.agents/*`, `~/.zed/commands`, `~/.config/opencode/agents`, आदि। [multi-harness — user scope by tool](./multi-harness#user-scope-by-tool) देखें। **शामिल नहीं:** Copilot global (repo-only), Continue inline rules in `config.yaml`, IDE-only Cursor User Rules, Cursor user plugin cache (v1)। |
| `system` | Opt-in | Validated system-wide installs के लिए reserved (v1 में minimal) |
| `extraRoots` | Opt-in | Additional directories (relative या absolute) जिनकी tree harness layout mirror करती है — जैसे shared team harness checkout |

Conflict पर project files overlay paths पर **जीत**ती हैं (same relative path)।

**Scan नहीं:** Cursor User Rules जो केवल IDE UI में हैं (disk पर नहीं),
arbitrary home-directory walks, या evidence strings में secrets content।

## स्तर (L0–L4)

Official level names **maturity** पर लागू, जब तक `gate: effective` set न करें।

| Level | Name | Requirements (सभी पिछले levels +) |
|---|---|---|
| L0 | Unharnessed | — |
| L1 | Documented | context ≥ 40% |
| L2 | Guided | context ≥ 60%; skills ≥ 30% **या** hooks ≥ 30%; hygiene ≥ 50% |
| L3 | Sensing | sensors ≥ 60%; ci ≥ 50% |
| L4 | Self-correcting | hooks ≥ 70%; total ≥ 80% |

पूरी narrative: [परिपक्वता मॉडल](./maturity-model)।

## आयाम

| ID | Title | Max pts | Measures |
|---|---|---|---|
| `context` | Context & Guides | 20 | AGENTS.md, scoped rules, README |
| `skills` | Skills & Commands | 17 | Skills, commands/workflows, subagents |
| `hooks` | Hooks & Guardrails | 14 | Cursor, Claude Code, Copilot, Codex, Devin, Antigravity, Cline, Gemini CLI, और Kiro hook configurations |
| `sensors` | Sensors & Feedback | 20 | Tests, linter, types, formatter |
| `ci` | CI Feedback | 14 | Pipeline, pre-commit |
| `hygiene` | Hygiene & Safety | 23 | .gitignore, secrets, lockfile, license, MCP hygiene |

**Total:** 108 points जब हर check लागू हो। किसी check के लागू न होने (`checks[].applicable` `false`) या `"off"` होने पर उस scan का `score.max` कम होता है।

## check कैटलॉग

Stable IDs — remediation से linked [मापन और सुधार](./measure-and-improve#the-check-catalog) में।

### Context & Guides

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| CTX-01 | 4 | Root `AGENTS.md`, `CLAUDE.md`, या `GEMINI.md`, या `.claude/CLAUDE.md` / `.claude/AGENTS.md`, या Junie का legacy `.junie/guidelines.md` | [ctx-01](./measure-and-improve#ctx-01) |
| CTX-02 | 3 | Context file में ≥20 meaningful lines और ≥2 headings | [ctx-02](./measure-and-improve#ctx-02) |
| CTX-03 | 4 | कम से कम एक scoped rule (कोई supported tool), `.claude/rules/**/*.md`, या code subdirectory में nested context | [ctx-03](./measure-and-improve#ctx-03) |
| CTX-04 | 3 | हर rule frontmatter में activation metadata declare करती है | [ctx-04](./measure-and-improve#ctx-04) |
| CTX-05 | 2 | हर rule blanket always-on नहीं | [ctx-05](./measure-and-improve#ctx-05) |
| CTX-06 | 2 | कोई single rule file 500 lines से अधिक नहीं | [ctx-06](./measure-and-improve#ctx-06) |
| CTX-07 | 1 | Repository root पर `README.md` | [ctx-07](./measure-and-improve#ctx-07) |
| CTX-08 | 1 | Modern scoped rules के बिना legacy `.cursorrules` नहीं | [ctx-08](./measure-and-improve#ctx-08) |

### Skills & Commands

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| SKL-01 | 4 | Recognized skills directory के तहत कम से कम एक `SKILL.md` | [skl-01](./measure-and-improve#skl-01) |
| SKL-02 | 3 | हर skill के frontmatter में `name:` और `description:` | [skl-02](./measure-and-improve#skl-02) |
| SKL-03 | 3 | किसी supported tool के लिए command/workflow files exist | [skl-03](./measure-and-improve#skl-03) |
| SKL-04 | 2 | Skill descriptions ≥40 characters | [skl-04](./measure-and-improve#skl-04) |
| AGT-01 | 3 | कम से कम एक subagent markdown file | [agt-01](./measure-and-improve#agt-01) |
| AGT-02 | 2 | हर subagent में `name:` और `description:` frontmatter | [agt-02](./measure-and-improve#agt-02) |

### Hooks & Guardrails

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| HKS-01 | 4 | किसी भी supported tool (जैसे Cursor, Claude Code, Copilot, Codex, Gemini CLI, Kiro) का hooks config exists और parse होता है | [hks-01](./measure-and-improve#hks-01) |
| HKS-02 | 2 | Events और typed handlers structurally valid हैं; unknown valid event warning देता है | [hks-02](./measure-and-improve#hks-02) |
| HKS-03 | 4 | Gate-class hook or declarative deny/ask/sandbox rule | [hks-03](./measure-and-improve#hks-03) |
| HKS-04 | 2 | Feedback-class hook registered (post-edit/tool) | [hks-04](./measure-and-improve#hks-04) |
| HKS-05 | 2 | Executables और args के script/input paths मौजूद हैं; leading environment assignments और recognized output options excluded हैं | [hks-05](./measure-and-improve#hks-05) |

### Sensors & Feedback

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| SNS-01 | 6 | Test runner configured (`package.json` script, pytest, phpunit.xml, pest, go test, Rust `#[test]` functions, node --test, …) | [sns-01](./measure-and-improve#sns-01) |
| SNS-02 | 5 | Linter configured (eslint, biome, ruff, phpcs, rector, golangci-lint, …) | [sns-02](./measure-and-improve#sns-02) |
| SNS-03 | 4 | Type checking configured (tsconfig, mypy, pyright, ty, phpstan, psalm, …) | [sns-03](./measure-and-improve#sns-03) |
| SNS-04 | 3 | Formatter configured (prettier, oxfmt, black, pint, php-cs-fixer, gofmt, …) | [sns-04](./measure-and-improve#sns-04) |
| SNS-05 | 2 | Tree में कम से कम एक test file exists | [sns-05](./measure-and-improve#sns-05) |

### CI Feedback

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| CI-01 | 4 | CI pipeline file present (GitHub Actions, GitLab CI, …) | [ci-01](./measure-and-improve#ci-01) |
| CI-02 | 4 | CI test commands चलाता है (phpunit, pest, …; referenced Composer scripts resolve; step labels ignored) | [ci-02](./measure-and-improve#ci-02) |
| CI-03 | 3 | CI lint या typecheck commands चलाता है (phpstan, pint, phpcs, …; referenced Composer scripts resolve; step labels ignored) | [ci-03](./measure-and-improve#ci-03) |
| CI-04 | 3 | Pre-commit या git hook tooling installed | [ci-04](./measure-and-improve#ci-04) |

### Hygiene & Safety

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| HYG-01 | 2 | `.gitignore` present | [hyg-01](./measure-and-improve#hyg-01) |
| HYG-02 | 3 | `.gitignore` environment files cover करता है | [hyg-02](./measure-and-improve#hyg-02) |
| HYG-03 | 4 | Unprotected `.env` files नहीं (`.env.example` pattern के बिना) | [hyg-03](./measure-and-improve#hyg-03) |
| HYG-04 | 4 | MCP JSON configs में inline credential patterns नहीं | [hyg-04](./measure-and-improve#hyg-04) |
| HYG-05 | 2 | `LICENSE` file present | [hyg-05](./measure-and-improve#hyg-05) |
| HYG-06 | 2 | Harness markdown/JSON में credential-like signatures नहीं | [hyg-06](./measure-and-improve#hyg-06) |
| HYG-07 | 3 | Dependency lockfile committed | [hyg-07](./measure-and-improve#hyg-07) |
| HYG-08 | 3 | MCP configs secrets के लिए env interpolation use करते हैं | [hyg-08](./measure-and-improve#hyg-08) |

## कॉन्फ़िगरेशन फ़ाइल (`.harness-score.json`) {#configuration-file-harness-scorejson}

Scan root पर optional JSON (strict schema — unknown keys error):

```json
{
  "scopes": {
    "user": false,
    "system": false
  },
  "scan": {
    "includePaths": ["build/ci"],
    "exclude": ["test/fixtures"]
  },
  "extraRoots": [
    { "id": "team-shared", "path": "../shared-harness" }
  ],
  "gate": "maturity",
  "extends": ["no-hooks"],
  "rules": {
    "HYG-05": "off"
  }
}
```

| Key | Type | Default | Meaning |
|---|---|---|---|
| `scopes.user` | boolean | `false` | User-level harness overlay include करें |
| `scopes.system` | boolean | `false` | System-level overlay include करें |
| `scan.includePaths` | `string[]` | `[]` | Normally skipped directories के भीतर scan करने के लिए exact repo-relative paths; globs नहीं |
| `scan.exclude` | `string[]` | `[]` | सभी checks से छिपाए गए exact repo-relative files/directories (जैसे test fixtures); globs नहीं। 1.21.0 से उपलब्ध |
| `extraRoots` | `{ id, path }[]` | `[]` | Effective में merge होने वाली extra harness trees |
| `gate` | `"maturity"` \| `"effective"` | `"maturity"` | `--min-level` कौन-सा score use करता है |
| `extends` | `string[]` | `[]` | Apply करने के लिए named presets (नीचे देखें) |
| `rules` | `Record<checkId, severity>` | `{}` | Per-check severity override, `extends` के हर preset के बाद apply होता है |
| `reportOnly` | boolean | `false` | `true` होने पर `--min-level` से नीचे का स्तर रिपोर्ट होता है, लेकिन रन fail नहीं होता। देखें [केवल रिपोर्ट वाली रिपॉज़िटरी](./measure-and-improve#report-only) |

Precedence: **CLI flags → Action inputs → config file → defaults**। `scan.includePaths`, `extends`, और `rules` config file में set होते हैं; इन्हें परिभाषित करने वाली `.harness-score.json` के लिए `--config <path>` use करें। GitHub Action भी यही config file पढ़ता है।

`scan.includePaths` repository root के सापेक्ष exact paths स्वीकार करता है और `/` separators इस्तेमाल करता है। Path किसी file या directory को बता सकता है; चुनी गई directories के descendants recursively शामिल होते हैं। Absolute paths, `..`, और globs स्वीकार नहीं हैं। Missing paths अनदेखे रहते हैं। चुने गए paths के बाहर default exclusions लागू रहते हैं, और प्रभावी सूची reports में दिखती है तथा baselines से compare होती है।

`scan.exclude` exact paths (एक file या पूरी directory) को हर check से छिपाता है, `scan.includePaths` जैसे ही path नियमों के साथ; कोई path दोनों सूचियों में नहीं हो सकता। इसे fixtures और vendored samples के लिए इस्तेमाल करें जिनमें ऐसी harness files हैं जो आपकी नहीं हैं। _1.21.0 से उपलब्ध।_ बाहर रखना दिखाई देता है, कभी चुपचाप नहीं: सेट होने पर हर report बाहर रखे गए paths और उन checks को सूचीबद्ध करता है जिनका परिणाम उनसे बदला (JSON में `scan.exclude.changedChecks`, जैसे `CTX-07 (pass → fail)`), या बताता है कि कोई परिणाम नहीं बदला। बाहर रखे गए paths baseline से अलग scan सेटिंग भी माने जाते हैं। Credential checks (`HYG-03`, `HYG-04`, `HYG-06`, `HYG-08`) हमेशा हर path देखते हैं, इसलिए exclusion कभी लीक हुआ secret नहीं छिपा सकता।

### Team customization: `extends` और `rules` {#team-customization}

यह vocabulary सीधे ESLint से लिया गया है, क्योंकि ज़्यादातर teams इसे पहले से जानती हैं:

- **`rules`** किसी single check की severity को ID से override करता है: `"HYG-05": "off"`. severity `"off"`, `"warn"` या `"error"` हो सकती है। `"error"` हर check का implicit default है। `"off"` check को उसकी dimension के score के **numerator और denominator दोनों** से हटा देता है (structurally excluded, कभी failure के रूप में नहीं गिना जाता)। `"warn"` check को ठीक `"error"` की तरह score करता है, इसलिए repositories के बीच score और level तुलनीय रहते हैं, और उसे केवल सलाहकारी चिह्नित करता है: reports, SARIF और Code Quality उसे warning कहते हैं। नीति द्वारा ज़रूरी check `warn` पर भी गिना जाता है। _`"warn"` 1.21.0 से उपलब्ध है; पुराने संस्करण इसे अस्वीकार करते हैं।_
- **`extends`** maintainers द्वारा curate किया named preset apply करता है — `rules` overrides का versioned, PR-reviewed bundle, free-form per-repo exception नहीं। यह वही governance बनाए रखता है जो checks catalog को पहले से protect करती है: नया preset propose करना review से गुज़रता है ([CONTRIBUTING.md](https://github.com/paladini/harness-score/blob/main/CONTRIBUTING.md#proposing-a-preset) देखें), silent local opt-out नहीं। `extends` में presets array क्रम में apply होते हैं, और `rules` की कोई explicit entry हमेशा preset पर prevail करती है।

`extends`/`rules` द्वारा excluded हर check हमेशा disclose होता है — terminal output में (`Preset: ...` line), Markdown report में (`**Preset:**` line और checks table में `➖` status), और `--json` के `preset` field में — कभी किसी flag के पीछे silently छुपा नहीं।

एक अपवाद, जानबूझकर: `HYG-03`, `HYG-04`, और `HYG-06` — वे checks जो actively leaked या exposed credentials detect करते हैं — इन्हें `rules` या preset, किसी से भी कभी `"off"` set नहीं किया जा सकता। इस config format में बाकी सब कुछ disclosure और PR review पर integrity के लिए निर्भर है; ये तीन ही एकमात्र non-negotiable बिंदु हैं।

#### Built-in presets

| Preset | प्रभाव | क्यों |
|---|---|---|
| `no-hooks` {#preset-no-hooks} | `HKS-01`–`HKS-05` (पूरी Hooks & Guardrails dimension, 108 में से 14 points) को `"off"` set करता है | उन environments के लिए जहाँ local hook script execution policy से disallowed है — locked-down dev containers, regulated orgs, hooks install करने की permission-रहित shared runners। इन cases में guardrail केवल CI में लागू होता है। |

पूरी dimension exclude करने का एक ईमानदार परिणाम है, जो पहले से जानना उपयोगी: चूंकि **L4 · Self-correcting** runtime guardrail hooks से *defined* है (देखें [Maturity Model](./maturity-model)), `no-hooks` preset वाली repository कभी L4 तक नहीं पहुँचती — level **capped** बन जाता है, "fail" नहीं। `report.level.capped` `true` होता है और `report.level.capReason` वजह बताता है; बाकी हर dimension का score पूरी तरह अप्रभावित रहता है। यह scanner का "self-correcting" के अर्थ पर ईमानदार बने रहना है, hooks exclude करने की सज़ा नहीं।

## CLI flags (स्कैन कॉन्फ़िगरेशन)

Repository maturity discovery पर production depth cap नहीं है। Known dependency
और generated directories को छोड़ने के बाद इसमें tracked, untracked, और ignored
files शामिल होते हैं। Repository scan में `file-count-limit` emergency
1,000,000-file fuse को दर्शाता है; bounded user और extra-root overlays अभी भी
`depth-limit` report कर सकते हैं। Check के request करने पर inspect न हो पाने वाला
discovered path `unreadable-path` report करता है; जानबूझकर skip किए गए 512 KiB से
बड़े bodies यह reason report नहीं करते। Internal symlinks follow और deduplicate
होते हैं; scan root के बाहर का target `outside-root-symlink` report करता है और
उसे traverse या read नहीं किया जाता।

| Flag | Meaning |
|---|---|
| `--config <file>` | Specific path से config load करें |
| `--scope user` | User scope enable (comma-separated: `user`, `system`) |
| `--gate maturity\|effective` | `--min-level` के लिए score |
| `--min-level <0-4>` | Complete gated score level से नीचे हो तो exit 1; gate द्वारा चुना गया snapshot incomplete हो तो exit 2 |
| `--enforce-min-level` | Configuration में `reportOnly` होने पर भी `--min-level` लागू करता है |
| `--json` | Full report including `scopes`, `gate`, `effective`, और `verdicts` |
| `--references` | `AGENTS.md`, rules, skills और specs में लिखे file, directory, glob और anchor references भी check करता है। Informational: score, level या exit code कभी नहीं बदलता। Rules: [`REFERENCE-CHECK.md`](https://github.com/paladini/harness-score/blob/main/packages/cli/REFERENCE-CHECK.md) |
| `--conflicts` | `AGENTS.md`, `CLAUDE.md`, Copilot instructions और always-on rules की आपस में, और repository की अपनी घोषणाओं (lockfile, `packageManager`, `.nvmrc`, `.tool-versions`, `go.mod`, `engines`, `requires-python`, `.editorconfig`) से तुलना करके विरोधाभास बताता है: package manager, indentation, runtime version और labelled test/lint/build commands, हर एक file और line के साथ। Sub-directory की `AGENTS.md`/`CLAUDE.md` की तुलना सिर्फ package manager पर होती है। यह इन files में बताए गए ऐसे paths और npm scripts भी बताता है जो repository में नहीं हैं (हर file के पहले 5), और instruction files की लगभग-समान copies जिनकी content अलग है। Informational: score, level या exit code कभी नहीं बदलता जो फ़ाइल किसी पैकेज मैनेजर को कभी उपयोग न करने को कहती है वह उसे उपयोग करने वाली फ़ाइल से टकराती है; शर्तों वाले या एक डायरेक्टरी तक सीमित कथनों ("Windows पर", "web/ पैकेज में") की बिना शर्त कथनों से तुलना नहीं होती; Claude के `@path` इम्पोर्ट आयात करने वाली फ़ाइल का हिस्सा माने जाते हैं। लेबल वाले कार्य कमांड (`Test: yarn test`) की तुलना उस कार्य के लिए रिपॉज़िटरी के अपने CI वर्कफ़्लो द्वारा उपयोग किए जाने वाले पैकेज मैनेजर से भी होती है। |
| `--verify` | Opt-in: पहचाने गए test, lint और type कमांड सच में चलाता है, रिपॉज़िटरी के hooks को नमूना इवेंट भेजता है और बताता है कि वे काम करते हैं या नहीं। यह रिपॉज़िटरी का कोड चलाता है, इसलिए इसे केवल भरोसेमंद रिपॉज़िटरी पर इस्तेमाल करें। चलाने से पहले सारे कमांड सूचीबद्ध करता है और पुष्टि माँगता है (इंटरैक्टिव टर्मिनल के बाहर `--yes`)। सिर्फ़ एक रिपॉज़िटरी; टीम मोड, `/try/` या सामान्य स्कैन का हिस्सा कभी नहीं। सूचनात्मक: स्कोर, स्तर या एग्ज़िट कोड कभी नहीं बदलता. 1.20.0 से उपलब्ध। |
| `--yes` | `--verify` की पुष्टि बिना पूछे कर देता है. 1.20.0 से उपलब्ध। |
| `--verify-timeout <s>` | `--verify` की हर प्रक्रिया रोके जाने से पहले कितने सेकंड चल सकती है (डिफ़ॉल्ट 120). 1.20.0 से उपलब्ध। |
| `--verify-strict` | `--verify` के साथ: जब verification में कोई कमांड या hook विफल या timeout होता है, या कोई gate hook सब कुछ रोक देता है या जोखिम भरा कॉल निकल जाने देता है (severity `error` वाले findings), तब exit 1 देता है। गायब tools सिर्फ़ चेतावनी देते हैं। इसके बिना verification exit code कभी नहीं बदलता। 1.21.0 से उपलब्ध। |
| `--packages` | रिपॉज़िटरी द्वारा घोषित हर workspace पैकेज को भी स्कोर करता है (npm/yarn/pnpm workspaces, Lerna, Rush, Nx, Cargo, Go, Gradle, Maven, Bazel, uv, .NET solutions, Dart, Elixir umbrella)। रिपॉज़िटरी स्कोर के अतिरिक्त है, जो कभी नहीं बदलता। देखें [पैकेज के अनुसार स्कोर](#पैकेज-के-अनुसार-स्कोर) |

### hooks और tests की जाँच (`--verify`) {#verify}

सामान्य स्कैन सिर्फ़ यह देखता है कि test कमांड और hooks *कॉन्फ़िगर* हैं। `--verify` (1.20.0 से उपलब्ध) उन्हें चलाकर बताता है कि वे काम करते हैं या नहीं: पहचाने गए test, lint और type कमांड, और `.claude/settings.json`, `.codex/hooks.json` (`.codex/config.toml` from 2.0.0) और `.cursor/hooks.json` (और `.gemini/settings.json`, `.github/hooks/*.json`, दोनों 1.22.0 से, और `.kiro/hooks/*.json`, 2.0.0 से)  का हर कमांड hook, एक हानिरहित नमूना इवेंट के साथ। gate hook के लिए यह उन जोखिम भरे कॉल को भी, जिनका ज़िक्र hook खुद करता है (`rm -rf`, `git push --force`, `.env`…), इवेंट में सादे टेक्स्ट की तरह भेजकर जाँचता है कि hook उन्हें रोकता है। harness-score वे कमांड कभी नहीं चलाता।

यह **रिपॉज़िटरी का कोड चलाता है**: इसे सिर्फ़ भरोसेमंद रिपॉज़िटरी पर इस्तेमाल करें। यह सामान्य स्कैन, टीम मोड या `/try/` का हिस्सा कभी नहीं होता, पहले सब कुछ सूचीबद्ध करके पुष्टि माँगता है, और हर प्रक्रिया (अपनी child प्रक्रियाओं सहित) `--verify-timeout` सेकंड बाद रोक दी जाती है। टोकन या क्रेडेंशियल वाले environment variables रोक लिए जाते हैं, पर कोई sandbox नहीं है: आपकी home डायरेक्टरी की फ़ाइलें उस कोड को पढ़ने योग्य रहती हैं।

नतीजे मशीन पर निर्भर हैं। वे `verify` सेक्शन में स्थिर id (`verify-command-failed`, `verify-gate-misses-risky-call`…), `severity` और सीधे पेस्ट करने योग्य `fix` वाले findings के रूप में दिखते हैं, और स्कोर, स्तर या exit code को कभी नहीं बदलते। `--verify-strict` जोड़ने से verification की त्रुटि कमांड को विफल (exit 1) कर देती है, जैसे CI में। गायब tools सिर्फ़ चेतावनी देते हैं।

## GitHub Action इनपुट

| Input | Default | Meaning |
|---|---|---|
| `include-user-harness` | `false` | `--scope user` pass करता है |
| `include-system-harness` | `false` | `--scope system` pass करता है |
| `gate` | `maturity` | `--gate` pass करता है |
| `config` | `''` | Set होने पर `--config` pass करता है |
| `min-level` | `0` | Gated score level से नीचे हो तो fail |
| `enforce-min-level` | `false` | `true` होने पर `--enforce-min-level` pass करता है |
| `verify` | `false` | `--verify` चलाता है (रिपॉज़िटरी का कोड चलाता है; fork और अविश्वसनीय इवेंट पर छोड़ दिया जाता है)। 1.21.0 से उपलब्ध |
| `verify-strict` | `false` | `verify` के साथ: verification में त्रुटि मिलने पर स्टेप विफल करता है (`--verify-strict`) |
| `verify-timeout` | `120` | `verify` के साथ: हर कमांड या hook कितने सेकंड चल सकता है |

Outputs: `level`, `level-name`, `percent` (maturity); `effective-level`, `effective-percent`. `reportOnly` लागू होने पर `enforced` `false` होता है, बाकी मामलों में `true`।
Action maturity complete होने पर ही maturity outputs, badge, और report publish करती है, और effective complete होने पर ही effective outputs publish करती है। अगर केवल effective incomplete है, तो `gate: maturity` warning के साथ pass हो सकता है; `gate: effective` exit 2 देता है। Maturity incomplete होने पर maturity outputs, badge, report, या PR comment publish नहीं होते।

## Report JSON फ़ील्ड (स्थिर)

| Field | Description |
|---|---|
| `root` | Absolute scan root |
| `scopes.maturity` | हमेशा `["repo"]` |
| `scopes.effective` | जैसे `["repo"]`, `["repo","user"]` |
| `gate` | `"maturity"` या `"effective"` |
| `enforcement` | Optional; सिर्फ़ तब मौजूद जब configuration में `reportOnly: true` हो। `{ enforced, reason }`, जहाँ `reason` `"report-only"` या `"report-only-overridden"` है। Field न होने का अर्थ है कि न्यूनतम स्तर लागू है। टीम रिपोर्ट में यह हर `repos[]` item में होता है |
| `resolvedRoots` | Overlays के लिए optional `{ scope, absPath }` list |
| `level`, `score`, `dimensions`, `checks` | **Maturity** snapshot |
| `effective` | Same shape: `{ level, score, dimensions, checks, detectedHarnesses }` |
| `detectedHarnesses` | **Repo** में देखे गए tools (informational) |
| `verdicts.maturity`, `verdicts.effective` | हर snapshot का completeness status और deterministic reasons: `complete` या `incomplete` |
| `verdicts.*.reasons[]` | `file-count-limit`, `depth-limit`, `unreadable-directory`, `unreadable-path`, या `outside-root-symlink`, optional `path` और `limit` के साथ |
| `truncated` | Compatibility alias; maturity या effective snapshot के किसी कारण से incomplete होने पर `true` |
| `preset` | `{ extends, rules, resolved }` — इस scan में actually apply हुई team customization; `resolved` सिर्फ वे checks list करता है जिनकी severity default से अलग है |
| `level.capped`, `level.capReason` | जब अगले level की कोई blocking requirement वर्तमान config में कभी पूरी नहीं हो सकती (जैसे उसकी dimension preset से excluded), तो `capped` `true` होता है; `capReason` वजह बताता है |
| `dimensions[].applicable` | `false` जब उस dimension का कोई check score में न आए: हर check `"off"` हो और/या `checks[].applicable` `false` हो |
| `checks[].applicable` | `false` जब check इस repository पर लागू न हो (closed-source `license` वाला HYG-05, MCP config के बिना HYG-08)। Numerator और denominator दोनों से बाहर। Default `true`। पुराने reports में field न होना लागू होने का अर्थ है |
| `checks[].severity` | `"off"` \| `"warn"` \| `"error"` — इस scan ने उस check के लिए जो resolved severity use की |
| `checks[].warnings` | Optional non-fatal diagnostics `{ code, message, source? }`; terminal और Markdown इन्हें points बदले बिना दिखाते हैं |
| `references` | Optional; सिर्फ `--references` के साथ, आखिरी key के रूप में। `references.occurrences[]` के हर item की पाँच states में से एक होती है (`consistent`, `inconsistent`, `not-evaluable`, `not-supported`, `ambiguous`), rule और evidence के साथ। `level`, `score` या `checks` को कभी affect नहीं करता |
| `conflicts` | Optional; सिर्फ `--conflicts` के साथ। `conflicts.findings[]` हर विरोधाभास को उसके `kind` और दो `sides` (`file`, `line`, `column`, `text`, `value`) के साथ सूचीबद्ध करता है। `level`, `score` या `checks` को कभी affect नहीं करता |
| `verify` | Optional; सिर्फ़ `--verify` के साथ दिखता है। `verify.results[]` में हर कमांड या hook की एक प्रविष्टि होती है (`status`: `pass`, `fail`, `unavailable`, `timeout`), `verify.plan` बताता है क्या चला और `verify.changedByRun` वे पाथ जो रन से बदले। मशीन पर निर्भर; `level`, `score` या `checks` को कभी प्रभावित नहीं करता |
| `packages` | Optional; सिर्फ `--packages` के साथ। `packages.packages[]` में हर workspace पैकेज की एक प्रविष्टि है (`path`, `name`, `source`, `level`, `score`, `dimensions`, `checks[]` जिनमें पास हुई जाँचों पर `origin` `package` या `inherited`, और `failedChecks`)। शीर्ष-स्तर के `level`, `score` या `checks` को कभी प्रभावित नहीं करता |

`references.npmScripts` root निर्देशों के code में लिखे literal `npm run <script>` को root `package.json` से अलग से मिलाता है। स्पष्ट रूप से example चिह्नित उल्लेख और बिना सीधे चलाने के निर्देश वाले code blocks evaluable नहीं होते। Dynamic targets, विकल्प, arguments और shell operators भी evaluable नहीं होते। Report यह तय नहीं करता कि command चलेगा या कौन सा directory लागू है। विवरण के लिए reference specification देखें।

`level`, `score`, dimensions, और checks diagnosis के लिए मौजूद रहते हैं, लेकिन संबंधित verdict `incomplete` होने पर provisional हैं। Terminal और Markdown unavailable snapshot को पहचानते हैं। Badge हमेशा maturity को दिखाता है और maturity incomplete होने पर `incomplete` value इस्तेमाल करता है, कभी L0-L4 नहीं। `verdicts` के बिना पुराने reports में `truncated: false` complete और `truncated: true` incomplete माना जाता है।

`--diff` default में **maturity** fields compare करता है (top-level `level` / `score` / `checks`) और incomplete maturity baseline या current result को reject करता है। Incomplete effective snapshot maturity diff को block नहीं करता। Check का applicable और not applicable के बीच बदलना अपना delta है (`became-applicable` / `became-not-applicable`), newly passing या newly failing से अलग।

## पैकेज के अनुसार स्कोर

::: warning 1.19.0 से उपलब्ध
`--packages` और JSON का `packages` सेक्शन 1.19.0 से उपलब्ध हैं।
:::

Monorepo में रिपॉज़िटरी स्कोर यह छिपा देता है कि किस ऐप में टेस्ट, संदर्भ या guardrails की कमी है। `--packages` उसके साथ हर पैकेज का स्कोर जोड़ता है: टर्मिनल, `--json`, `--md` और टीम रिपोर्ट में (`--repos` हर रिपॉज़िटरी के सबसे कमज़ोर पैकेज दिखाता है)।

**कौन से पैकेज।** सिर्फ़ वे जो रूट में असली workspace परिभाषा से घोषित हैं: `package.json` workspaces (npm, Yarn, Turborepo), `pnpm-workspace.yaml`, `lerna.json`, `rush.json`, Nx की `project.json` फ़ाइलें, `Cargo.toml` के `[workspace]` members, `go.work`, `settings.gradle(.kts)`, Maven के `<modules>`, पहले दो स्तरों की Bazel `BUILD` फ़ाइलें, `[tool.uv.workspace]`, `.sln` प्रोजेक्ट, `melos.yaml` या `pubspec.yaml` workspaces और Elixir umbrella ऐप्स। सिर्फ़ फ़ोल्डर का नाम काफ़ी नहीं है। हर फ़ाइल उस सबसे गहरे पैकेज की मानी जाती है जिसमें वह है।

**पैकेज क्या विरासत में लेता है।** पैकेज को उसकी अपनी फ़ाइलों और रिपॉज़िटरी रूट से विरासत में मिली चीज़ों पर स्कोर किया जाता है: रूट पर सीधे रखी फ़ाइलें (`AGENTS.md`, `CLAUDE.md`, linter और टेस्ट कॉन्फ़िगरेशन, रूट मैनिफ़ेस्ट) और रूट के छिपे फ़ोल्डरों (`.github`, `.claude`, `.cursor`, `.husky`, ...) की सारी सामग्री। पैकेज की अपनी फ़ाइल उसी नाम की रूट फ़ाइल पर भारी पड़ती है। दूसरे पैकेज और रूट के सोर्स फ़ोल्डर विरासत में नहीं मिलते। `--json` में हर पास हुई जाँच बताती है कि प्रमाण `package` में है या रूट से `inherited`।

**विरासत में मिला श्रेय कभी पैकेज का अपना नहीं दिखता।** हर पैकेज संयुक्त स्कोर के साथ सिर्फ़ अपनी फ़ाइलों का स्कोर भी दिखाता है (`--json` में `ownScore`, `ownLevel` और `inheritedPoints`)। जिस पैकेज में अपनी कोई सोर्स फ़ाइल नहीं है उसे `noOwnCode` चिह्नित किया जाता है, "सब कुछ विरासत में" दिखाया जाता है और औसत व स्तर-गणना से बाहर रखा जाता है (`withoutOwnCode` उनकी गिनती है)।

**क्या नहीं बदलता।** `--packages` के साथ या बिना, रिपॉज़िटरी का स्कोर, स्तर, जाँचें और exit code एक जैसे रहते हैं; पैकेज स्कोर कभी `--min-level` में नहीं गिने जाते।
