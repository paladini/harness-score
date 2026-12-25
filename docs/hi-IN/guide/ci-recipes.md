# CI रेसिपी

> **1.18.0 से उपलब्ध।** `--sarif`, `--junit` और `--codequality` फ़्लैग तथा pre-commit hooks पहली बार 1.18.0 में आते हैं। तब तक 1.17.0 का उपयोग केवल gate (`--min-level`) के लिए करें।

harness-score हर जगह एक जैसा चलता है: `npx -y harness-score@1.22.0` को सिर्फ़ Node.js 18+ चाहिए, स्कैन के समय नेटवर्क नहीं, LLM नहीं, अकाउंट नहीं। अपने pipeline की रेसिपी चुनें। हर रेसिपी न्यूनतम स्तर (`--min-level 2`; harness परिपक्व होने पर बढ़ाएँ) से नीचे रोकती है और ऐसी रिपोर्ट देती है जिसे प्लेटफ़ॉर्म समझता है।

| Pipeline | Gate | रिपोर्ट |
|---|---|---|
| [GitHub Actions](#github-actions) | `min-level` input | job summary, PR comment, [Code Scanning (SARIF)](#github-actions) |
| [GitLab CI](#gitlab-ci) | exit code | JUnit tab, Code Quality MR widget |
| [Azure Pipelines](#azure-pipelines) | exit code | Tests tab (JUnit) |
| [Jenkins](#jenkins) | exit code | `junit` step |
| [CircleCI](#circleci) | exit code | Tests tab (JUnit) |
| [Bitbucket Pipelines](#bitbucket-pipelines) | exit code | markdown + JUnit artifacts |
| [pre-commit](#pre-commit) | hook exit code | terminal |

आउटपुट फ़्लैग: `--sarif <फ़ाइल|->`, `--junit <फ़ाइल|->`, `--codequality <फ़ाइल|->`, `--md <फ़ाइल|->`, `--json`। ये स्कोर या exit code कभी नहीं बदलते (`0` पास, `1` `--min-level` से नीचे, `2` गलत उपयोग या अधूरा स्कैन), एक ही रन में साथ चलते हैं, और टीम मोड (`--repos` या कई पथ, 1.19.0 से उपलब्ध) में सभी रिपॉज़िटरी को एक फ़ाइल में कवर करते हैं: पूरी टीम के लिए एक SARIF run (GitHub एक फ़ाइल में अधिकतम 20 run और gzip के बाद 10 MB स्वीकार करता है), हर रिपॉज़िटरी और आयाम के लिए एक JUnit suite, और Code Quality प्रविष्टियों में रिपॉज़िटरी पथ उपसर्ग के रूप में। फ़ेल हुआ check `AGENTS.md` (या, यदि वह न हो, `CLAUDE.md`, `GEMINI.md`, `README.md`, `package.json` में से पहली मौजूद फ़ाइल) की पंक्ति 1 पर टिका finding बनता है, क्योंकि harness findings रिपॉज़िटरी का वर्णन करती हैं, कोड की किसी पंक्ति का नहीं।

आपकी अपनी pipeline फ़ाइल भी अंक दिलाती है: इनमें से किसी भी सिस्टम पर चलने वाली रिपॉज़िटरी को GitHub Actions जितने ही CI अंक मिलते हैं (देखें [मापें और सुधारें](./measure-and-improve#ci-01) में CI-01 से CI-03)।

## GitHub Actions

Gate, badge और PR टिप्पणी के लिए Action का उपयोग करें, और SARIF अपलोड करें ताकि हर फ़ेल check Security टैब में दिखे।

SARIF अपलोड के लिए `security-events: write` चाहिए, जो GitHub forks से आए pull requests को नहीं देता, इसलिए अपलोड चरण केवल वहीं चलता है जहाँ टोकन अनुमति देता है।

```yaml
name: harness
on: [push, pull_request]
permissions:
  contents: read
  security-events: write
jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: paladini/harness-score@v1
        with:
          min-level: '2'
      - name: SARIF report
        if: always()
        run: npx -y harness-score@1.22.0 --sarif harness.sarif --quiet
      - uses: github/codeql-action/upload-sarif@v4
        if: always()
        with:
          sarif_file: harness.sarif
          category: harness-score
```

## GitLab CI

```yaml
harness-score:
  image: node:22
  script:
    - npx -y harness-score@1.22.0 --min-level 2 --junit junit.xml --codequality gl-code-quality-report.json
  artifacts:
    when: always
    reports:
      junit: junit.xml
      codequality: gl-code-quality-report.json
```

## Azure Pipelines

```yaml
steps:
  - script: npx -y harness-score@1.22.0 --min-level 2 --junit harness-junit.xml
    displayName: harness-score
  - task: PublishTestResults@2
    condition: succeededOrFailed()
    inputs:
      testResultsFormat: JUnit
      testResultsFiles: harness-junit.xml
      testRunTitle: harness-score
```

## Jenkins

```groovy
pipeline {
  agent { docker { image 'node:22'; args '-e HOME=/tmp' } }
  stages {
    stage('harness-score') {
      steps { sh 'npx -y harness-score@1.22.0 --min-level 2 --junit junit.xml' }
    }
  }
  post { always { junit 'junit.xml' } }
}
```

## CircleCI

```yaml
version: 2.1
jobs:
  harness-score:
    docker:
      - image: cimg/node:22.12
    steps:
      - checkout
      - run: mkdir -p test-results
      - run: npx -y harness-score@1.22.0 --min-level 2 --junit test-results/harness-junit.xml
      - store_test_results:
          path: test-results
workflows:
  harness:
    jobs: [harness-score]
```

## Bitbucket Pipelines

```yaml
pipelines:
  default:
    - step:
        name: harness-score
        image: node:22
        script:
          - npx -y harness-score@1.22.0 --min-level 2 --md harness.md --junit junit.xml
        artifacts:
          - harness.md
          - junit.xml
```

## pre-commit

रिपॉज़िटरी [pre-commit](https://pre-commit.com) hooks देती है। `harness-score` push पर स्तर दिखाता है; `harness-score-gate` L2 से नीचे push रोकता है (`args` से बदलें)।

```yaml
repos:
  - repo: https://github.com/paladini/harness-score
    rev: v1.22.0
    hooks:
      - id: harness-score
      # - id: harness-score-gate
```

## कोई अन्य सिस्टम

Node.js चला सकने वाला कोई भी सिस्टम यह one-liner चला कर exit code पढ़ सकता है: `npx -y harness-score@1.22.0 --min-level 2`। पढ़ने योग्य लॉग के लिए `--md -`, अपने टूल के लिए `--json`, या सिर्फ़ regression पर फ़ेल करने के लिए `--diff baseline.json` उपयोग करें।
