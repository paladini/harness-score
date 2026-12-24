# Modelo de pontuação 2 (experimental)

O modelo 2 é um modelo de pontuação opcional. **O modelo 1 continua sendo o padrão** e suas pontuações não mudam. Ative o modelo 2 com `--model 2` ou `"model": 2` em `.harness-score.json`; `--model 1` fixa o padrão.

O modelo 2 só adiciona verificações das quais um agente de código se beneficia diretamente: um ambiente reproduzível, uma varredura de segurança cujos achados ele consegue ler, um template de pull request que ele segue, um piso de cobertura que ele não reduz em silêncio e arquivos de contexto que não apontam para caminhos inexistentes nem se contradizem. Verificações que servem sobretudo para encaminhar pessoas (CODEOWNERS, templates de issue, configuração de bot de dependências) ficam de fora.

## O que ele adiciona

| Check | Pontos | O que lê |
| --- | --- | --- |
| ENV-01 | 4 | `devcontainer.json` (válido, com imagem, build ou arquivo compose), `flake.nix`, `shell.nix` ou `devbox.json`. |
| ENV-02 | 3 | Versão do runtime fixada: `.nvmrc`, `.tool-versions`, `.python-version`, `rust-toolchain`, `engines.node`, `requires-python`, `go.mod`… Não se aplica sem manifesto de linguagem. |
| ENV-03 | 2 | Um `.env.example` (ou `.sample`, `.template`) versionado quando há arquivos `.env`. Não se aplica caso contrário. |
| ENV-04 | 3 | Um comando de instalação ou setup em AGENTS.md, CLAUDE.md, README.md ou CONTRIBUTING.md cujo script npm, alvo make ou arquivo de script existe. |
| GOV-01 | 4 | Um scanner de segurança em CI, pre-commit ou git hooks: CodeQL, gitleaks, trivy, semgrep, osv-scanner, `npm audit`, pip-audit, govulncheck e similares. |
| GOV-02 | 2 | Um template de pull request (`.github/pull_request_template.md` e variantes usuais). |
| SNS-06 | 3 | Uma cobertura mínima configurada (thresholds do jest/vitest, `--cov-fail-under`, nyc/c8, simplecov, coverlet, target do codecov). A cobertura nunca é executada. Não se aplica sem arquivos de teste. |
| CTX-09 | 3 | Pelo menos 90% das referências verificáveis nos arquivos de contexto resolvem (o mesmo detector de `--references`). Não se aplica sem referências. |
| CTX-10 | 2 | Nenhuma contradição entre arquivos de instruções sempre ativos (o mesmo detector de `--conflicts`). Não se aplica com menos de dois arquivos. |

Ambiente (`env`) e Governança (`governance`) aparecem como duas dimensões extras no relatório. Elas contam para a pontuação total. A escada de níveis é a mesma do [modelo de maturidade](/guide/maturity-model).

## Pontuações de modelos diferentes nunca se misturam

Um relatório do modelo 2 se identifica: `"model": 2` no JSON, uma linha na saída de terminal e Markdown, e nos relatórios de equipe. A saída do modelo 1 não tem esse campo e não muda. `--diff` e `--history` recusam comparar com uma linha de base de outro modelo e dizem qual modelo cada lado usou. Badges e cards mostram o nível do modelo que os gerou; não os misture no mesmo README.

> O modelo 2 é experimental. Ele não se tornará o padrão antes de ser medido no corpus e verificado como o modelo 1 foi.
