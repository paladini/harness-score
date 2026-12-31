# मापन और सुधार

इस गाइड का सार एक कमांड में समेटा गया है:

```bash
npx harness-score
```

स्कैनर आपके रिपॉज़िटरी को पार करता है (केवल फ़ाइलसिस्टम — बिना LLM, बिना नेटवर्क, बिना टेलीमेट्री), किसी भी AI टूल पर 36 निश्चित checks चलाता है, और अगले स्तर तक की सटीक कमियों के साथ परिपक्वता स्तर रिपोर्ट करता है:

```
  harness-score v1.0.0  /work/my-app

  Maturity: L2 · Guided   Score: 66/108 (61%)
  Detected: Cursor / Grok Build, Claude Code

  Context & Guides     ████████████████░░░░  80%
  Skills & Commands    █████████████░░░░░░░  67%
  Hooks & Guardrails   ░░░░░░░░░░░░░░░░░░░░   0%
  ...

  To reach L3: sensors ≥ 60%; ci ≥ 50%
```

> **मल्टी-टूल:** स्कैनर Cursor, Claude Code, Windsurf, Cline, Continue और अन्य टूल के harness artifacts को OR semantics से पहचानता है — यदि आप कोई एक टूल कॉन्फ़िगर करते हैं, तो Harness Score उसे गिनता है। अधिक जानकारी: [मल्टी-harness सपोर्ट](./multi-harness)।

## इंस्टॉल करना

```bash
npx harness-score                                       # no install
npm install -g harness-score                            # global binary
npm install --save-dev harness-score                    # pinned devDependency
```

[GitHub Packages](https://github.com/paladini/harness-score/pkgs/npm/harness-score)
(`@paladini/harness-score`) और [JSR](https://jsr.io/@paladini/harness-score) पर भी
Deno/Bun प्रोजेक्ट के लिए उपलब्ध है।

## लाइब्रेरी के रूप में उपयोग

CLI पूर्ण-टाइप्ड प्रोग्रामेटिक API के चारों ओर एक पतला wrapper है — कस्टम डैशबोर्ड, बॉट, या किसी भी टूल के लिए उपयोगी जो टर्मिनल आउटपुट पार्स करने के बजाय कच्चा `Report` चाहता है:

```ts
import { score } from 'harness-score';

const report = score('/path/to/repo');
console.log(report.level.name, report.score.percent, report.dimensions);
// With global scopes: score(path, { scopeFlags: ['user'] })
console.log(report.effective.level.index);
```

`Report`, `Check`, `CheckResult`, `DimensionScore`, `LevelInfo`, `ScoreSnapshot` और हर अन्य shape TypeScript declarations के रूप में शिप होते हैं — स्पष्ट `"types"` फ़ील्ड के ज़रिए resolve होते हैं, इसलिए एडिटर और `tsc` बिना अतिरिक्त कॉन्फ़िगरेशन के उन्हें पहचान लेते हैं। निचले-स्तर के building blocks भी export हैं, जो `score()` सीधे कवर नहीं करता:

```ts
import { score, computeDiff, renderMarkdown } from 'harness-score';

const report = score('/path/to/repo');
const markdown = renderMarkdown(report);          // same renderer the CLI's --md uses
```

## स्कैन कॉन्फ़िगरेशन {#scan-configuration}

डिफ़ॉल्ट रूप से स्कैनर **केवल repository maturity** मापता है — वह harness
जो code के साथ यात्रा करता है और CI में reproduce होता है। वैकल्पिक रूप से
user-level या shared harness trees शामिल करें **effective** score के लिए (developer
laptop पर agent को संभावित रूप से क्या दिखता है)।

```json
{
  "scopes": { "user": false, "system": false },
  "extraRoots": [{ "id": "team-shared", "path": "../shared-harness" }],
  "gate": "maturity"
}
```

`.harness-score.json` को scan root पर सहेजें, या `--config <file>` पास करें।
पूर्ण key reference: [Metrics & Codes — configuration](./metrics-and-codes#configuration-file-harness-scorejson).

```bash
harness-score --scope user              # repo + ~/.cursor, ~/.claude, …
harness-score --scope user,system
harness-score --gate effective --min-level 2   # gate on effective score
```

Terminal report **Maturity** (repo) और **Effective** (जब अलग हों) दिखाता है।
CI में `gate: maturity` रखें जब तक आप जानबूझकर self-hosted runners पर populated user harness के साथ न चलाएँ।

## CLI संदर्भ

```bash
harness-score [path]              # human report (default: current directory)
harness-score --json              # full report as JSON
harness-score --md report.md      # markdown report (use "-" for stdout)
harness-score --sarif harness.sarif   # SARIF 2.1.0 for Code Scanning; findings sit on AGENTS.md (or CLAUDE.md, README.md…) line 1
harness-score --html report.html  # एक आत्मनिर्भर HTML पेज: ऑफ़लाइन खुलता है, कोई स्क्रिप्ट नहीं, साझा करना आसान. एक रिपॉज़िटरी के लिए 1.19.0 से उपलब्ध (टीम मोड: 1.17.0)
harness-score --junit junit.xml       # JUnit XML for the CI test-report tab (available from 1.18.0)
harness-score --codequality gl-code-quality-report.json   # GitLab Code Quality widget (available from 1.18.0)
harness-score --badge badge.svg   # SVG pill: harness + detected level (L0–L4)
harness-score --min-level 3       # exit 1 if below L3 — the CI gate (uses gate mode)
harness-score --diff base.json    # compare maturity against a previous --json report
harness-score --config .harness-score.json
harness-score --scope user        # include user-level harness in effective score
harness-score --gate maturity     # or effective — which score --min-level uses
harness-score --repos ~/work      # टीम मोड: ~/work के अंदर हर Git रिपॉज़िटरी
```

### कई रिपॉज़िटरी स्कैन करना {#team-mode}

कई पाथ दें, या किसी फ़ोल्डर के ठीक अंदर मौजूद हर Git रिपॉज़िटरी को स्कैन करने के
लिए `--repos <dir>` का उपयोग करें। हर रिपॉज़िटरी ठीक वैसे ही स्कैन होती है जैसे
एक अकेले रन में; आउटपुट पूरी टीम का एक सारांश जोड़ता है: लेवल का वितरण, औसत स्कोर,
कौन-से टूल कहाँ कॉन्फ़िगर हैं, और वे चेक जो सबसे ज़्यादा रिपॉज़िटरी में बार-बार फ़ेल
होते हैं (सबसे व्यापक असर वाले सुधार)।

```bash
harness-score --repos ~/work                  # ~/work की हर Git रिपॉज़िटरी
harness-score ./api ./web ./mobile            # स्पष्ट सूची
harness-score --repos ~/work --md team.md     # markdown टीम रिपोर्ट
harness-score --repos ~/work --json           # समेकित JSON
harness-score --repos ~/work --min-level 2    # कोई रिपॉज़िटरी L2 से नीचे हो तो 1 पर exit
harness-score --repos ~/work --diff last-month.json   # सहेजे हुए रन के बाद क्या बदला
```

हर रिपॉज़िटरी अपनी `.harness-score.json` रखती है और उसी में खुद को
[केवल रिपोर्ट](#report-only) घोषित कर सकती है। `--badge` एक ही
रिपॉज़िटरी का वर्णन करता है और टीम मोड में उपलब्ध नहीं है। अधूरा स्कैन सूची में
दिखता है, सारांश से बाहर रहता है, और रन 2 पर exit होता है।

टीम कैसे आगे बढ़ी, यह देखने के लिए `--json > last-month.json` से एक रन सहेजें और बाद में उसे
`--diff` को दें। रिपोर्ट बताती है कि कौन-सी रिपॉज़िटरी सुधरीं या पिछड़ीं (साथ में वे चेक जो अब फ़ेल हैं या ठीक हुए),
लेवल का वितरण कैसे बदला, और कौन-से सुधार अब ज़्यादा या कम रिपॉज़िटरी तक पहुँचते हैं। रिपॉज़िटरी फ़ोल्डर के नाम से मिलाई जाती हैं;
जुड़ी या हटी हुई अलग से दिखती हैं। अगर दोनों रन में `harness-score` के संस्करण अलग थे, तो रिपोर्ट चेतावनी देती है
कि कुछ बदलाव स्कोरिंग मॉडल से आ सकता है, आपकी रिपॉज़िटरी से नहीं।


**इतिहास रखें।** `--history <dir>` जोड़ने पर हर रन `<dir>/YYYY-MM-DD.json` सहेजता है
(साधारण फ़ाइलें जो आपकी हैं; उसी दिन दूसरा रन उस दिन की फ़ाइल बदल देता है)। अगला रन खुद को सबसे
हाल के पुराने स्नैपशॉट से मिलाता है, इसलिए साप्ताहिक CI जॉब बिना किसी अतिरिक्त फ़्लैग के बताता है कि
"पिछले हफ़्ते से क्या बदला"। फ़ोल्डर को कमिट करें या CI आर्टिफ़ैक्ट के रूप में रखें। स्नैपशॉट में रिपॉज़िटरी के पाथ होते हैं, इसलिए उन्हें सार्वजनिक रिपॉज़िटरी में कमिट करने से पहले सोचें। जो स्नैपशॉट पढ़ा या तुलना नहीं किया जा सकता (ख़राब, पुराने संस्करण का या दूसरे gate से मापा गया) चेतावनी के साथ छोड़ दिया जाता है और रन फिर भी आज का स्नैपशॉट सहेजता है।

**रिपॉज़िटरी को टीम के हिसाब से समूहित करें।** `--teams teams.json`
`{"teams": {"Payments": ["api", "ledger"], "Web": ["site", "app"]}}` (फ़ोल्डर के नाम) पढ़ता है और हर टीम का
औसत, सबसे निचला लेवल और लेवल वितरण जोड़ता है। जो रिपॉज़िटरी किसी टीम में नहीं है वह "Unassigned" में दिखती है;
जो नाम स्कैन नहीं हुआ उस पर निशान लगता है। जब टीमों का सटीक क्रम मायने रखे, तो सूची को `[{"name": "Payments", "repos": ["api"]}]` के रूप में भी लिखा जा सकता है (JSON ऑब्जेक्ट `2024` जैसे संख्यात्मक नाम हमेशा सबसे पहले दिखाता है)।

**साझा करने के लिए एक पेज।** `--html report.html` एक अकेला, आत्मनिर्भर पेज लिखता है: लेवल वितरण, टीमें,
बेसलाइन के बाद क्या बदला, सबसे ज़्यादा रिपॉज़िटरी की मदद करने वाले सुधार और (`--history` के साथ) समय के साथ औसत स्कोर।
इसमें कोई स्क्रिप्ट नहीं है और इंटरनेट से कुछ लोड नहीं होता, इसलिए इसे ईमेल कर सकते हैं, टिकट में लगा सकते हैं या ऑफ़लाइन खोल सकते हैं।

```bash
harness-score --repos ~/work --teams teams.json --history ./harness-history --html report.html
```

### पूरे GitHub संगठन को स्कैन करना {#org-mode}

::: warning 2.0.0 से उपलब्ध
`--org`, `--include-archived`, `--include-forks`, `--org-cache` और `--org-concurrency` 2.0.0 से उपलब्ध हैं।
:::

`harness-score --org acme` बिना कुछ क्लोन किए GitHub संगठन (या यूज़र) की हर रिपॉज़िटरी
को स्कोर करता है और `--repos` जैसी ही टीम रिपोर्ट छापता है: लेवल का बँटवारा, औसत स्कोर
और सबसे व्यापक असर वाले सुधार। `--json`, `--md`, `--html`, `--teams`, `--history`,
`--diff` और `--min-level` सब काम करते हैं, और स्कोर उसी कमिट के लोकल स्कैन से मेल खाते हैं।

```bash
export GITHUB_TOKEN=...                       # या: gh auth login
harness-score --org acme                      # टोकन को दिखने वाली पब्लिक और प्राइवेट रिपॉज़िटरी
harness-score --org acme --html report.html --history ./harness-history
harness-score --org acme --org-cache ./.org-cache   # दोबारा शुरू होने लायक: रुका हुआ रन वहीं से आगे बढ़ता है
```

**स्कैनर सिर्फ़ यहीं नेटवर्क इस्तेमाल करता है**, और केवल तब जब आप `--org` देते हैं;
बाकी हर रन ऑफ़लाइन रहता है और नेटवर्क कोड लोड तक नहीं होता। टोकन केवल `api.github.com`
और `raw.githubusercontent.com` को भेजा जाता है, और स्कैनर रिपॉज़िटरी सूची, हर फ़ाइल ट्री और
सिर्फ़ वही फ़ाइलें पढ़ता है जिनकी जाँचों को ज़रूरत है। टोकन `GITHUB_TOKEN`, `GH_TOKEN` या
मौजूदा `gh auth login` से आता है; उसे आर्ग्युमेंट के रूप में कभी नहीं लिया जाता, न छापा या सहेजा जाता है।
टोकन के बिना सिर्फ़ पब्लिक रिपॉज़िटरी मिलती हैं, GitHub की 60 अनुरोध प्रति घंटे की सीमा के साथ।

- **कौन-सी रिपॉज़िटरी।** आर्काइव्ड रिपॉज़िटरी और फ़ोर्क छोड़ दिए जाते हैं; उन्हें स्कोर
  करने के लिए `--include-archived` या `--include-forks` जोड़ें। खाली रिपॉज़िटरी भी छोड़ी जाती हैं।
- **रेट लिमिट।** छोटे इंतज़ार अपने आप हो जाते हैं। जब GitHub लंबा इंतज़ार माँगता है, रन रुक जाता है,
  जो स्कैन नहीं हुआ उसकी सूची छापता है और कोड 2 से बाहर निकलता है; `--org-cache <dir>`
  (हर रिपॉज़िटरी का एक JSON, कमिट के आधार पर) के साथ वही कमांड दोबारा चलाने पर रन वहीं से आगे बढ़ता है।
  बिना बदले कमिट कैश से आते हैं।
- **बड़े संगठन।** `--org-concurrency <n>` (डिफ़ॉल्ट 4, अधिकतम 16) तय करता है कि एक साथ कितनी
  रिपॉज़िटरी स्कोर हों। जो रिपॉज़िटरी GitHub से एक बार में सूचीबद्ध होने के लिए बहुत बड़ी है, या जिसमें
  1,500 से ज़्यादा फ़ाइलें पढ़नी पड़ें, उसे "स्कैन नहीं हुई" बताया जाता है (उसे लोकल में स्कोर करें) और रन कोड 2 से निकलता है।
- **सीमाएँ।** `--config`, `--scope`, `--references` और `--conflicts` लोकल फ़ाइलें पढ़ते हैं और
  `--org` के साथ उपलब्ध नहीं हैं; हर रिपॉज़िटरी की अपनी `.harness-score.json` मानी जाती है और
  यूज़र-स्तर की harness फ़ाइलें कभी नहीं पढ़ी जातीं।

- **अधूरा रन खुद बताता है।** अगर कोई चुनी हुई रिपॉज़िटरी छूट जाए, तो `--org --json` `org-report` दस्तावेज़ छापता है जिसमें `scanComplete` और `coverage`
  (`scanComplete`, `failed`, `notScanned` और कारण सहित छोड़ी गई रिपॉज़िटरी) जुड़ता है, और टर्मिनल,
  Markdown व HTML रिपोर्ट "INCOMPLETE: N of M repositories" से शुरू होती हैं, ताकि अधूरी रिपोर्ट पूरी न लगे।
- **कैश में निजी डेटा होता है।** `--org-cache` हर रिपॉज़िटरी की रिपोर्ट (पाथ और सबूत की पंक्तियाँ, प्राइवेट
  रिपॉज़िटरी की भी) सिर्फ़ मालिक के पढ़ने लायक फ़ाइलों में रखता है, टोकन कभी नहीं। इसे किसी कमिट होने वाली
  रिपॉज़िटरी से बाहर रखें। एंट्री तभी दोबारा इस्तेमाल होती है जब कमिट, स्कैनर बिल्ड और सेटिंग्स वही हों। कैश के बिना
  हर रिपॉज़िटरी पर दो से तीन अनुरोध लगते हैं (बिना टोकन 60 प्रति घंटा)। ज़रूरत न रहने पर फ़ोल्डर हटा दें (`rm -r <dir>`)।
- **हर रिपॉज़िटरी की अपनी कॉन्फ़िगरेशन।** लोकल स्कैन की तरह हर रिपॉज़िटरी की `.harness-score.json`
  (`reportOnly` समेत) मानी जाती है।
- **समय के साथ रिपोर्ट।** `--html`, `--history` और `--diff` टीम मोड की तरह काम करते हैं। जिस रन में कुछ रिपॉज़िटरी छूट गईं, वह हिस्ट्री स्नैपशॉट नहीं सहेजता (अगली तुलना उन्हें हटाया हुआ दिखाती), और उसके diff में `scanComplete: false` और `coverage` होता है। `--org-group-by topics` GitHub टॉपिक से समूह बनाता है; अपने समूह के लिए `--teams <फ़ाइल>` इस्तेमाल करें (दोनों नहीं)।

### समय के साथ स्कोर ट्रैक करना {#diff-mode}

`--diff <file>` वर्तमान स्कैन की तुलना पहले `--json` रन से सहेजी गई baseline रिपोर्ट से करता है — स्तर और स्कोर के deltas, प्रति-आयाम गति, और ठीक-ठीक कौन-से checks बदले:

```bash
harness-score --json > baseline.json   # save today's report
# ...later, after changes...
harness-score --diff baseline.json     # see what moved
```

```
  Compared to baseline:
    Level: L2 · Guided → L3 · Sensing (+1)
    Score: 61/108 (56%) → 84/108 (78%) (+22pp)
    Sensors & Feedback   20% → 90% (+70pp)
    Newly passing: SNS-01, SNS-02, SNS-04, CI-01, CI-02
```

`--diff` `--json` (payload में `current`/`baseline`/`diff` जोड़ता है) और `--md` («Compared to baseline» सेक्शन जोड़ता है) दोनों के साथ काम करता है — GitHub Action PR पर «harness score L2 से L3 हो गया» जैसी टिप्पणियाँ पोस्ट करने के लिए इसी का उपयोग करता है।

## गायब फ़ाइलें जनरेट करें {#init}

```bash
npx harness-score init            # प्रीव्यू: फ़ाइलें, साक्ष्य, पहले और बाद का स्तर
npx harness-score init --write    # जो फ़ाइलें अभी नहीं हैं उन्हें बनाएँ
npx harness-score init --force    # मौजूदा फ़ाइलें भी ओवरराइट करें (स्पष्ट रूप से, कभी डिफ़ॉल्ट नहीं)
```

`init` स्कोर से सीधे सुधार तक ले जाता है। यह रिपॉज़िटरी से तथ्य पढ़ता है (`package.json` की scripts और lockfile, `pyproject.toml`, `go.mod`, `Cargo.toml`, `Makefile` टार्गेट, linter कॉन्फ़िग, शीर्ष-स्तर डायरेक्टरी, CI वर्कफ़्लो के नाम) और असली कमांड के साथ `AGENTS.md` लिखता है, तथा `.claude/settings.json` जिसमें force push के लिए deny नियम (जब `.git` हो), `.env` पढ़ने के लिए deny नियम (जब ऐसी फ़ाइलें हों) और हर edit के बाद पहचाने गए formatter या linter को चलाने वाला feedback hook होता है।

अगर रिपॉज़िटरी में पहले से `CLAUDE.md`, `.claude/CLAUDE.md` या `GEMINI.md` है, तो `init` निर्देशों का दूसरा सेट नहीं लिखता: वह एक `AGENTS.md` लिखता है जो सिर्फ़ उसी फ़ाइल की ओर इशारा करता है, ताकि `AGENTS.md` पढ़ने वाले टूल को वही पाठ मिले और निर्देशों का एक ही स्रोत रहे। स्कोर किसी पॉइंटर को उस फ़ाइल से आँकता है जिसकी ओर वह इशारा करता है।

जो टूल रिपॉज़िटरी पहले से इस्तेमाल करती है, उसके लिए `init` उसी टूल की फ़ाइल लिखता है: `.cursor/` या `.cursorrules` होने पर lint feedback hook वाली `.cursor/hooks.json`, और `.codex/` होने पर force push के `forbidden` नियम वाली `.codex/rules/default.rules`। कोई टूल न दिखे तो डिफ़ॉल्ट Claude Code है। Cursor के gate के लिए स्क्रिप्ट चाहिए, इसलिए कोई गढ़ी नहीं जाती।

Gemini CLI (`GEMINI.md` या `.gemini/`) के लिए `AfterTool` lint hook वाली `.gemini/settings.json`, और GitHub Copilot (`.github/copilot-instructions.md` या `.github/hooks/`) के लिए `postToolUse` lint hook वाली `.github/hooks/lint-after-edit.json` लिखी जाती है। हर edit के बाद केवल तेज़ linter (eslint, ruff, rubocop, composer lint) चलता है; कंपाइल पर निर्भर (clippy, golangci-lint) `AGENTS.md` की चेकलिस्ट में रहते हैं। Kiro अभी नहीं लिखा जाता क्योंकि उसका hook फ़ॉर्मेट पुष्ट नहीं है।

यह नियतात्मक है (कोई LLM नहीं, कोई नेटवर्क नहीं) और सतर्क: जिस फ़ाइल में कहने को कुछ असली नहीं है वह जनरेट नहीं होती, जिन सेक्शनों के तथ्य नहीं मिले वे भरने के बजाय छोड़ दिए जाते हैं, और प्रीव्यू लिखी जाने वाली फ़ाइलों पर गणना किया गया पहले-बाद का स्कोर दिखाता है। जो रिपॉज़िटरी से नहीं पढ़ा जा सकता (आर्किटेक्चर, अनिवार्य नियम, scoped नियम, skills) उसे "अभी भी इंसान चाहिए" में सूचीबद्ध किया जाता है। मौजूदा फ़ाइल `--force` के बिना कभी ओवरराइट नहीं होती, और लिखते समय symbolic link कभी फ़ॉलो नहीं किए जाते। `init` नाम की डायरेक्टरी स्कैन करने के लिए `./init` दें।

## Cursor प्लगइन {#the-cursor-plugin}

[इस रिपॉ repo के प्लगइन डायरेक्टरी](https://github.com/paladini/harness-score/tree/main/plugins/cursor) से **Harness Score** इंस्टॉल करें
(Cursor Marketplace लिस्टिंग जमा है और समीक्षा लंबित है — लाइव होने पर यह लिंक वहाँ चला जाएगा) और आपको मिलेगा:

- **`/harness-audit`** — खुले workspace पर स्कैनर चलाता है और एजेंट से रिपोर्ट उसकी शीर्ष remediations के साथ प्रस्तुत करवाता है।
- **`harness-engineering` skill** — जब आप «ठीक करो» या «मेरा harness सुधारो» कहते हैं, तो एजेंट जानता है कि इस गाइड की recipes के अनुसार missing artifacts कैसे लिखने हैं।

विश्लेषण हमेशा deterministic CLI ही है; मॉडल केवल परिणाम दिखाता है और आपके कहे अनुसार सुधार लागू करता है।

## CI गेट {#ci-gate}

Harness चुपचाप पीछे हट जाता है — किसी ने सफ़ाई में `hooks.json` हटा दिया, rules फ़ाइल सड़ गई। CI में अपना स्तर केवल ऊपर की ओर रखें:

```yaml
- name: Harness gate
  run: npx -y harness-score --min-level 3
```

या packaged action का उपयोग करें, जो बैज भी emit करता है:

```yaml
- uses: paladini/harness-score@v1
  with:
    min-level: '3'
    badge: 'harness-badge.svg'
```

### केवल रिपोर्ट वाली रिपॉज़िटरी {#report-only}

हो सकता है कि कोई पुरानी (legacy) रिपॉज़िटरी उस न्यूनतम स्तर से नीचे हो जो आप नई
services से माँगते हैं। उसे रिपोर्ट में रखने और फिर भी CI को fail न होने देने के लिए,
उसी रिपॉज़िटरी की `.harness-score.json` में यह लिखें:

```json
{ "reportOnly": true }
```

रिपॉज़िटरी पहले की तरह scan होती है, उसे score मिलता है, वह सूची में दिखती है और टीम के
औसत में गिनी जाती है। बदलता सिर्फ़ इतना है कि उसका स्तर `--min-level` से नीचे होने पर रन
fail नहीं होता। Terminal, Markdown और JSON रिपोर्ट तथा Action का job summary बताते हैं कि
न्यूनतम स्तर लागू नहीं किया गया और क्यों।

मान लीजिए न्यूनतम स्तर L2 है, `reportOnly` वाली एक पुरानी रिपॉज़िटरी L0 पर है और एक नई service है:

| Scan | नई service L1 पर | नई service L2 पर |
|---|---|---|
| टीम scan | exit 1, सिर्फ़ service को fail बताया जाता है | exit 0 |
| `--enforce-min-level` के साथ टीम scan | exit 1, दोनों के नाम आते हैं | exit 1, पुरानी रिपॉज़िटरी का नाम आता है |
| सिर्फ़ पुरानी रिपॉज़िटरी | exit 0 | exit 0 |
| सिर्फ़ नई service | exit 1 | exit 0 |

अमान्य configuration, गलत उपयोग या gate के अधूरे scan पर exit code अब भी 2 रहता है।

```yaml
# टीम scan: पुरानी रिपॉज़िटरी सूची में रहती हैं, नई services के लिए L2 ज़रूरी है
- run: npx -y harness-score@1.17.0 --repos ./checkouts --min-level 2 --md team.md

# या हर रिपॉज़िटरी में Action के साथ
- uses: paladini/harness-score@v1
  with:
    min-level: '2'
    # enforce-min-level: 'true'   # reportOnly को अनदेखा करें
```

**फ़ैसला किसका चलता है।** सबसे पहले `--enforce-min-level` (Action का input
`enforce-min-level`), फिर `--config` से दी गई फ़ाइल, और अंत में रिपॉज़िटरी की अपनी फ़ाइल।
`--config` देने पर रिपॉज़िटरी की फ़ाइल पूरी तरह बदल जाती है: दी गई फ़ाइल में `reportOnly` न हो
तो न्यूनतम स्तर scan की गई हर रिपॉज़िटरी पर लागू होता है; हो तो किसी पर नहीं।

**Governance।** जो भी `.harness-score.json` बदल सकता है, वह रिपॉज़िटरी को छूट दे सकता है,
यहाँ तक कि उसी pull request में जिसकी जाँच हो रही है। इस फ़ाइल के लिए review अनिवार्य करें
(जैसे `CODEOWNERS` से), या `--enforce-min-level` ऐसे workflow में लगाएँ जिसे pull request
बदल न सके।

**अपनाने का क्रम।** `reportOnly` के लिए harness-score 1.17.0 या उससे नया version चाहिए।
पुराने versions अनजान keys को अस्वीकार करके 2 पर exit होते हैं। इसलिए पहले रिपॉज़िटरी को
scan करने वाले CLI और Action के सभी pinned versions अपडेट करें, उसके बाद ही यह key commit
करें। अगर पुराना Action `version` के ज़रिए नया CLI चलाता है, तो वह इस घोषणा को अनदेखा करके
न्यूनतम स्तर लागू करता रहता है। `enforce-min-level: 'true'` के लिए भी 1.17.0 या उससे नया
version चाहिए।

### कंपनी नीति और छूट {#policies-and-waivers}

_1.20.0 से उपलब्ध।_ पुराने संस्करण `policy`, `waivers` और `--policy` को अज्ञात मानकर अस्वीकार कर देते हैं।

कंपनी अपना मानक तय कर सकती है और स्कोर को छुए बिना उचित कारण वाले अपवाद दर्ज कर सकती है। इसके दो हिस्से हैं।

**साझा नीति** एक लोकल JSON फ़ाइल है जिसे कई रिपॉज़िटरी दोबारा उपयोग करती हैं:

```json
{
  "name": "Acme engineering baseline",
  "require": ["CTX-01", "HKS-03", "CI-02"],
  "minLevel": 2,
  "maxWaiverDays": 90,
  "noWaiver": ["HKS-03"],
  "allowRepoWaivers": false,
  "approvedWaivers": []
}
```

इसे `--policy ../policies/acme.json` से लागू करें। रिपॉज़िटरी अपनी `.harness-score.json` में `"policy": "policies/acme.json"` से भी एक नीति बता सकती है, पर वह पाथ रिपॉज़िटरी के भीतर ही रहना चाहिए (बाहर जाने वाले symlink अस्वीकार हैं), क्योंकि उस फ़ाइल को रिपॉज़िटरी संपादित करने वाला नियंत्रित करता है। फ़ाइल केवल डिस्क से पढ़ी जाती है: harness-score इसे कभी डाउनलोड नहीं करता, `--verify` दिए बिना स्कैन की जा रही रिपॉज़िटरी का कोड कभी नहीं चलाता और किसी त्रुटि में नीति फ़ाइल की सामग्री कभी नहीं छापता।

**छूट (`waivers`)** रिपॉज़िटरी की `.harness-score.json` में रहती हैं। हर छूट में check, कारण, ज़िम्मेदार व्यक्ति और समाप्ति तिथि ज़रूरी हैं:

```json
{
  "waivers": [
    {
      "check": "HKS-03",
      "reason": "Vendor sandbox blocks hooks until the migration ends",
      "owner": "platform-team",
      "expires": "2027-03-31"
    }
  ]
}
```

हर हिस्सा क्या करता है:

- `require` उन checks की सूची है जो हर रिपॉज़िटरी में पास होने चाहिए। विफल होने वाला ज़रूरी check नीति का उल्लंघन है और रन कोड 1 के साथ समाप्त होता है।
- छूट किसी विफल ज़रूरी check को `expires` तिथि तक (उसी दिन सहित) माफ़ करती है। उसके बाद उल्लंघन लौट आता है, इसलिए अपवाद हमेशा नहीं टिकते।
- `maxWaiverDays` बहुत दूर की समाप्ति वाली छूट को अस्वीकार करता है। `noWaiver` उन checks की सूची है जिन्हें कोई माफ़ नहीं कर सकता। `HYG-03`, `HYG-04` और `HYG-06` (लीक हुए क्रेडेंशियल) को कभी माफ़ नहीं किया जा सकता।
- `rules` में किसी ज़रूरी check को `off` करना उल्लंघन है, छूट नहीं।
- `minLevel` वह स्तर है जो रिपॉज़िटरी को सचमुच हासिल करना होगा।
- `allowRepoWaivers: false` नीति को रिपॉज़िटरी की अपनी कॉन्फ़िग में लिखी छूटों को अनदेखा करवाता है (वे `rejected` दिखती हैं)। केवल नीति की अपनी `approvedWaivers` (छूट जैसे ही फ़ील्ड, नीति इस्तेमाल करने वाली हर रिपॉज़िटरी पर लागू) गिनी जाती हैं। इसका उपयोग तब करें जब छूट जाँची जा रही टीम के बजाय कंपनी द्वारा स्वीकृत होनी चाहिए।
- `noExclude: true` से `scan.exclude` सेट करने वाली कोई भी रिपॉज़िटरी नीति का उल्लंघन करती है। इसके बिना, जो ज़रूरी check विफल होता है और केवल इसलिए पास होता है कि `scan.exclude` प्रमाण छिपा देता है, वह `required-excluded` उल्लंघन है (1.21.0 से उपलब्ध)।

**स्कोर कभी नहीं बदलता।** छूट केवल नीति का निर्णय बदलती है। अंक, प्रतिशत, स्तर, आयाम और हर check का परिणाम ठीक वैसा ही रहता है जैसा मापा गया, इसलिए दो रिपॉज़िटरी तुलनीय रहती हैं। हर रिपोर्ट (टर्मिनल, Markdown और JSON) `policy` ब्लॉक में हर छूट को ज़िम्मेदार व्यक्ति, समाप्ति, कारण और स्थिति (`active`, `expired`, `unused` या `rejected`) के साथ दिखाती है। जो छूट अब कुछ माफ़ नहीं करती वह `unused` चिह्नित होती है ताकि उसे हटाया जाए।

**परिणाम दिन पर निर्भर करता है।** समाप्ति की जाँच आज की तिथि (UTC) से होती है और रिपोर्ट उसे `policy.asOf` में दर्ज करती है। किसी भी दिन वही उत्तर पाने के लिए (टेस्ट में, या यह देखने के लिए कि अगले महीने क्या समाप्त होगा) `--as-of 2027-04-01` दें। harness-score में और कहीं घड़ी नहीं पढ़ी जाती।

```bash
harness-score --policy ../policies/acme.json --min-level 2
harness-score --policy ../policies/acme.json --as-of 2027-04-01   # अप्रैल तक क्या समाप्त होगा
```

टीम मोड (`--repos`) में हर रिपॉज़िटरी को उसकी अपनी छूटों से परखा जाता है और हर उल्लंघन रिपॉज़िटरी पाथ के साथ stderr पर सूचीबद्ध होता है।

**गवर्नेंस।** जो भी `.harness-score.json` संपादित कर सकता है वह छूट जोड़ सकता है, जाँचे जा रहे pull request में भी। रिपॉज़िटरी की हर सक्रिय छूट stderr पर "waiver granted by repo config" के रूप में छपती है, पर यह स्वीकृति नहीं है: समीक्षकों को इस फ़ाइल के बदलाव स्वीकृत करने होंगे, बेहतर हो कि `.harness-score.json` पर `CODEOWNERS` हो। निर्णय रिपॉज़िटरी से हटाने के लिए `--policy` ऐसे workflow से दें जिसे pull request बदल न सके, और `"allowRepoWaivers": false` रखें। `reportOnly` केवल `--min-level` को ढीला करता है; नीति के उल्लंघन फिर भी रन को विफल करते हैं।

`--json` में `policy` ब्लॉक ([JSON अनुबंध](/reference/json-contract) में वर्णित) हर छूट और हर उल्लंघन को एक finding के रूप में सूचीबद्ध करता है, जिसमें स्थिर `id` (जैसे `required-failing:HKS-01`), `severity`, `message`, चिपकाने योग्य `fix` और `docsUrl` होते हैं। यह एकमात्र वैकल्पिक भाग है जो एग्ज़िट कोड बदलता है, और `policy.asOf` रिपोर्ट की एकमात्र तिथि है: वह दिन जिससे समाप्ति जाँची गई, टाइमस्टैम्प नहीं।

## अपनी परिपक्वता दिखाएँ {#show-your-maturity}

Harness Score **दो ब्रांडेड SVG फ़ॉर्मेट** शिप करता है, स्कैनर की progress bars के समान visual language में — कोई shields.io नहीं, कोई paid service नहीं, render समय पर नेटवर्क नहीं:

| फ़ॉर्मेट | फ़ाइलें | दिखाता है | सबसे अच्छा |
|---|---|---|---|
| **बैज** | `harness-badge.svg` या `badge-l0.svg` … `badge-l4.svg` | `harness` · `L4` | README पंक्ति (112×20 कैप्सूल बैज) |
| **शेयर कार्ड** | `card-l0.svg` … `card-l4.svg` | स्तर नाम के साथ पूर्ण बैनर | सोशल पोस्ट, repo hero (860×240) |

बैज हमेशा **केवल स्तर** (`L0`–`L4`) दिखाता है। स्तर नाम
(Unharnessed, Guided, …) शेयर कार्ड और स्कैनर आउटपुट में होते हैं।

कैप्सूल बैज एक जैसा दिखता है चाहे CI उसे दोबारा generate करे या आप static फ़ाइल pin करें —
केवल wiring अलग है।

### बैज — स्व-अपडेट (अनुशंसित)

`harness-score --badge` स्कैनर द्वारा detect किए गए स्तर के लिए SVG लिखता है।
CI में एक बार wire करें; README की छवि आपके harness के सुधरने पर खुद अपडेट होती रहती है।

```yaml
# .github/workflows/harness.yml
name: Harness Score
on: { push: { branches: [main] } }
permissions: { contents: write }
jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: paladini/harness-score@v1
        with: { badge: 'harness-badge.svg' }
      - uses: JamesIves/github-pages-deploy-action@v4
        with: { branch: badges, folder: ., clean: false }
```

README में published फ़ाइल reference करें — पूर्ण copy-paste recipes
[Embed snippets](#embed-snippets) में:

```md
<img alt="Harness Score" src="https://raw.githubusercontent.com/<you>/<repo>/badges/harness-badge.svg" height="20">
```

`<img>` पर `height="20"` सेट करें ताकि कैप्सूल बैज उसी पंक्ति में npm/CI shields के साथ align हो
(112×20 SVG; केवल स्तर — स्कोर प्रतिशत CLI रिपोर्ट में रहता है)।

Dogfood उदाहरण (इस गाइड का GitHub Pages पर live बैज):

<div class="hs-visual">
  <p class="hs-visual-label">Badge (this repo)</p>
  <div class="hs-badge-row">
    <img class="hs-badge" src="/harness-badge.svg" alt="Harness Score" height="20">
  </div>
</div>

detect किए गए स्तर का matching शेयर कार्ड
`harness-card.svg` के रूप में publish होता है (वर्तमान में इस रिपॉ के लिए L4):

<img class="hs-share-card" src="/harness-card.svg" alt="Harness Score L4 · Self-correcting">

### बैज — स्तर pin करें

वही कैप्सूल बैज, static फ़ाइल — यदि आप CI से छवि regenerate नहीं चाहते, तो `badge-l0.svg` … `badge-l4.svg` चुनें। Markdown, HTML, iframe, JSX और अन्य के लिए [Embed snippets](#embed-snippets) देखें।

### शेयर कार्ड

hero छवि या सोशल पोस्ट के लिए, बैनर शेयर कार्ड का उपयोग करें — इसमें स्तर नाम
(`Unharnessed`, `Guided`, …) शामिल है:

| Level | Badge | Share card |
|---|---|---|
| L0 · Unharnessed | [badge-l0.svg](https://paladini.github.io/harness-score/maturity/badge-l0.svg) | [card-l0.svg](https://paladini.github.io/harness-score/maturity/card-l0.svg) |
| L1 · Documented | [badge-l1.svg](https://paladini.github.io/harness-score/maturity/badge-l1.svg) | [card-l1.svg](https://paladini.github.io/harness-score/maturity/card-l1.svg) |
| L2 · Guided | [badge-l2.svg](https://paladini.github.io/harness-score/maturity/badge-l2.svg) | [card-l2.svg](https://paladini.github.io/harness-score/maturity/card-l2.svg) |
| L3 · Sensing | [badge-l3.svg](https://paladini.github.io/harness-score/maturity/badge-l3.svg) | [card-l3.svg](https://paladini.github.io/harness-score/maturity/card-l3.svg) |
| L4 · Self-correcting | [badge-l4.svg](https://paladini.github.io/harness-score/maturity/badge-l4.svg) | [card-l4.svg](https://paladini.github.io/harness-score/maturity/card-l4.svg) |

<div class="hs-visual">
  <p class="hs-visual-label">All badge levels (112×20)</p>
  <div class="hs-badge-row">
    <img class="hs-badge" alt="L0" src="/maturity/badge-l0.svg" height="20">
    <img class="hs-badge" alt="L1" src="/maturity/badge-l1.svg" height="20">
    <img class="hs-badge" alt="L2" src="/maturity/badge-l2.svg" height="20">
    <img class="hs-badge" alt="L3" src="/maturity/badge-l3.svg" height="20">
    <img class="hs-badge" alt="L4" src="/maturity/badge-l4.svg" height="20">
  </div>
</div>

<div class="hs-visual">
  <p class="hs-visual-label">Share card example (860×240)</p>
  <img class="hs-share-card" alt="L4 · Self-correcting" src="/maturity/card-l4.svg">
  <p class="hs-visual-detail">ऊपर की तालिका से कोई भी स्तर डाउनलोड करें — शेयर कार्ड में स्तर नाम शामिल होता है।</p>
</div>

## Embed snippets {#embed-snippets}

शेयर करने के लिए copy-paste recipes। placeholders बदलें:

| Placeholder | स्व-अपडेट बैज | pin किया बैज (स्तर `{N}`) | शेयर कार्ड |
|---|---|---|---|
| `{BADGE_URL}` | `https://raw.githubusercontent.com/{owner}/{repo}/badges/harness-badge.svg` | `https://paladini.github.io/harness-score/maturity/badge-l{N}.svg` | — |
| `{CARD_URL}` | — | — | `https://paladini.github.io/harness-score/maturity/card-l{N}.svg` |
| `{LINK}` | आपका repo या `https://paladini.github.io/harness-score/` | वही | वही |

`{N}` `0`–`4` है। इस रिपॉ का live बैज (आपके fork पर CI की ज़रूरत नहीं):
`https://raw.githubusercontent.com/paladini/harness-score/main/docs/public/harness-badge.svg`

**बैज आकार:** 112×20 — हमेशा `height="20"` (या `height={20}`) सेट करें ताकि कैप्सूल बैज shields.io बैज के साथ align हो।

### बैज — Markdown

केवल छवि (GitHub, GitLab, dev.to — यदि plain `![]()` stretch करता है तो HTML उपयोग करें):

```md
<img alt="Harness Score L4" src="{BADGE_URL}" height="20">
```

लिंक्ड (क्लिक योग्य):

```md
[![Harness Score L4]({BADGE_URL})]({LINK})
```

Reference-style:

```md
[![Harness Score][hs-badge]][hs-link]

[hs-badge]: {BADGE_URL}
[hs-link]: {LINK}
```

### बैज — HTML

```html
<img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
```

लिंक्ड:

```html
<a href="{LINK}">
  <img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
</a>
```

### बैज — iframe

CMS या wiki जो केवल iframe अनुमति देते हैं (`<img>` नहीं):

```html
<iframe
  src="{BADGE_URL}"
  title="Harness Score L4"
  width="112"
  height="20"
  style="border:0;overflow:hidden"
></iframe>
```

### बैज — SVG object / embed

```html
<object data="{BADGE_URL}" type="image/svg+xml" width="112" height="20">
  <a href="{BADGE_URL}">Harness Score L4</a>
</object>
```

```html
<embed src="{BADGE_URL}" type="image/svg+xml" width="112" height="20" />
```

### बैज — JSX / React

```jsx
<a href="{LINK}">
  <img
    alt="Harness Score L4"
    src="{BADGE_URL}"
    height={20}
    width={112}
    style={{ verticalAlign: 'middle' }}
  />
</a>
```

### बैज — AsciiDoc

```asciidoc
image:{BADGE_URL}[Harness Score L4,link={LINK},height=20]
```

### बैज — BBCode (forums)

```text
[url={LINK}][img]{BADGE_URL}[/img][/url]
```

### बैज — direct URL

chat, Notion image block, Slack, Discord, या किसी भी टूल में paste करें जो
raw image URL स्वीकार करता है:

```text
{BADGE_URL}
```

### शेयर कार्ड — Markdown / HTML

README hero, blog posts, या social previews के लिए बैनर (`{N}` = `0`–`4`):

```md
[![Harness Score L4 · Self-correcting]({CARD_URL})]({LINK})
```

```html
<a href="{LINK}">
  <img
    alt="Harness Score L4 · Self-correcting"
    src="{CARD_URL}"
    width="560"
    style="max-width:100%;height:auto;border-radius:8px"
  />
</a>
```

### शेयर कार्ड — iframe

```html
<iframe
  src="{CARD_URL}"
  title="Harness Score L4 · Self-correcting"
  width="560"
  height="157"
  style="border:0;max-width:100%"
></iframe>
```

### शेयर कार्ड — direct URL

```text
{CARD_URL}
```

### Worked example (pinned L3 badge)

```md
<a href="https://paladini.github.io/harness-score/">
  <img alt="Harness Score L3" src="https://paladini.github.io/harness-score/maturity/badge-l3.svg" height="20">
</a>
```

```html
<iframe
  src="https://paladini.github.io/harness-score/maturity/badge-l3.svg"
  title="Harness Score L3"
  width="112"
  height="20"
  style="border:0"
></iframe>
```

> **shields.io पसंद है?** आपका Action एक छोटी JSON फ़ाइल भी लिख सकता है और
> [shields endpoint](https://shields.io/badges/endpoint-badge) की ओर point कर सकता है
> (`{ "schemaVersion": 1, "label": "harness", "message": "L3", "color": "brightgreen" }`)।
> ऊपर के brand SVG self-contained हैं और किसी third party की ज़रूरत नहीं।

## check कैटलॉग {#the-check-catalog}

स्कैनर जो checks चलाता है, उनकी remediation recipe के साथ। check IDs स्थिर हैं; CLI प्रत्येक failure को यहाँ के entry से लिंक करता है।

### Context & Guides (20 pts)

#### CTX-01 · Agent context file present — 4 pts {#ctx-01}
Project guide मौजूद है: root `AGENTS.md`, `AGENT.md`, `AGENTS.local.md`, `CLAUDE.md`, या `GEMINI.md`, या Claude Code
`.claude/CLAUDE.md` / `.claude/AGENTS.md` पर session-start instructions (scoped rules नहीं), या JetBrains Junie का legacy `.junie/guidelines.md`। Junie की `.junie/AGENTS.md` nested `AGENTS.md` rule (CTX-03..06) के रूप में गिनी जाती है, जैसे Junie के supported tool बनने से पहले।
**सुधार:** `AGENTS.md` बनाएँ जो इनका उत्तर दे: यह प्रोजेक्ट क्या है, build और test कैसे करें, कौन-सी conventions लागू हैं, क्या कभी न छुएँ। recipe
[अध्याय 3](./guides-feedforward#writing-an-agents-md-that-works) में।

#### CTX-02 · Context file is substantive — 3 pts {#ctx-02}
≥20 meaningful lines और ≥2 headings — stub को अंक नहीं मिलते।
सिर्फ़ असली Markdown headings गिनी जाती हैं: `#` headings और setext headings (जिस line
के नीचे `===` या `---` हो)। code block, HTML comment या frontmatter के अंदर की `#`
line नहीं गिनी जाती।
**सुधार:** layout, build और test commands, conventions, और वर्जित क्षेत्र कवर करें।
विवरण से commands; rules paste करने के बजाय उनकी ओर point करें।

#### CTX-03 · Scoped rules in use — 4 pts {#ctx-03}
किसी भी supported tool के लिए कम से कम एक scoped rule फ़ाइल (जैसे `.cursor/rules/*.mdc`,
`.windsurf/rules/*.md`, `.clinerules/*.md`, `.cline/rules/*.md`, `.devin/rules/*.md`, `.continue/rules/*.md`,
`.github/copilot-instructions.md`, `.github/instructions/*.instructions.md`, `.rules`, `.agents/rules/*`, `.claude/rules/**/*.md`, `.junie/rules/*.md`, `.kilo/rules/*.md`, `.kiro/steering/*.md`, `.grok/rules/*.md`)। code subdirectories में nested context
फ़ाइलें (root के नीचे, `.claude/CLAUDE.md` या `.claude/AGENTS.md` को छोड़कर `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) भी गिनती हैं — Claude
Code और Codex जैसे टूल में ये directory-scoped rules हैं।
**सुधार:** एक छोटी always-on rule से शुरू करें जिसमें अपरिहार्य नियम हों,
फिर प्रति area path-scoped rules (या प्रति subtree nested context फ़ाइलें) जोड़ें।

#### CTX-04 · Rules have valid frontmatter — 3 pts {#ctx-04}
हर rule activation metadata declare करती है (`description`, `globs`/`trigger`/`paths`/`applyTo`, या `alwaysApply`)।
टूल जो metadata के बिना auto-load करते हैं — `.continue/rules/*`, `.cline/rules/*`, `.clinerules/*`, `.rules`, `.github/copilot-instructions.md`, `.junie/rules/*`, `.kilo/rules/*`, `.kiro/steering/*`, `.grok/rules/*`, `.claude/rules/*` (optional `paths` only), और nested
context फ़ाइलें — construction से pass होती हैं।
**सुधार:** frontmatter block जोड़ें; इसके बिना एजेंट decide नहीं कर सकता कि rule
कब लागू हो।

#### CTX-05 · Rules are scoped — 2 pts {#ctx-05}
हर rule blanket always-on नहीं है। nested context फ़ाइलें scoped गिनती हैं —
वे केवल अपने subtree पर लागू होती हैं। Claude Code `.claude/rules/*.md` बिना `paths` frontmatter always-on है; केवल एक rule पर `paths` छोड़ें, या `paths:` से scope करें।
**सुधार:** rules को paths (`globs:`, `trigger:` glob, `paths:`, `applyTo:`, Kiro `inclusion: fileMatch`) तक सीमित करें
ताकि relevant होने पर ही load हों — हर always-on rule हर request के context पर tax लगाती है।

#### CTX-06 · No bloated rules — 2 pts {#ctx-06}
कोई single rule 500 lines से अधिक नहीं।
**सुधार:** concern के अनुसार split करें, या procedural content को skill में ले जाएँ।

#### CTX-07 · README present — 1 pt {#ctx-07}
**सुधार:** README.md जोड़ें; यह humans के लिए पहला orientation document है और
agents के लिए fallback।

#### CTX-08 · No legacy .cursorrules — 1 pt {#ctx-08}
deprecated single-file फ़ॉर्मेट absent है (या modern scoped rules भी मौजूद हैं)।
**सुधार:** `.cursorrules` content को अपने टूल की scoped rules में migrate करें।

### Skills & Commands (17 pts)

#### SKL-01 · At least one skill — 4 pts {#skl-01}
`.cursor/skills/<name>/`, `.claude/skills/<name>/`, `.commandcode/skills/**/`, `.agents/skills/<name>/`, `.cline/skills/<name>/`, `.clinerules/skills/<name>/`, `.devin/skills/<name>/`, `.junie/skills/<name>/`, `.kilo/skills/<name>/`, `.kiro/skills/<name>/`, `.grok/skills/<name>/`, `.gemini/skills/<name>/`, `.github/skills/<name>/` या `.opencode/skills/<name>/` के अंतर्गत `SKILL.md`; या जब scan root Claude Code / Cursor plugin repository हो — default plugin `skills/<name>/` के अंतर्गत (scan root पर `.claude-plugin/plugin.json` या `.cursor-plugin/plugin.json`)।
**सुधार:** अपनी सबसे बार-बार दोहराई procedure (deploy, release, migration)
को skill के रूप में package करें — [अध्याय 3](./guides-feedforward#skills-the-procedural-layer)।

#### SKL-02 · Skills declare name and description — 3 pts {#skl-02}
हर skill पर frontmatter में `name:` और `description:`।
**सुधार:** एजेंट केवल इन दो fields से decide करता है कि skill load करनी है या नहीं;
इनके बिना skill invisible है।

#### SKL-03 · Explicit workflows/commands defined — 3 pts {#skl-03}
Command या workflow फ़ाइलें (`.cursor/commands/`, `.windsurf/workflows/`,
`.claude/commands/`, `.commandcode/commands/**/*.md`, `.continue/prompts/`, `.zed/commands/`, `.agents/workflows/`, `.github/prompts/`, `.opencode/commands/`, `.devin/workflows/`, `.cline/workflows/`, `.clinerules/workflows/`, `.gemini/commands/`, `.junie/commands/`, `.kilo/commands/`, `.kiro/workflows/`, या scan root पर plugin `commands/`)।
**सुधार:** workflows जिन्हें आप जानबूझकर trigger करते हैं (`/review`, `/release`)
को command/workflow फ़ाइलों के रूप में encode करें।

#### SKL-04 · Skill descriptions are trigger-worthy — 2 pts {#skl-04}
Descriptions ≥40 characters।
**सुधार:** descriptions को trigger conditions के रूप में लिखें — «Use when the user asks
to deploy or release; covers tagging, pipeline, rollback, smoke tests.»

#### AGT-01 · Custom subagent defined — 3 pts {#agt-01}
`.cursor/agents/`, `.claude/agents/`, `.opencode/agents/`, `.devin/agents/`, `.codex/agents/*.toml`, `.gemini/agents/`, `.junie/agents/`, `.kilo/agents/`, `.kiro/agents/`, या scan root पर plugin `agents/` के अंतर्गत delegable subagent फ़ाइल। Copilot custom agents tool पहचानते हैं, लेकिन subagents नहीं गिने जाते।
**सुधार:** primary agent को delegate करने वाले काम (planning, review, release) के लिए purpose-built subagent package करें — देखें
[Subagents](./cursor-harness-surface#subagents-purpose-built-delegates)
अध्याय 2 में।

#### AGT-02 · Subagents declare name and description — 2 pts {#agt-02}
हर subagent definition में `name` और `description`: Markdown agents में frontmatter, Codex `.codex/agents/*.toml` agents में top-level keys।
**सुधार:** parent agent केवल इन दो fields से decide करता है कि delegate करना है या नहीं;
इनके बिना subagent कभी invoke नहीं होता।

### Hooks & Guardrails (14 pts)

Harness artifacts repository root से canonical path द्वारा और tool directory के स्वयं scan root
होने पर भी पहचाने जाते हैं। उदाहरण के लिए, `.claude` को scan करने पर physical paths
`settings.json`, `hooks/`, `skills/`, और `agents/` को उनके `.claude/...` equivalents के रूप में
पहचाना जाता है; `.devin` scan करने पर `hooks.v1.json`, `config.json` (`hooks` key), `hooks/`, और
`skills/` भी पहचाने जाते हैं। Plugin repository root scan करने पर (scan root पर `.claude-plugin/plugin.json`
या `.cursor-plugin/plugin.json`) default `skills/`, `commands/`, `agents/`, और `hooks/hooks.json` को tool-canonical
equivalents के रूप में पहचाना जाता है; tree में कहीं और nested plugin manifest इस aliasing को enable नहीं करते। किसी अन्य नाम वाली generic root पर यह नियम लागू नहीं होता। Evidence हमेशा पढ़े गए
physical path का उपयोग करता है।

**Antigravity, Cline और OpenCode.** Antigravity का `.agents/hooks.json` named hooks का map है;
हर enabled hook के events जोड़े जाते हैं, `PreToolUse` gate (HKS-03) और `PostToolUse` या `Stop`
feedback (HKS-04) गिना जाता है। `"enabled": false` वाले hooks कुछ register नहीं करते। Cline hooks
`.cline/hooks/` या `.clinerules/hooks/` में हर event के लिए एक script हैं, जिनका नाम event पर होता है
(`PreToolUse`, या Windows पर `PreToolUse.ps1`); `PreToolUse` gate है, `PostToolUse` या `TaskComplete`
feedback, और folder की बाकी files ignore होती हैं। Executable bit check नहीं होता। `.opencode/plugins/*.{ts,js}`
में OpenCode plugins code हैं: वे OpenCode को पहचानते हैं, पर इस dimension में नहीं गिने जाते।

#### HKS-01 · Hooks configuration present and valid JSON — 4 pts {#hks-01}
`.cursor/hooks.json`, `.claude/settings.json` (`hooks` key), `.commandcode/settings.json` (`hooks` key), `.github/hooks/*.json`, `.gemini/settings.json` (`hooks` key), `.agents/hooks.json` (Antigravity), `.kiro/hooks/*.json`, `.cline/hooks/<Event>` / `.clinerules/hooks/<Event>`, `.codex/hooks.json` या `.codex/config.toml` में inline `[[hooks.*]]`, scan root पर plugin `hooks/hooks.json`, `.devin/hooks.v1.json` (standalone
event map), या `.devin/config.json` (`hooks` key) मौजूद है और JSON के रूप में parse होता है। कई configs होने पर valid non-empty config जीतता है; native-root depth,
gate और feedback coverage (gate का वज़न feedback से ज़्यादा), मौजूद hook scripts, event count, और lexical path deterministic tie-breakers हैं। Gitignored `.devin/config.local.json` scan नहीं होता।
**सुधार:** hooks config बनाएँ और
[अध्याय 5](./guardrails-and-safety#gate-hooks) की recipes से बढ़ाएँ।

#### HKS-02 · Hook events and handlers are structurally valid — 2 pts {#hks-02}
Event map non-empty है, हर event में valid handlers हैं, और Cursor के `version` जैसे required vendor
metadata मौजूद हैं। Claude Code handlers `command`, `http`, `mcp_tool`, `prompt`, या `agent` हो
सकते हैं; हर type में उसके required fields होने चाहिए। Catalog में सभी 31 documented Claude Code
events शामिल हैं: `SessionStart`, `Setup`, `InstructionsLoaded`, `UserPromptSubmit`,
`UserPromptExpansion`, `MessageDisplay`, `PreToolUse`, `PermissionRequest`, `PostToolUse`,
`PostToolUseFailure`, `PostToolBatch`, `PermissionDenied`, `Notification`, `SubagentStart`,
`SubagentStop`, `TaskCreated`, `TaskCompleted`, `Stop`, `StopFailure`, `TeammateIdle`,
`ConfigChange`, `CwdChanged`, `DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`,
`PreCompact`, `PostCompact`, `SessionEnd`, `Elicitation`, और `ElicitationResult`। Devin का
standalone map `PreToolUse`, `PostToolUse`, `PermissionRequest`, `UserPromptSubmit`, `Stop`,
`PostCompaction`, `SessionStart`, और `SessionEnd` दस्तावेज़ करता है (`version` field आवश्यक नहीं)।
**Forward compatibility:** कोई unknown लेकिन structurally valid event points बनाए रखता है और
`unknown-hook-event` warning देता है। Empty या malformed events अभी भी fail होते हैं।

#### HKS-03 · Risky operations are gated — 4 pts {#hks-03}
gate hook registered (Cursor: `beforeShellExecution`, `beforeMCPExecution`,
`preToolUse`, या `beforeReadFile`; Claude Code, Codex या Devin: `PreToolUse` या `PermissionRequest`; Copilot: `preToolUse` या `permissionRequest`; Antigravity, Cline: `PreToolUse`; Gemini CLI: `BeforeTool`; Kiro: `PreToolUse` या `PermissionRequest`)।
या एक committed declarative guardrail, जिसे tool repository code चलाए बिना लागू करता है: `.claude/settings.json` (`permissions.deny`, `permissions.ask` or `sandbox.enabled: true`), `.codex/rules/*.rules` (`prefix_rule` with `decision = "forbidden"` or `"prompt"`), `opencode.json(c)` (`ask`/`deny` permission rules, global or per agent), `.kiro/settings/sandbox.json` (`"enabled": true`)। Repository के बाहर रखे rules (Kiro `permissions.yaml`, user-level Grok Build rules) नहीं पढ़े जाते।
**सुधार:** अध्याय 5 का destructive-command deny gate जोड़ें — prose rules
अनुरोध हैं; gates तथ्य हैं।

#### HKS-04 · Feedback hook observes output — 2 pts {#hks-04}
feedback hook registered (Cursor: `afterFileEdit`, `postToolUse`, …;
Claude Code/Codex: `PostToolUse`; Devin: `PostToolUse` या `Stop`; Copilot: `postToolUse`, `postToolUseFailure`, या `agentStop`; Antigravity: `PostToolUse` या `Stop`; Cline: `PostToolUse` या `TaskComplete`; Gemini CLI: `AfterTool` या `AfterAgent`; Kiro: `PostToolUse`, `PostFileSave`, `Stop` या `SubagentStop`)।
**सुधार:** edit पर format-and-lint एजेंट को session के अंदर instant feedback देता है।

#### HKS-05 · Hook scripts present — 2 pts {#hks-05}
Scanner command executable, shell command और `args` entries में मिले repository-local paths जाँचता है।
यह Git tracking नहीं जाँचता; untracked files भी pass हो सकती हैं। `node_modules/.bin` के paths पर existence check लागू नहीं होता।
`${CLAUDE_PROJECT_DIR}/.claude/hooks/check.js` और
`${DEVIN_PROJECT_DIR}/.devin/hooks/check.py` जैसे project-prefixed canonical paths native scan roots
के तहत physical hook paths पर भी resolve होते हैं। Devin commands जो
`os.path.join(os.environ['DEVIN_PROJECT_DIR'], …)` form उपयोग करते हैं, Python execute किए बिना resolve होते हैं। Valid non-command handlers के लिए कोई applicable local
script नहीं होता, इसलिए वे pass होते हैं।
Leading shell `NAME=value` assignments और recognized output options जैसे `--output`
को input scripts नहीं माना जाता।
**सुधार:** हर referenced local script commit करें; एक missing path भी HKS-05 को fail करता है।

### Sensors & Feedback (20 pts)

#### SNS-01 · Test runner configured — 6 pts {#sns-01}
वास्तविक test script/config (vitest, jest, pytest, go test, cargo test, rspec/minitest, dotnet test,
`node:test` load होने पर `node --test`, phpunit.xml, pest.php, …) या Composer में declared test package
(`phpunit/phpunit`, `pestphp/pest`, …)।
Root `Cargo.toml` वाले Cargo projects में `src/**/*.rs` के Rust `#[test]` से चिह्नित
functions को tests का static evidence माना जाता है। वे `#[cfg(test)]` module के
अंदर हो सकते हैं, लेकिन अकेला `#[cfg(test)]` पर्याप्त नहीं है; comments या string
literals में मौजूद attributes नहीं गिने जाते। इससे यह साबित नहीं होता कि Cargo test
को खोजेगा या चलाएगा।
Gradle Kotlin DSL में स्कैनर `build.gradle.kts` में स्पष्ट रूप से घोषित JUnit या Kotlin Test कॉन्फ़िगरेशन पहचानता है।
**सुधार:** runner wire करें एक obvious entry point के साथ और AGENTS.md में document करें —
tests वह तरीका हैं जिससे एजेंट अपना काम verify करता है।

#### SNS-02 · Linter configured — 5 pts {#sns-02}
eslint/biome, ruff, golangci-lint, rubocop, phpcs/rector, या equivalent।
`build.gradle.kts` में लागू Checkstyle, ktlint या detekt प्लगइन भी इस चेक में गिना जाता है।
**सुधार:** हर convention जो lint rule के रूप में express हो सकती है, prose की ज़रूरत नहीं रहती।

#### SNS-03 · Type checking in place — 4 pts {#sns-03}
tsconfig (आदर्श रूप से `strict: true`), mypy/pyright/ty, phpstan/psalm, या statically typed
language।
अगर रूट `settings.gradle.kts` किसी Gradle Kotlin सबप्रोजेक्ट को लिटरल `include(...)` में दर्ज करता है, तो उस सबप्रोजेक्ट में स्पष्ट रूप से लागू JVM या Android प्लगइन भी गिना जाता है।
**सुधार:** type checker वह एकमात्र sensor है जो हर agent edit की
मुफ़्त review करता है — [अध्याय 4](./sensors-feedback#type-checking-the-free-sensor)।

#### SNS-04 · Formatter configured — 3 pts {#sns-04}
prettier/biome/oxfmt, black/ruff-format, gofmt/rustfmt/dotnet format, rubocop, pint, या php-cs-fixer
(जब config file न हो तो `composer.json` में `laravel/pint` भी गिनता है)।
`build.gradle.kts` में लागू Spotless प्लगइन भी गिना जाता है। Gradle के सेंसर चेक रूट बिल्ड और लिटरल `include(...)` में दर्ज सबप्रोजेक्ट की फ़ाइलें पढ़ते हैं। इसमें `projectDir = file("...")` से मैप की गई डायरेक्टरी भी शामिल हैं। चेक `gradle/libs.versions.toml` से `libs.plugins` एलियस और `testImplementation(...)` में इस्तेमाल किए गए JUnit या Kotlin Test एलियस पहचानते हैं।
**सुधार:** diffs में formatting noise review में real mistakes छिपा देता है।

#### SNS-05 · Test files exist — 2 pts {#sns-05}
tree में कम से कम एक वास्तविक test फ़ाइल।
**सुधार:** configured runner के साथ zero tests वह green light है जिसे किसी ने earn नहीं किया।

### CI Feedback (14 pts)

#### CI-01 · CI pipeline configured — 4 pts {#ci-01}
Buildkite YAML pipelines को किसी भी गहराई पर पहचाना जाता है: `buildkite.yml`, `.buildkite/pipeline.yml`, या `buildkite/pipeline.yml` (`.yaml` रूपों सहित)।

इन्हें भी किसी भी गहराई पर पहचाना जाता है: GitLab CI (`.gitlab-ci.yml` और `.gitlab-ci/` के `include:` फ़ाइलें), Azure Pipelines (`azure-pipelines.yml`), CircleCI (`.circleci/config.yml`), Jenkins (`Jenkinsfile`), Bitbucket Pipelines, Semaphore (`.semaphore/*.yml`), AppVeyor, Cirrus CI (`.cirrus.yml`), Codefresh, Travis, Woodpecker/Drone और Cloud Build। CI-02 और CI-03 हर प्रदाता की केवल command कुंजियाँ पढ़ते हैं, इसलिए इनमें से किसी पर चलने वाले repo को GitHub Actions जितने ही CI अंक मिलते हैं।
GitHub Actions workflow (या GitLab/CircleCI/Jenkins equivalent), जिसमें
`cloudbuild/` के अंतर्गत Google Cloud Build configuration या root का `cloudbuild.yaml` भी शामिल है।
Gitea Actions (`.gitea/workflows/`), Travis CI, Woodpecker और Drone की files (`.travis.yml`, `.woodpecker/*.yaml`, `.woodpecker.yaml`, `.drone.yml`) भी count होती हैं।
Detection filesystem पर आधारित है और scan root के नीचे किसी भी depth पर लागू
होती है; इसलिए nested workspace projects की CI files भी count होती हैं। यह
verify नहीं करती कि provider वास्तव में उस file को execute करता है।
**सुधार:** `.github/workflows/ci.yml` जोड़ें जो हर push पर sensors चलाए।

#### CI-02 · CI runs the tests — 4 pts {#ci-02}
CI फ़ाइल में लिखा टेस्ट कमांड, या वहाँ से पहुँचा गया कमांड: package स्क्रिप्ट, make टारगेट या shell स्क्रिप्ट (दो स्तर),
ऐसा Maven या Gradle बिल्ड जो टेस्ट नहीं छोड़ता, या Julia और R के टेस्ट action।
**सुधार:** कोई agent-authored change merge योग्य नहीं होना चाहिए बिना suite
fire किए।

#### CI-03 · CI runs lint/typecheck — 3 pts {#ci-03}
**सुधार:** सस्ते computational sensors हर push पर belong — **गुणवत्ता को बाएँ रखें**।

#### CI-04 · Pre-commit checks installed — 3 pts {#ci-04}
husky/lint-staged, `pre-commit`, `.githooks/pre-commit`, या lefthook। खोजे गए paths में pre-commit configuration files भी पहचानी जाती हैं।
**सुधार:** commit को मिलने वाला earliest feedback; on-edit hooks
द्वारा miss हुआ कुछ history में जाने से पहले पकड़ता है।
अगर root Node.js package में `test` script है, तो report उसे पर्याप्त तेज़ होने पर
hook से जोड़ने की सिफ़ारिश करता है और package manager पहचानने पर उसका नाम बताता है। दूसरी stacks
के लिए सामान्य सिफ़ारिश बनी रहती है।

### Hygiene & Safety (23 pts)

#### HYG-01 · .gitignore present — 2 pts {#hyg-01}
**सुधार:** agents जो देखते हैं वह commit करते हैं; build output और local state
invisible बनाएँ।

#### HYG-02 · .gitignore covers env files — 3 pts {#hyg-02}
.gitignore में `.env` pattern।
**सुधार:** `.env` और `.env.*` जोड़ें (`!.env.example` allow करें) — सबसे सस्ता
guardrail।

#### HYG-03 · No unprotected .env files — 4 pts {#hyg-03}
tree में real env फ़ाइलें नहीं जब तक वे gitignored न हों और git में tracked न हों (templates ठीक हैं)।
committed env फ़ाइल fail होती है, भले ही `.gitignore` उसे match करे, क्योंकि ignore rules फ़ाइलों को untrack नहीं करते; git index पढ़ा न जा सके तो भी कोई भी env फ़ाइल fail होती है।
**सुधार:** secrets बाहर ले जाएँ (committed env फ़ाइलों पर `git rm --cached` चलाएँ); `.env.example` रखें required
variables document करने के लिए।

#### HYG-04 · MCP config free of credentials — 4 pts {#hyg-04}
MCP config (`.cursor/mcp.json`, `.mcp.json`, `.agents/mcp_config.json`, `.continue/mcpServers/`, `.vscode/mcp.json`, `opencode.json[c]`, `.codex/config.toml`, `.gemini/settings.json`, `.junie/mcp/mcp.json`, `kilo.jsonc`, `.kiro/settings/mcp.json`, `.grok/config.toml`, या Devin MCP config) में credential signatures नहीं।
**सुधार:** `${ENV_VAR}` interpolation उपयोग करें — MCP config में inlined key
हर clone को publish किया secret है।

#### HYG-05 · License present — 2 pts {#hyg-05}
Root पर `LICENSE`, `LICENSE.md`, `LICENSE.txt`, या `COPYING` फ़ाइल।
`LICENSE-MIT`, `LICENCE` और `UNLICENSE` जैसे variants भी count होते हैं।
**लागू नहीं** जब वह फ़ाइल न हो और root `composer.json` या `package.json` का
`license` `proprietary` या `UNLICENSED` हो (closed-source declaration)। Check
score के numerator और denominator दोनों से बाहर हो जाता है। `"private": true`
और Cargo `publish = false` यह नहीं करते। `MIT` जैसे SPDX id के साथ फ़ाइल का
न होना अब भी fail है।
**सुधार:** LICENSE जोड़ें; open-source use और plugin marketplaces के लिए आवश्यक।

#### HYG-06 · No secrets in harness files — 2 pts {#hyg-06}
AGENTS.md, rules, और hooks config token signatures से clean हैं।
**सुधार:** ये फ़ाइलें हर session में model context में load होती हैं — वहाँ key
design से exfiltrate होती है।

#### HYG-07 · Lockfile committed — 3 pts {#hyg-07}
package-lock.json, uv.lock, Cargo.lock, go.sum, pdm.lock, pylock.toml, या equivalent।
npm-shrinkwrap.json भी गिना जाता है, लेकिन npm v12 इसे नहीं पढ़ता, इसलिए यह सिर्फ़
npm 11 या पुराने versions पर installs lock करता है।
**सुधार:** reproducible installs का मतलब sensors हर जगह same dependency
tree test करते हैं।

#### HYG-08 · MCP config uses env interpolation for credentials — 3 pts {#hyg-08}
जब MCP config मौजूद हो (`.cursor/mcp.json`, `.mcp.json`, `.agents/mcp_config.json`, Continue YAML, OpenCode JSONC, या Codex TOML),
वह valid हो, और कोई भी credential-shaped field (token, key, secret, password…)
literal के बजाय environment variable या secret को reference करे। हर client का documented syntax मान्य है: `${VAR}`, `${VAR:-}`, `${env:VAR}`, `${input:id}`, `{env:VAR}`, <code v-pre>${{ secrets.NAME }}</code>, और Codex की `*_env_var` keys तथा `env_http_headers` tables, जो variable का नाम देती हैं। यह HYG-04 का positive complement है।
`${VAR:-value}` जैसा non-empty fallback fail होता है, क्योंकि वह fallback repository में committed literal है।
**लागू नहीं** जब repository में MCP config न हो। MCP न उपयोग करना missing interpolation
नहीं है, इसलिए check numerator और denominator दोनों से बाहर हो जाता है। बाद में config
जोड़ने पर check फिर लागू होता है।
**सुधार:** secrets को `"${VAR_NAME}"` के रूप में reference करें और `.env.example` में required
variables document करें।

## एक worked improvement plan

typical L0 product repo से शुरू, प्रति स्तर एक focused session:

1. **→ L1 (एक दोपहर)।** `AGENTS.md` लिखें (CTX-01/02)। build/test
   commands शामिल करें भले sensors weak हों — एजेंट उन्हें उपयोग करेगा।
2. **→ L2 (एक दिन)।** तीन scoped rules + एक skill आपकी सबसे बार-बार procedure के लिए
   (CTX-03…06, SKL-01/02)। hygiene ठीक करें: gitignore, env files,
   license (HYG-01…05)।
3. **→ L3 (असली काम, यदि sensors missing हैं)।** test runner + linter +
   strict types + तीनों चलाने वाला `ci.yml` (SNS-*, CI-01…03)। यदि पहले से
   हैं, यह स्तर free है।
4. **→ L4 (एक सुबह)।** अध्याय 5 के दो hooks — एक gate, एक
   formatter — scripts के साथ commit (HKS-*), pre-commit (CI-04),
   फिर CI में `--min-level 4` ताकि कभी regress न हो।
