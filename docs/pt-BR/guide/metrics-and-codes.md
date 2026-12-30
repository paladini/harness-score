# Referência de métricas e códigos

Folha de consulta densa para tudo que o `harness-score` reporta: pontuações, escopos,
níveis, dimensões, IDs de check, chaves de configuração, flags da CLI, inputs da Action
e campos JSON. Receitas de remediação estão no
[capítulo 8 — Medir e melhorar](./measure-and-improve#the-check-catalog).

## Pontuações: maturity vs effective {#scores-maturity-vs-effective}

| Código | O que inclui | Usado para |
|---|---|---|
| **maturity** | Somente arquivos do repositório (`scopes: repo`) | Gate padrão de CI, badge, `--min-level`, maturidade oficial do time |
| **effective** | Repo ∪ escopos globais/extras configurados | Localmente: “o que o agente vê nesta máquina” quando harness user/system está habilitado |

Quando nenhum escopo extra está configurado, `effective` iguala `maturity` (mesmo nível,
pontuação e checks). O relatório sempre inclui ambos os blocos para JSON estável.

Defina qual pontuação faz gate no CI com `gate` na config, `--gate` ou o input `gate`
da Action (`maturity` por padrão).

## Escopos {#scopes}

| Escopo | Significado | O que é escaneado |
|---|---|---|
| `repo` | Sempre ativo | O diretório passado ao `harness-score` (padrão `.`). Quando a raiz do scan é um **repositório plugin** Claude Code ou Cursor (`.claude-plugin/plugin.json` ou `.cursor-plugin/plugin.json` na raiz), `skills/`, `commands/`, `agents/` e `hooks/hooks.json` default contam como `.claude/...` / `.cursor/...`. |
| `user` | Opt-in | Caminhos allowlisted mapeados para formas repo-relative: `~/.cursor/*`, `~/.claude/*`, plugins Claude Code user-scoped em `~/.claude/plugins/installed_plugins.json`, `~/.codeium/windsurf/*` (alias Windsurf), `~/Documents/Cline/Rules` → `.clinerules/`, `~/.continue/{rules,prompts}`, `~/.agents/*`, `~/.zed/commands`, `~/.config/opencode/agents`, etc. Ver [multi-harness — user scope por ferramenta](./multi-harness#user-scope-by-tool). **Não inclui:** Copilot global (só repo), regras inline do Continue em `config.yaml`, User Rules do Cursor só na UI, cache de plugins Cursor no usuário (v1). |
| `system` | Opt-in | Reservado para instalações validadas em nível de sistema (mínimo na v1) |
| `extraRoots` | Opt-in | Diretórios adicionais (relativos ou absolutos) cuja árvore espelha o layout do harness — ex.: checkout compartilhado de harness do time |

Arquivos do projeto **vencem** caminhos de overlay em conflito (mesmo caminho relativo).

**Não escaneado:** Cursor User Rules armazenadas só na UI do IDE (não em disco),
varreduras arbitrárias do home directory, ou conteúdo de segredos em strings de evidência.

## Níveis (L0–L4)

Nomes oficiais de nível aplicam-se à **maturity**, salvo se você definir `gate: effective`.

| Nível | Nome | Requisitos (todos os níveis anteriores +) |
|---|---|---|
| L0 | Unharnessed | — |
| L1 | Documented | context ≥ 40% |
| L2 | Guided | context ≥ 60%; skills ≥ 30% **ou** hooks ≥ 30%; hygiene ≥ 50% |
| L3 | Sensing | sensors ≥ 60%; ci ≥ 50% |
| L4 | Self-correcting | hooks ≥ 70%; total ≥ 80% |

Narrativa completa: [O modelo de maturidade](./maturity-model).

## Dimensões

| ID | Título | Pts máx | Mede |
|---|---|---|---|
| `context` | Context & Guides | 20 | AGENTS.md, rules com escopo, README |
| `skills` | Skills & Commands | 17 | Skills, commands/workflows, subagents |
| `hooks` | Hooks & Guardrails | 14 | Configurações de hooks de Cursor, Claude Code, Copilot, Codex, Devin, Antigravity, Cline, Gemini CLI e Kiro |
| `sensors` | Sensors & Feedback | 20 | Testes, linter, tipos, formatter |
| `ci` | CI Feedback | 14 | Pipeline, pre-commit |
| `hygiene` | Hygiene & Safety | 23 | .gitignore, segredos, lockfile, licença, higiene MCP |

**Total:** 108 pontos quando todo check se aplica. O `score.max` de um scan fica menor quando um check não se aplica (`checks[].applicable` é `false`) ou está em `"off"`.

## Catálogo de checks

IDs estáveis — vinculados à remediação em [Medir e melhorar](./measure-and-improve#the-check-catalog).

### Context & Guides

| ID | Pts | Analisa exatamente | Remediação |
|---|---|---|---|
| CTX-01 | 4 | Root `AGENTS.md`, `CLAUDE.md`, ou `GEMINI.md`, ou `.claude/CLAUDE.md` / `.claude/AGENTS.md`, ou o `.junie/guidelines.md` legado do Junie | [ctx-01](./measure-and-improve#ctx-01) |
| CTX-02 | 3 | Arquivo de contexto tem ≥20 linhas significativas e ≥2 headings | [ctx-02](./measure-and-improve#ctx-02) |
| CTX-03 | 4 | Pelo menos um arquivo de rule com escopo (qualquer ferramenta), `.claude/rules/**/*.md`, ou contexto aninhado em subdiretório de código | [ctx-03](./measure-and-improve#ctx-03) |
| CTX-04 | 3 | Toda rule declara metadados de ativação no frontmatter | [ctx-04](./measure-and-improve#ctx-04) |
| CTX-05 | 2 | Nem toda rule é always-on genérica | [ctx-05](./measure-and-improve#ctx-05) |
| CTX-06 | 2 | Nenhum arquivo de rule único excede 500 linhas | [ctx-06](./measure-and-improve#ctx-06) |
| CTX-07 | 1 | `README.md` na raiz do repositório | [ctx-07](./measure-and-improve#ctx-07) |
| CTX-08 | 1 | Sem `.cursorrules` legado sem rules modernas com escopo | [ctx-08](./measure-and-improve#ctx-08) |

### Skills & Commands

| ID | Pts | Analisa exatamente | Remediação |
|---|---|---|---|
| SKL-01 | 4 | Pelo menos um `SKILL.md` em diretório de skills reconhecido | [skl-01](./measure-and-improve#skl-01) |
| SKL-02 | 3 | Toda skill tem `name:` e `description:` no frontmatter | [skl-02](./measure-and-improve#skl-02) |
| SKL-03 | 3 | Arquivos command/workflow existem para qualquer ferramenta suportada | [skl-03](./measure-and-improve#skl-03) |
| SKL-04 | 2 | Descrições de skill têm ≥40 caracteres | [skl-04](./measure-and-improve#skl-04) |
| AGT-01 | 3 | Pelo menos um arquivo markdown de subagent | [agt-01](./measure-and-improve#agt-01) |
| AGT-02 | 2 | Todo subagent tem frontmatter `name:` e `description:` | [agt-02](./measure-and-improve#agt-02) |

### Hooks & Guardrails

| ID | Pts | Analisa exatamente | Remediação |
|---|---|---|---|
| HKS-01 | 4 | Config de hooks de qualquer ferramenta suportada (ex.: Cursor, Claude Code, Copilot, Codex, Gemini CLI, Kiro) existe e parseia | [hks-01](./measure-and-improve#hks-01) |
| HKS-02 | 2 | Eventos e handlers tipados são estruturalmente válidos; evento válido desconhecido gera warning | [hks-02](./measure-and-improve#hks-02) |
| HKS-03 | 4 | Hook classe gate ou regra declarativa deny/ask/sandbox | [hks-03](./measure-and-improve#hks-03) |
| HKS-04 | 2 | Hook classe feedback registrado (post-edit/tool) | [hks-04](./measure-and-improve#hks-04) |
| HKS-05 | 2 | Scripts e caminhos de entrada em executáveis e args existem; prefixos de ambiente e opções de saída reconhecidas são excluídos | [hks-05](./measure-and-improve#hks-05) |

### Sensors & Feedback

| ID | Pts | Analisa exatamente | Remediação |
|---|---|---|---|
| SNS-01 | 6 | Test runner configurado (script em `package.json`, pytest, phpunit.xml, pest, go test, funções Rust com `#[test]`, node --test, …) | [sns-01](./measure-and-improve#sns-01) |
| SNS-02 | 5 | Linter configurado (eslint, biome, ruff, phpcs, rector, golangci-lint, …) | [sns-02](./measure-and-improve#sns-02) |
| SNS-03 | 4 | Type checking configurado (tsconfig, mypy, pyright, ty, phpstan, psalm, …) | [sns-03](./measure-and-improve#sns-03) |
| SNS-04 | 3 | Formatter configurado (prettier, oxfmt, black, pint, php-cs-fixer, gofmt, …) | [sns-04](./measure-and-improve#sns-04) |
| SNS-05 | 2 | Pelo menos um arquivo de teste existe na árvore | [sns-05](./measure-and-improve#sns-05) |

### CI Feedback

| ID | Pts | Analisa exatamente | Remediação |
|---|---|---|---|
| CI-01 | 4 | Arquivo de pipeline CI presente (GitHub Actions, GitLab CI, …) | [ci-01](./measure-and-improve#ci-01) |
| CI-02 | 4 | CI executa comandos de teste (phpunit, pest, …; resolve scripts Composer referenciados; ignora rótulos de etapas) | [ci-02](./measure-and-improve#ci-02) |
| CI-03 | 3 | CI executa comandos de lint ou typecheck (phpstan, pint, phpcs, …; resolve scripts Composer referenciados; ignora rótulos de etapas) | [ci-03](./measure-and-improve#ci-03) |
| CI-04 | 3 | Ferramenta pre-commit ou git hook instalada | [ci-04](./measure-and-improve#ci-04) |

### Hygiene & Safety

| ID | Pts | Analisa exatamente | Remediação |
|---|---|---|---|
| HYG-01 | 2 | `.gitignore` presente | [hyg-01](./measure-and-improve#hyg-01) |
| HYG-02 | 3 | `.gitignore` cobre arquivos de ambiente | [hyg-02](./measure-and-improve#hyg-02) |
| HYG-03 | 4 | Sem arquivos `.env` desprotegidos (sem padrão `.env.example`) | [hyg-03](./measure-and-improve#hyg-03) |
| HYG-04 | 4 | Configs JSON de MCP sem padrões inline de credencial | [hyg-04](./measure-and-improve#hyg-04) |
| HYG-05 | 2 | Arquivo `LICENSE` presente | [hyg-05](./measure-and-improve#hyg-05) |
| HYG-06 | 2 | Sem assinaturas tipo credencial em markdown/JSON de harness | [hyg-06](./measure-and-improve#hyg-06) |
| HYG-07 | 3 | Lockfile de dependências commitado | [hyg-07](./measure-and-improve#hyg-07) |
| HYG-08 | 3 | Configs MCP usam interpolação de env para segredos | [hyg-08](./measure-and-improve#hyg-08) |

## Arquivo de configuração (`.harness-score.json`) {#configuration-file-harness-scorejson}

JSON opcional na raiz do scan (schema estrito — chaves desconhecidas geram erro):

```json
{
  "scan": {
    "includePaths": ["build/ci"],
    "exclude": ["test/fixtures"]
  },
  "scopes": {
    "user": false,
    "system": false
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

| Chave | Tipo | Padrão | Significado |
|---|---|---|---|
| `scopes.user` | boolean | `false` | Incluir overlay de harness em nível de usuário |
| `scopes.system` | boolean | `false` | Incluir overlay em nível de sistema |
| `extraRoots` | `{ id, path }[]` | `[]` | Árvores extras de harness mescladas no effective |
| `scan.includePaths` | `string[]` | `[]` | Arquivos/diretórios exatos, relativos à raiz, a incluir em pastas normalmente ignoradas; sem curingas |
| `scan.exclude` | `string[]` | `[]` | Arquivos/diretórios exatos, relativos à raiz, ocultos de todos os checks (por exemplo fixtures de teste); sem globs. Disponível a partir da 1.21.0 |
| `gate` | `"maturity"` \| `"effective"` | `"maturity"` | Qual pontuação o `--min-level` usa |
| `extends` | `string[]` | `[]` | Presets nomeados a aplicar (veja abaixo) |
| `rules` | `Record<checkId, severity>` | `{}` | Override de severidade por check, aplicado depois de cada preset em `extends` |
| `reportOnly` | boolean | `false` | Quando `true`, um nível abaixo de `--min-level` é relatado, mas não reprova a execução. Veja [repositórios somente em relatório](./measure-and-improve#report-only) |

Precedência: **flags da CLI → inputs da Action → arquivo de config → padrões**. `scan.includePaths`, `extends` e `rules` são configurados no arquivo; use `--config <path>` para apontar para um `.harness-score.json` que os defina. A GitHub Action lê o mesmo arquivo.

`scan.includePaths` aceita caminhos exatos relativos à raiz do repositório, com separadores `/`. Um caminho pode indicar um arquivo ou diretório; diretórios selecionados incluem os descendentes recursivamente. Caminhos absolutos, `..` e curingas não são aceitos. Caminhos inexistentes são ignorados. As exclusões padrão continuam valendo fora dos caminhos selecionados, e a lista efetiva aparece nos relatórios e é comparada com baselines.

`scan.exclude` oculta caminhos exatos (um arquivo ou um diretório inteiro) de todos os checks, com as mesmas regras de caminho de `scan.includePaths`; um caminho não pode estar nas duas listas. Use para fixtures e amostras vendorizadas que contêm arquivos de harness que não são seus. _Disponível a partir da 1.21.0._ Excluir é visível, nunca silencioso: quando definido, todo relatório lista os caminhos excluídos e os checks cujo resultado eles mudaram (`scan.exclude.changedChecks` no JSON, por exemplo `CTX-07 (pass → fail)`), ou diz que nenhum resultado mudou. Caminhos excluídos também contam como uma configuração de scan diferente de um baseline. Os checks de credenciais (`HYG-03`, `HYG-04`, `HYG-06`, `HYG-08`) sempre olham todos os caminhos, então uma exclusão nunca esconde um segredo vazado.

### Personalização por equipe: `extends` e `rules` {#team-customization}

O vocabulário é emprestado diretamente do ESLint, porque é um vocabulário que a maioria das equipes já conhece:

- **`rules`** sobrescreve a severidade de um check específico por ID: `"HYG-05": "off"`. A severidade é `"off"`, `"warn"` ou `"error"`. `"error"` é o padrão implícito de todo check. `"off"` remove o check **do numerador e do denominador** da pontuação da sua dimensão (é excluído estruturalmente, nunca contado como falha). `"warn"` pontua o check exatamente como `"error"`, então pontuações e níveis continuam comparáveis entre repositórios, e apenas o marca como consultivo: relatórios, SARIF e Code Quality o rotulam como aviso. Um check exigido pela política em `warn` continua valendo. _`"warn"` está disponível a partir da 1.21.0; versões anteriores o rejeitam._
- **`extends`** aplica um preset nomeado e curado pelos mantenedores — um pacote versionado e revisado via PR de overrides de `rules`, não uma isenção livre por repositório. Isso preserva a mesma governança que já protege o catálogo de checks: propor um preset novo passa por revisão (veja [CONTRIBUTING.md](https://github.com/paladini/harness-score/blob/main/CONTRIBUTING.md#proposing-a-preset)), não é um opt-out local silencioso. Presets em `extends` são aplicados na ordem do array, e qualquer entrada explícita em `rules` sempre prevalece sobre um preset.

Todo check excluído por `extends`/`rules` é sempre divulgado — na saída do terminal (linha `Preset: ...`), no relatório Markdown (linha `**Preset:**` e status `➖` na tabela de checks) e no campo `preset` do `--json` — nunca escondido silenciosamente atrás de uma flag.

Uma exceção, proposital: `HYG-03`, `HYG-04` e `HYG-06` — os checks que detectam credenciais efetivamente vazadas ou expostas — nunca podem ser definidos como `"off"`, nem via `rules` nem via preset. Todo o resto nesse formato de config se apoia em divulgação e revisão de PR pra manter a integridade; esses três são o único ponto que não é negociável.

#### Presets nativos

| Preset | Efeito | Por quê |
|---|---|---|
| `no-hooks` {#preset-no-hooks} | Define `HKS-01`–`HKS-05` (toda a dimensão Hooks & Guardrails, 14 dos 108 pontos) como `"off"` | Para ambientes onde a execução de scripts de hook local é vedada por política — dev containers travados, orgs reguladas, runners compartilhados sem permissão de instalar hooks. O guardrail nesses casos é aplicado só via CI. |

Excluir uma dimensão inteira tem uma consequência honesta que vale saber de antemão: como **L4 · Self-correcting** é *definido* por hooks de guardrail em runtime (veja o [Modelo de Maturidade](./maturity-model)), um repositório sob `no-hooks` nunca alcança L4 — o nível fica **capped** (limitado), não "reprovado". `report.level.capped` é `true` e `report.level.capReason` explica o motivo; toda outra dimensão continua com a pontuação intacta. Isso é o scanner sendo honesto sobre o que "self-correcting" significa, não uma penalidade por excluir hooks.

## Flags da CLI (configuração do scan)

A descoberta de maturity no repositório não possui limite de profundidade em
produção. Ela inclui arquivos rastreados, não rastreados e ignorados depois de
pular diretórios conhecidos de dependências e artefatos gerados.
`file-count-limit` representa um fusível emergencial de 1.000.000 de arquivos
para o repositório; overlays limitados de user e extra roots ainda podem
reportar `depth-limit`. Um caminho descoberto que não possa ser inspecionado
quando solicitado por um check reporta `unreadable-path`; conteúdos acima de
512 KiB, ignorados intencionalmente, não reportam esse motivo. Symlinks internos
são seguidos e deduplicados, enquanto um alvo fora da raiz reporta
`outside-root-symlink` e não é percorrido nem lido.

| Flag | Significado |
|---|---|
| `--config <file>` | Carregar config de caminho específico |
| `--scope user` | Habilitar escopo user (separados por vírgula: `user`, `system`) |
| `--gate maturity\|effective` | Pontuação usada para `--min-level` |
| `--min-level <0-4>` | Exit 1 quando a pontuação gated completa está abaixo do nível; snapshot selecionado pelo gate incompleto retorna exit 2 |
| `--enforce-min-level` | Aplica `--min-level` mesmo quando a configuração define `reportOnly` |
| `--json` | Relatório completo incluindo `scopes`, `gate`, `effective` e `verdicts` |
| `--references` | Também verifica as referências a arquivos, diretórios, globs e âncoras escritas em `AGENTS.md`, regras, skills e specs. Informativo: nunca muda a pontuação, o nível nem o exit code. Regras: [`REFERENCE-CHECK.md`](https://github.com/paladini/harness-score/blob/main/packages/cli/REFERENCE-CHECK.md) |
| `--conflicts` | Também compara `AGENTS.md`, `CLAUDE.md`, instruções do Copilot e regras sempre ativas entre si e com o que o repositório declara (lockfile, `packageManager`, `.nvmrc`, `.tool-versions`, `go.mod`, `engines`, `requires-python`, `.editorconfig`), e aponta contradições: gerenciador de pacotes, indentação, versão de runtime e comandos de teste/lint/build rotulados, cada uma com arquivo e linha. `AGENTS.md`/`CLAUDE.md` de subdiretórios são comparados só quanto ao gerenciador de pacotes. Também lista caminhos e scripts npm citados nesses arquivos que o repositório não tem (os 5 primeiros por arquivo) e cópias quase iguais de arquivos de instrução que diferem no conteúdo. Informativo: nunca muda a pontuação, o nível nem o exit code Um arquivo que diz para nunca usar um gerenciador de pacotes contradiz outro que o usa; afirmações condicionais ou de um só diretório ("no Windows", "no pacote web/") não são comparadas com afirmações incondicionais; imports `@path` do Claude contam como parte do arquivo que importa. Um comando rotulado de uma tarefa (`Test: yarn test`) também é comparado com o gerenciador de pacotes que os workflows de CI do repositório usam para essa tarefa. |
| `--verify` | Opt-in: EXECUTA de verdade os comandos de teste, lint e tipos detectados e envia eventos de exemplo aos hooks do repositório, e informa se funcionam. Roda código do repositório, então use só em repositórios em que você confia. Lista todos os comandos antes e pede confirmação (`--yes` fora de um terminal interativo). Só um repositório; nunca faz parte do modo equipe, do `/try/` nem de uma varredura normal. Informativo: nunca altera a pontuação, o nível nem o código de saída. Disponível a partir da 1.20.0. |
| `--yes` | Confirma o `--verify` sem perguntar. Disponível a partir da 1.20.0. |
| `--verify-timeout <s>` | Segundos que cada processo do `--verify` pode rodar antes de ser interrompido (padrão 120). Disponível a partir da 1.20.0. |
| `--verify-strict` | Com `--verify`: sai com código 1 quando a verificação encontra um comando ou hook que falha ou estoura o tempo, ou um hook de bloqueio que bloqueia tudo ou deixa passar uma chamada de risco (achados com severidade `error`). Ferramentas ausentes só geram aviso. Sem ele, a verificação nunca altera o código de saída. Disponível a partir da 1.21.0. |
| `--packages` | Também pontua cada pacote de workspace declarado pelo repositório (workspaces npm/yarn/pnpm, Lerna, Rush, Nx, Cargo, Go, Gradle, Maven, Bazel, uv, soluções .NET, Dart, umbrellas Elixir). Adicional à pontuação do repositório, que nunca muda. Veja [Pontuação por pacote](#pontuacao-por-pacote) |

### Verificar hooks e testes (`--verify`) {#verify}

Uma varredura normal só confere que comandos de teste e hooks estão *configurados*. `--verify` (disponível a partir da 1.20.0) executa tudo isso e informa se funciona: os comandos de teste, lint e tipos detectados e cada hook de comando em `.claude/settings.json`, `.codex/hooks.json` (`.codex/config.toml` from 2.0.0) e `.cursor/hooks.json` (e `.gemini/settings.json` e `.github/hooks/*.json`, ambos a partir da 1.22.0, e `.kiro/hooks/*.json`, a partir da 2.0.0), com um evento de exemplo inofensivo. Em um hook de bloqueio, ele também envia, como texto no evento, as chamadas arriscadas que o próprio hook menciona (`rm -rf`, `git push --force`, `.env`…) e confere se o hook as bloqueia. O harness-score nunca executa esses comandos.

Ele **executa código do repositório**: use só em repositórios em que você confia. Nunca faz parte de uma varredura normal, do modo equipe nem do `/try/`, lista tudo antes e pede confirmação, e cada processo é interrompido (com seus filhos) após `--verify-timeout` segundos. Variáveis de ambiente com tokens ou credenciais não são repassadas, mas não há sandbox: arquivos do seu diretório pessoal continuam legíveis por esse código.

Os resultados dependem da máquina. Aparecem na seção `verify` como achados com ids estáveis (`verify-command-failed`, `verify-gate-misses-risky-call`…), uma `severity` e um `fix` pronto para colar, e nunca alteram a pontuação, o nível nem o código de saída. Adicione `--verify-strict` para que um erro de verificação faça o comando falhar (código 1), por exemplo na CI. Ferramentas ausentes só geram aviso.

## Inputs da GitHub Action

| Input | Padrão | Significado |
|---|---|---|
| `include-user-harness` | `false` | Passa `--scope user` |
| `include-system-harness` | `false` | Passa `--scope system` |
| `gate` | `maturity` | Passa `--gate` |
| `config` | `''` | Passa `--config` quando definido |
| `min-level` | `0` | Falha quando pontuação gated está abaixo do nível |
| `enforce-min-level` | `false` | Passa `--enforce-min-level` quando `true` |
| `verify` | `false` | Executa `--verify` (roda código do repositório; ignorado em forks e eventos não confiáveis). Disponível a partir da 1.21.0 |
| `verify-strict` | `false` | Com `verify`: falha o passo quando a verificação encontra um erro (`--verify-strict`) |
| `verify-timeout` | `120` | Com `verify`: segundos que cada comando ou hook pode rodar |

Outputs: `level`, `level-name`, `percent` (maturity); `effective-level`, `effective-percent`. `enforced` é `false` quando `reportOnly` está valendo e `true` nos demais casos.
A Action publica outputs, badge e relatório de maturity somente quando maturity está completo, e outputs de effective somente quando effective está completo. Se apenas effective estiver incompleto, `gate: maturity` pode passar com um aviso; `gate: effective` retorna exit 2. Maturity incompleto não publica outputs de maturity, badge, relatório ou comentário na PR.

## Campos JSON do relatório (estáveis)

| Campo | Descrição |
|---|---|
| `root` | Raiz absoluta do scan |
| `scopes.maturity` | Sempre `["repo"]` |
| `scopes.effective` | ex.: `["repo"]`, `["repo","user"]` |
| `gate` | `"maturity"` ou `"effective"` |
| `enforcement` | Opcional; aparece só quando a configuração define `reportOnly: true`. `{ enforced, reason }`, em que `reason` é `"report-only"` ou `"report-only-overridden"`. Ausente significa que o mínimo é exigido. Relatórios de time trazem o campo em cada item de `repos[]` |
| `resolvedRoots` | Lista opcional de `{ scope, absPath }` para overlays |
| `level`, `score`, `dimensions`, `checks` | Snapshot de **maturity** |
| `effective` | Mesma forma: `{ level, score, dimensions, checks, detectedHarnesses }` |
| `detectedHarnesses` | Ferramentas vistas no **repo** (informativo) |
| `verdicts.maturity`, `verdicts.effective` | Status de completude e motivos determinísticos de cada snapshot: `complete` ou `incomplete` |
| `verdicts.*.reasons[]` | `file-count-limit`, `depth-limit`, `unreadable-directory`, `unreadable-path` ou `outside-root-symlink`, com `path` e `limit` opcionais |
| `truncated` | Alias de compatibilidade; `true` quando o snapshot de maturity ou effective está incompleto por qualquer motivo |
| `preset` | `{ extends, rules, resolved }` — personalização de equipe efetivamente aplicada; `resolved` só lista checks cuja severidade difere do padrão |
| `level.capped`, `level.capReason` | `capped` é `true` quando um requisito bloqueante do próximo nível nunca pode ser satisfeito sob a config atual (ex.: dimensão excluída por preset); `capReason` explica o motivo |
| `dimensions[].applicable` | `false` quando nenhum check daquela dimensão entra na pontuação: todo check está `"off"` e/ou `checks[].applicable` é `false` |
| `checks[].applicable` | `false` quando o check não se aplica a este repositório (HYG-05 com `license` de código fechado, HYG-08 sem config MCP). Excluído do numerador e do denominador. O padrão é `true`. Ausente em relatórios antigos, o que significa aplicável |
| `checks[].severity` | `"off"` \| `"warn"` \| `"error"` — a severidade resolvida usada por este scan para aquele check |
| `checks[].warnings` | Diagnósticos opcionais e não fatais `{ code, message, source? }`; terminal e Markdown os exibem sem alterar pontos |
| `references` | Opcional; aparece só com `--references`, como última chave. Cada item de `references.occurrences[]` tem um de cinco estados (`consistent`, `inconsistent`, `not-evaluable`, `not-supported`, `ambiguous`), com a regra e a evidência. Nunca afeta `level`, `score` nem `checks` |
| `conflicts` | Opcional; aparece só com `--conflicts`. `conflicts.findings[]` lista cada contradição com seu `kind` e dois `sides` (`file`, `line`, `column`, `text`, `value`). Nunca afeta `level`, `score` nem `checks` |
| `verify` | Opcional; aparece só com `--verify`. `verify.results[]` tem uma entrada por comando ou hook (`status`: `pass`, `fail`, `unavailable`, `timeout`), `verify.plan` lista o que foi executado e `verify.changedByRun` os caminhos alterados pela execução. Depende da máquina; nunca afeta `level`, `score` nem `checks` |
| `packages` | Opcional; aparece só com `--packages`. `packages.packages[]` tem uma entrada por pacote (`path`, `name`, `source`, `level`, `score`, `dimensions`, `checks[]` com `origin` `package` ou `inherited` nas verificações aprovadas, `failedChecks`). Nunca afeta `level`, `score` ou `checks` do topo |

`references.npmScripts` compara menções literais a `npm run <script>` em código de instruções da raiz com o `package.json` da raiz. Exemplos claramente marcados e comandos em blocos de código sem instrução direta para executá-los não são avaliáveis. Destinos dinâmicos, opções, argumentos e operadores de shell também são informados como não avaliáveis. O relatório não determina se o comando funciona nem qual diretório se aplica. Consulte a especificação de referências para detalhes.

`level`, `score`, dimensões e checks continuam presentes para diagnóstico, mas são provisórios quando o veredito correspondente é `incomplete`. Terminal e Markdown identificam o snapshot indisponível. O badge sempre representa maturity e usa `incomplete`, nunca L0-L4, quando maturity está incompleto. Relatórios antigos sem `verdicts` são completos quando `truncated` é `false` e incompletos quando é `true`.

`--diff` compara campos de **maturity** por padrão (top-level `level` / `score` / `checks`) e rejeita baseline ou resultado atual com maturity incompleto. Effective incompleto não bloqueia um diff de maturity. Um check que passa de aplicável para não aplicável (ou o inverso) é um delta próprio (`became-applicable` / `became-not-applicable`), separado de newly passing ou newly failing.

## Pontuação por pacote

::: warning Disponível a partir da 1.19.0
`--packages` e a seção JSON `packages` chegam na 1.19.0.
:::

Em um monorepo, a pontuação do repositório esconde qual app não tem testes, contexto ou guardrails. `--packages` acrescenta uma pontuação por pacote ao lado dela, no terminal, em `--json`, `--md` e nos relatórios de equipe (`--repos` mostra os pacotes mais fracos de cada repositório).

**Quais pacotes.** Apenas os declarados por uma definição real de workspace na raiz: workspaces do `package.json` (npm, Yarn, Turborepo), `pnpm-workspace.yaml`, `lerna.json`, `rush.json`, arquivos `project.json` do Nx, membros de `[workspace]` no `Cargo.toml`, `go.work`, `settings.gradle(.kts)`, `<modules>` do Maven, arquivos `BUILD` do Bazel nos dois primeiros níveis, `[tool.uv.workspace]`, projetos de `.sln`, workspaces de `melos.yaml` ou `pubspec.yaml` e apps de umbrellas Elixir. Nome de pasta sozinho não basta. Cada arquivo pertence ao pacote mais profundo que o contém.

**O que um pacote herda.** Um pacote é pontuado pelos próprios arquivos mais o que herda da raiz do repositório: arquivos diretamente na raiz (`AGENTS.md`, `CLAUDE.md`, configuração de linter e testes, o manifesto raiz) e tudo dentro de pastas ocultas da raiz (`.github`, `.claude`, `.cursor`, `.husky`, ...). Um arquivo do pacote vence o arquivo da raiz com o mesmo nome. Outros pacotes e pastas de código da raiz não são herdados. Cada verificação aprovada no `--json` diz se a evidência está no `package` ou foi `inherited` da raiz.

**Crédito herdado nunca parece do pacote.** Cada pacote mostra a pontuação só com os próprios arquivos ao lado da combinada (`ownScore`, `ownLevel` e `inheritedPoints` no `--json`). Um pacote sem arquivo de código próprio é marcado `noOwnCode`, exibido como "herda tudo" e fica fora da média e da contagem de níveis (`withoutOwnCode` os conta).

**O que não muda.** A pontuação, o nível, as verificações e o código de saída do repositório são os mesmos com ou sem `--packages`; as pontuações por pacote nunca alimentam `--min-level`.
