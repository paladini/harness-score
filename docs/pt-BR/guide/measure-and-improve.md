# Medir e melhorar

Tudo neste guia condensa em um comando:

```bash
npx harness-score
```

O scanner percorre seu repositório (somente filesystem — sem LLM, sem rede, sem
telemetria), roda 36 checks determinísticos em qualquer ferramenta de IA e reporta
um nível de maturidade com os gaps exatos para o próximo:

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

> **Multi-ferramenta:** O scanner reconhece artefatos de harness do Cursor, Claude Code,
> Windsurf, Cline, Continue e outras ferramentas via semântica OR — se você configurar
> qualquer uma, o Harness Score conta. Saiba mais em [Suporte multi-harness](./multi-harness).

## Instalação

```bash
npx harness-score                                       # no install
npm install -g harness-score                            # global binary
npm install --save-dev harness-score                    # pinned devDependency
```

Também espelhado em [GitHub Packages](https://github.com/paladini/harness-score/pkgs/npm/harness-score)
(`@paladini/harness-score`) e [JSR](https://jsr.io/@paladini/harness-score)
para projetos Deno/Bun.

## Usando como biblioteca

A CLI é um wrapper fino sobre API programática totalmente tipada — útil
para dashboard customizado, bot ou ferramenta que quer o `Report` bruto
em vez de parsear saída de terminal:

```ts
import { score } from 'harness-score';

const report = score('/path/to/repo');
console.log(report.level.name, report.score.percent, report.dimensions);
// With global scopes: score(path, { scopeFlags: ['user'] })
console.log(report.effective.level.index);
```

`Report`, `Check`, `CheckResult`, `DimensionScore`, `LevelInfo`, `ScoreSnapshot` e toda
forma shipam como declarações TypeScript — resolvidas via campo `"types"`
explícito, para editores e `tsc` pegarem sem config extra. Blocos de nível
inferior também são exportados, para o que `score()` não cobre diretamente:

```ts
import { score, computeDiff, renderMarkdown } from 'harness-score';

const report = score('/path/to/repo');
const markdown = renderMarkdown(report);          // same renderer the CLI's --md uses
```

## Configuração do scan {#scan-configuration}

Por padrão o scanner mede **somente a maturidade do repositório** — o harness
que viaja com o código e reproduz no CI. Opcionalmente inclua
árvores de harness em nível de usuário ou compartilhadas para uma pontuação **effective**
(o que o agente provavelmente vê no laptop de um desenvolvedor).

```json
{
  "scopes": { "user": false, "system": false },
  "extraRoots": [{ "id": "team-shared", "path": "../shared-harness" }],
  "gate": "maturity"
}
```

Salve como `.harness-score.json` na raiz do scan, ou passe `--config <file>`.
Referência completa de chaves: [Métricas e códigos — configuração](./metrics-and-codes#configuration-file-harness-scorejson).

```bash
harness-score --scope user              # repo + ~/.cursor, ~/.claude, …
harness-score --scope user,system
harness-score --gate effective --min-level 2   # gate on effective score
```

O relatório de terminal mostra **Maturity** (repo) e **Effective** (quando
diferem). O CI deve manter `gate: maturity` a menos que você rode intencionalmente em
runners self-hosted com harness de usuário populado.

## Referência da CLI

```bash
harness-score [path]              # human report (default: current directory)
harness-score --json              # full report as JSON
harness-score --md report.md      # markdown report (use "-" for stdout)
harness-score --sarif harness.sarif   # SARIF 2.1.0 for Code Scanning; findings sit on AGENTS.md (or CLAUDE.md, README.md…) line 1
harness-score --html report.html  # uma página HTML autocontida: abre offline, sem scripts, fácil de compartilhar. Disponível a partir da 1.19.0 para um repositório (modo time: 1.17.0)
harness-score --junit junit.xml       # JUnit XML for the CI test-report tab (available from 1.18.0)
harness-score --codequality gl-code-quality-report.json   # GitLab Code Quality widget (available from 1.18.0)
harness-score --badge badge.svg   # SVG pill: harness + detected level (L0–L4)
harness-score --min-level 3       # exit 1 if below L3 — the CI gate (uses gate mode)
harness-score --diff base.json    # compare maturity against a previous --json report
harness-score --config .harness-score.json
harness-score --scope user        # include user-level harness in effective score
harness-score --gate maturity     # or effective — which score --min-level uses
harness-score --repos ~/work      # modo time: todo repositório Git dentro de ~/work
```

### Escanear vários repositórios {#team-mode}

Passe vários caminhos, ou `--repos <dir>` para escanear cada repositório Git
diretamente dentro de uma pasta. Cada repositório é escaneado exatamente como
numa execução única; a saída adiciona um resumo do time inteiro: a distribuição
de níveis, a pontuação média, quais ferramentas estão configuradas onde e as
verificações que mais falham entre os repositórios (as correções de maior
alcance).

```bash
harness-score --repos ~/work                  # todo repo Git em ~/work
harness-score ./api ./web ./mobile            # lista explícita
harness-score --repos ~/work --md time.md     # relatório do time em markdown
harness-score --repos ~/work --json           # JSON agregado
harness-score --repos ~/work --min-level 2    # sai com 1 se algum repo estiver abaixo de L2
harness-score --repos ~/work --diff mes-passado.json   # o que mudou desde uma execução salva
```

Cada repositório mantém o seu próprio `.harness-score.json`, no qual também pode
se declarar [somente em relatório](#report-only). `--badge` descreve um único
repositório e não está disponível no modo time. Um scan incompleto aparece na
lista, fica fora do resumo e a execução sai com 2.

Para ver como o time evoluiu, salve uma execução com `--json > mes-passado.json`
e depois passe o arquivo para `--diff`. O relatório mostra quais repositórios
melhoraram ou regrediram (com as verificações que passaram a falhar ou foram
corrigidas), como a distribuição de níveis mudou e quais correções agora alcançam
mais ou menos repositórios. Os repositórios são pareados pelo nome da pasta; os
adicionados ou removidos aparecem na lista. Se as duas execuções usaram versões
diferentes do `harness-score`, o relatório avisa que parte da variação pode vir do
modelo de pontuação, e não dos seus repositórios.


**Guarde um histórico.** Com `--history <dir>`, cada execução salva
`<dir>/AAAA-MM-DD.json` (arquivos simples que são seus; uma segunda execução no
mesmo dia substitui o arquivo do dia). A próxima execução se compara com o
snapshot anterior mais recente, então um job semanal no CI mostra "o que mudou
desde a semana passada" sem nenhuma flag extra. Versione a pasta ou guarde-a como
artefato do CI. Os snapshots contêm caminhos de repositórios; pense antes de versioná-los em um repositório público. Um snapshot ilegível ou não comparável (corrompido, de uma versão antiga ou medido com outro gate) é ignorado com um aviso, e a execução ainda salva o snapshot de hoje.

**Agrupe repositórios por time.** `--teams times.json` lê
`{"teams": {"Pagamentos": ["api", "ledger"], "Web": ["site", "app"]}}` (nomes de
pasta) e adiciona média, nível mais baixo e distribuição de níveis por time.
Repositórios que não aparecem em nenhum time ficam em "Unassigned"; um nome que
não foi escaneado é sinalizado. A lista de times também pode ser escrita como `[{"name": "Pagamentos", "repos": ["api"]}]` quando a ordem exata importa (um objeto JSON sempre lista primeiro nomes numéricos como `2024`).

**Uma página para compartilhar.** `--html relatorio.html` gera uma única página
autocontida: distribuição de níveis, times, o que mudou desde a referência, as
correções que ajudam mais repositórios e, com `--history`, a pontuação média ao
longo do tempo. Não tem scripts e não carrega nada da internet, então dá para
enviar por e-mail, anexar a um ticket ou abrir offline.

```bash
harness-score --repos ~/work --teams times.json --history ./harness-history --html relatorio.html
```

### Escanear uma organização inteira do GitHub {#org-mode}

::: warning Disponível a partir da 2.0.0
`--org`, `--include-archived`, `--include-forks`, `--org-cache` e `--org-concurrency` chegam na 2.0.0.
:::

`harness-score --org acme` pontua todos os repositórios de uma organização (ou
usuário) do GitHub sem clonar nada e imprime o mesmo relatório de equipe do
`--repos`: distribuição de níveis, pontuação média e as correções de maior
alcance. `--json`, `--md`, `--html`, `--teams`, `--history`, `--diff` e
`--min-level` funcionam, e as pontuações coincidem com um scan local do mesmo commit.

```bash
export GITHUB_TOKEN=...                       # ou: gh auth login
harness-score --org acme                      # repositórios públicos e privados que o token enxerga
harness-score --org acme --html relatorio.html --history ./harness-history
harness-score --org acme --org-cache ./.org-cache   # retomável: uma execução interrompida continua de onde parou
```

**Este é o único lugar em que o scanner usa a rede**, e só quando você passa
`--org`; toda outra execução continua offline e o código de rede nem é carregado.
O token é enviado apenas a `api.github.com` e `raw.githubusercontent.com`, e o
scanner lê a lista de repositórios, cada árvore de arquivos e só os arquivos de
que as verificações precisam. O token vem de `GITHUB_TOKEN`, `GH_TOKEN` ou de um
`gh auth login` existente; nunca é aceito como argumento, impresso ou salvo. Sem
token só há acesso a repositórios públicos, com o limite de 60 requisições por hora do GitHub.

- **Quais repositórios.** Arquivados e forks são ignorados; use
  `--include-archived` ou `--include-forks` para pontuá-los. Repositórios vazios também são ignorados.
- **Limites de taxa.** Esperas curtas são feitas automaticamente. Quando o GitHub
  pede uma espera longa, a execução para, lista o que não foi escaneado e sai com
  código 2; com `--org-cache <dir>` (um JSON por repositório, indexado pelo commit),
  rodar o mesmo comando de novo continua dali. Commits inalterados vêm do cache.
- **Organizações grandes.** `--org-concurrency <n>` (padrão 4, máximo 16) define
  quantos repositórios são pontuados em paralelo. Um repositório grande demais
  para o GitHub listar de uma vez, ou que exija ler mais de 1.500 arquivos, é
  informado como não escaneado (pontue-o localmente) e a execução sai com código 2.
- **Limites.** `--config`, `--scope`, `--references` e `--conflicts` leem arquivos
  locais e não existem com `--org`; o `.harness-score.json` de cada repositório é
  respeitado e arquivos de harness do nível do usuário nunca são lidos.
- **Uma execução parcial avisa.** Se algum repositório selecionado faltar, `--org --json`
  imprime um documento `org-report` com `scanComplete` e `coverage` (com `scanComplete`, `failed`, `notScanned` e os repositórios
  ignorados com o motivo) e os relatórios de terminal, Markdown e HTML começam
  com "INCOMPLETE: N of M repositories", para que um relatório parcial não passe por completo.
- **O cache guarda dados privados.** `--org-cache` armazena o relatório de cada
  repositório (caminhos e trechos de evidência, inclusive de repositórios
  privados) em arquivos só do dono, nunca o token. Mantenha-o fora de qualquer
  repositório versionado. Uma entrada só é reaproveitada para o mesmo commit, a
  mesma versão do scanner e as mesmas opções. Sem cache, cada repositório custa
  de duas a três requisições (60 por hora sem token). Apague a pasta (`rm -r <dir>`) quando não precisar mais dela.
- **Configuração por repositório.** O `.harness-score.json` de cada repositório
  (inclusive `reportOnly`) é respeitado, como em um scan local.
- **Relatórios ao longo do tempo.** `--html`, `--history` e `--diff` funcionam como no modo equipe. Uma execução que deixou repositórios de fora não salva snapshot (a próxima comparação os trataria como removidos), e o diff dela traz `scanComplete: false` e `coverage`. `--org-group-by topics` agrupa por tópicos do GitHub; use `--teams <arquivo>` para seu próprio agrupamento (não os dois).

### Acompanhar pontuação no tempo {#diff-mode}

`--diff <file>` compara o scan atual contra relatório baseline salvo de
execução `--json` anterior — deltas de nível e pontuação, movimento por
dimensão e exatamente quais checks viraram:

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

`--diff` funciona com `--json` (adiciona `current`/`baseline`/`diff` ao
payload) e `--md` (adiciona seção "Compared to baseline") — é o que a
GitHub Action usa para comentar "pontuação subiu de L2 para L3" em PRs.

## Gerar os arquivos que faltam {#init}

```bash
npx harness-score init            # prévia: arquivos, evidências, nível antes e depois
npx harness-score init --write    # cria os arquivos que ainda não existem
npx harness-score init --force    # também sobrescreve arquivos existentes (explícito, nunca o padrão)
```

O `init` vai do score à correção. Ele lê fatos do repositório (scripts e lockfile do `package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, alvos do `Makefile`, configs de linter, diretórios de topo, nomes dos workflows de CI) e escreve um `AGENTS.md` com os comandos reais e um `.claude/settings.json` com uma regra deny para force push (quando há `.git`), uma regra deny para leitura de `.env` (quando esses arquivos existem) e um hook de feedback que roda o formatador ou linter detectado após cada edição.

Se o repositório já tem um `CLAUDE.md`, `.claude/CLAUDE.md` ou `GEMINI.md`, o `init` não escreve um segundo conjunto de instruções: escreve um `AGENTS.md` que só aponta para esse arquivo, para que as ferramentas que leem o `AGENTS.md` encontrem o mesmo texto e as instruções tenham uma única fonte. A nota julga um ponteiro pelo arquivo para o qual ele aponta.

Para as ferramentas que o repositório já usa, o `init` escreve o arquivo dessa ferramenta: `.cursor/hooks.json` com um hook de feedback de lint quando existe `.cursor/` ou `.cursorrules`, e `.codex/rules/default.rules` com uma regra `forbidden` para force push quando existe `.codex/`. Claude Code é o padrão quando nenhuma ferramenta é visível. Gates do Cursor exigem um script, então nenhum é inventado.

Gemini CLI (`GEMINI.md` ou `.gemini/`) recebe `.gemini/settings.json` com um hook de lint em `AfterTool`, e o GitHub Copilot (`.github/copilot-instructions.md` ou `.github/hooks/`) recebe `.github/hooks/lint-after-edit.json` com um hook de lint em `postToolUse`. Só um linter rápido (eslint, ruff, rubocop, composer lint) roda após cada edição; os que dependem de compilação, como clippy ou golangci-lint, ficam no checklist do `AGENTS.md`. O Kiro ainda não é escrito porque o formato de hooks dele não está confirmado.

É determinístico (sem LLM, sem rede) e conservador: um arquivo sem nada real a dizer não é gerado, seções sem fatos detectados são omitidas em vez de preenchidas, e a prévia mostra o score antes e depois, calculado sobre os arquivos que seriam escritos. O que não dá para ler do repositório (arquitetura, regras inegociáveis, regras com escopo, skills) aparece como pendente para um humano. Um arquivo existente nunca é sobrescrito sem `--force`, e links simbólicos nunca são seguidos na escrita. Para escanear um diretório chamado `init`, use `./init`.

## O plugin Cursor {#the-cursor-plugin}

Instale **Harness Score** do [diretório de plugin neste repo](https://github.com/paladini/harness-score/tree/main/plugins/cursor)
(listagem Cursor Marketplace enviada e pendente de revisão — este link
moverá para lá quando estiver live) e você ganha:

- **`/harness-audit`** — roda o scanner no workspace aberto e faz o agente
  apresentar o relatório com as principais remediações.
- **A skill `harness-engineering`** — quando você diz "corrija" ou
  "melhore meu harness", o agente sabe escrever os artefatos faltantes
  seguindo as receitas deste guia.

A análise em si é sempre a CLI determinística; o modelo só apresenta
resultados e aplica correções que você pedir.

## O gate de CI {#ci-gate}

Harnesses regredem silenciosamente — alguém apaga `hooks.json` numa limpeza,
rule apodrece. Trave seu nível no CI:

```yaml
- name: Harness gate
  run: npx -y harness-score --min-level 3
```

Ou use a action empacotada, que também emite o badge:

```yaml
- uses: paladini/harness-score@v1
  with:
    min-level: '3'
    badge: 'harness-badge.svg'
```

### Repositórios somente em relatório {#report-only}

Um repositório legado pode estar abaixo do mínimo que você exige dos serviços
novos. Para mantê-lo no relatório sem quebrar o CI, declare isso no
`.harness-score.json` do próprio repositório:

```json
{ "reportOnly": true }
```

O repositório continua sendo escaneado, pontuado, listado e contado nas médias do
time. Só uma coisa muda: um nível abaixo de `--min-level` deixa de reprovar a
execução por causa dele. Os relatórios de terminal, Markdown e JSON e o resumo do
job da Action informam que o mínimo não foi exigido e por quê.

Com mínimo L2, um repositório legado em L0 com `reportOnly` e um serviço novo:

| Scan | Serviço novo em L1 | Serviço novo em L2 |
|---|---|---|
| Scan do time | exit 1, só o serviço aparece como reprovado | exit 0 |
| Scan do time com `--enforce-min-level` | exit 1, os dois aparecem | exit 1, o legado aparece |
| Só o repositório legado | exit 0 | exit 0 |
| Só o serviço novo | exit 1 | exit 0 |

Configuração inválida, erro de uso ou scan incompleto no gate continuam saindo com 2.

```yaml
# Scan do time: os legados são listados e os serviços novos precisam de L2
- run: npx -y harness-score@1.17.0 --repos ./checkouts --min-level 2 --md team.md

# Ou em cada repositório, com a Action
- uses: paladini/harness-score@v1
  with:
    min-level: '2'
    # enforce-min-level: 'true'   # ignora o reportOnly
```

**Quem decide.** `--enforce-min-level` (input `enforce-min-level` da Action) vem
primeiro, depois o arquivo passado em `--config` e, por fim, o arquivo do próprio
repositório. Um `--config` explícito substitui por completo o arquivo do
repositório: se ele não tiver `reportOnly`, o mínimo vale para todos os
repositórios escaneados; se tiver, não vale para nenhum.

**Governança.** Quem pode alterar o `.harness-score.json` pode isentar o
repositório, inclusive no próprio pull request que está sendo verificado. Exija
revisão desse arquivo (com `CODEOWNERS`, por exemplo) ou use
`--enforce-min-level` em um workflow que o pull request não consiga editar.

**Ordem de adoção.** `reportOnly` exige o harness-score 1.17.0 ou mais recente.
Versões anteriores rejeitam chaves desconhecidas e saem com 2. Por isso, atualize
primeiro todas as versões fixadas da CLI e da Action que escaneiam o repositório e
só depois faça o commit da chave. Uma Action antiga que roda uma CLI mais nova via
`version` ignora a declaração e continua exigindo o mínimo.
`enforce-min-level: 'true'` também exige 1.17.0 ou mais recente.

### Política da empresa e dispensas {#policies-and-waivers}

_Disponível a partir da 1.20.0._ Versões anteriores rejeitam `policy`, `waivers` e `--policy` como desconhecidos.

Uma empresa pode definir o próprio padrão e registrar exceções justificadas, sem alterar a pontuação. São duas peças.

**Uma política compartilhada** é um arquivo JSON local que vários repositórios reutilizam:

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

Aplique-a com `--policy ../policies/acme.json`. Um repositório também pode indicar uma no seu `.harness-score.json` com `"policy": "policies/acme.json"`, mas esse caminho deve ficar dentro do repositório (links simbólicos que saem dele são recusados), porque o arquivo é controlado por quem edita o repositório. O arquivo é lido só do disco: o harness-score nunca o baixa, nunca executa código de um repositório escaneado (a menos que você passe `--verify`) e nunca imprime o conteúdo de um arquivo de política em um erro.

**Dispensas (`waivers`)** ficam no `.harness-score.json` do repositório. Cada uma exige um check, um motivo, um responsável e uma data de validade:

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

O que cada parte faz:

- `require` lista checks que devem passar em todo repositório. Um check exigido que falha é uma violação de política e a execução termina com código 1.
- Uma dispensa perdoa um check exigido que falha até a data `expires`, inclusive. Depois desse dia a violação volta, então exceções não ficam para sempre.
- `maxWaiverDays` rejeita dispensas que vencem longe demais. `noWaiver` lista checks que ninguém pode dispensar. `HYG-03`, `HYG-04` e `HYG-06` (credenciais vazadas) nunca podem ser dispensados.
- Desligar (`off`) um check exigido em `rules` é uma violação, não uma isenção.
- `minLevel` é o nível que o repositório precisa realmente atingir.
- `allowRepoWaivers: false` faz a política ignorar dispensas escritas na configuração do próprio repositório (aparecem como `rejected`). Só contam as `approvedWaivers` da política (mesmos campos de uma dispensa, aplicadas a todo repositório que usa a política). Use quando as dispensas devem ser aprovadas pela empresa, e não pela equipe verificada.
- `noExclude: true` faz qualquer repositório que defina `scan.exclude` violar a política. Sem isso, um check exigido que falha e só passa porque `scan.exclude` esconde a evidência é uma violação `required-excluded` (disponível a partir da 1.21.0).

**A pontuação nunca muda.** Uma dispensa altera só o veredito da política. Pontos, percentual, nível, dimensões e cada resultado de check continuam exatamente como medidos, então dois repositórios seguem comparáveis. Todo relatório (terminal, Markdown e JSON) lista cada dispensa com responsável, validade, motivo e status (`active`, `expired`, `unused` ou `rejected`) no bloco `policy`. Dispensas que não perdoam mais nada aparecem como `unused` para serem removidas.

**O resultado depende do dia.** A validade é julgada pela data de hoje (UTC), e o relatório a registra em `policy.asOf`. Para obter a mesma resposta em qualquer dia, em testes ou para ver o que vence no mês que vem, use `--as-of 2027-04-01`. Nada mais no harness-score lê o relógio.

```bash
harness-score --policy ../policies/acme.json --min-level 2
harness-score --policy ../policies/acme.json --as-of 2027-04-01   # o que vence até abril
```

No modo equipe (`--repos`), cada repositório é julgado pelas próprias dispensas e toda violação é listada no stderr com o caminho do repositório.

**Governança.** Quem pode editar o `.harness-score.json` pode adicionar uma dispensa, inclusive no pull request que está sendo verificado. Toda dispensa ativa vinda do repositório é impressa no stderr como "waiver granted by repo config", mas isso não é aprovação: revisores devem aprovar as edições desse arquivo, de preferência com `CODEOWNERS` em `.harness-score.json`. Para tirar a decisão do repositório, passe `--policy` de um workflow que o pull request não consiga editar, com `"allowRepoWaivers": false`. `reportOnly` relaxa apenas `--min-level`; violações de política continuam falhando a execução.

No `--json`, o bloco `policy` (documentado no [contrato JSON](/reference/json-contract)) lista cada dispensa e cada violação como um finding com `id` estável (como `required-failing:HKS-01`), `severity`, `message`, um `fix` pronto para colar e um `docsUrl`. É a única seção opcional que muda o código de saída, e `policy.asOf` é a única data de um relatório: o dia usado para julgar a validade, não um timestamp.

## Mostre sua maturidade {#show-your-maturity}

Harness Score entrega **dois formatos SVG com marca** na mesma linguagem visual
das barras de progresso do scanner — sem shields.io, sem serviço pago, sem rede
no render:

| Formato | Arquivos | Mostra | Melhor para |
|---|---|---|---|
| **Badge** | `harness-badge.svg` ou `badge-l0.svg` … `badge-l4.svg` | `harness` · `L4` | Fileira README (pílula 112×20) |
| **Share card** | `card-l0.svg` … `card-l4.svg` | Banner completo com nome do nível | Posts sociais, hero do repo (860×240) |

O badge mostra **só o nível** (`L0`–`L4`). Nomes de nível
(Unharnessed, Guided, …) ficam nos share cards e na saída do scanner.

A pílula parece idêntica se CI regenera ou você fixa arquivo estático —
só a fiação muda.

### Badge — auto-atualizando (recomendado)

`harness-score --badge` escreve SVG para o nível que o scanner detecta.
Configure no CI uma vez; a imagem no README atualiza conforme o harness melhora.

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

Referencie o arquivo publicado no README — receitas copy-paste completas em
[Snippets de embed](#embed-snippets):

```md
<img alt="Harness Score" src="https://raw.githubusercontent.com/<you>/<repo>/badges/harness-badge.svg" height="20">
```

Defina `height="20"` no `<img>` para a pílula alinhar com shields npm/CI na
mesma fileira (SVG 112×20; só nível — percentual fica no relatório da CLI).

Exemplo dogfood (badge live deste guia no GitHub Pages):

<div class="hs-visual">
  <p class="hs-visual-label">Badge (this repo)</p>
  <div class="hs-badge-row">
    <img class="hs-badge" src="/harness-badge.svg" alt="Harness Score" height="20">
  </div>
</div>

O share card correspondente ao nível detectado é publicado como
`harness-card.svg` (atualmente L4 neste repositório):

<img class="hs-share-card" src="/harness-card.svg" alt="Harness Score L4 · Self-correcting">

### Badge — fixar um nível

Mesma pílula, arquivo estático — escolha `badge-l0.svg` … `badge-l4.svg` se não
quiser que CI regenere a imagem. Veja [Snippets de embed](#embed-snippets) para
Markdown, HTML, iframe, JSX e mais.

### Share card

Para hero image ou post social, use o banner card — inclui o nome do nível
(`Unharnessed`, `Guided`, …):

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
  <p class="hs-visual-detail">Baixe qualquer nível da tabela acima — cards incluem o nome do nível.</p>
</div>

## Snippets de embed {#embed-snippets}

Receitas copy-paste para compartilhar. Substitua placeholders:

| Placeholder | Badge auto-atualizando | Badge fixo (nível `{N}`) | Share card |
|---|---|---|---|
| `{BADGE_URL}` | `https://raw.githubusercontent.com/{owner}/{repo}/badges/harness-badge.svg` | `https://paladini.github.io/harness-score/maturity/badge-l{N}.svg` | — |
| `{CARD_URL}` | — | — | `https://paladini.github.io/harness-score/maturity/card-l{N}.svg` |
| `{LINK}` | Seu repo ou `https://paladini.github.io/harness-score/` | Igual | Igual |

`{N}` é `0`–`4`. Badge live deste repositório (sem CI no seu fork):
`https://raw.githubusercontent.com/paladini/harness-score/main/docs/public/harness-badge.svg`

**Tamanho do badge:** 112×20 — sempre defina `height="20"` (ou `height={20}`) para
a pílula alinhar com badges shields.io na mesma fileira.

### Badge — Markdown

Image only (GitHub, GitLab, dev.to — use HTML if plain `![]()` stretches):

```md
<img alt="Harness Score L4" src="{BADGE_URL}" height="20">
```

Linked (clickable):

```md
[![Harness Score L4]({BADGE_URL})]({LINK})
```

Reference-style:

```md
[![Harness Score][hs-badge]][hs-link]

[hs-badge]: {BADGE_URL}
[hs-link]: {LINK}
```

### Badge — HTML

```html
<img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
```

Linked:

```html
<a href="{LINK}">
  <img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
</a>
```

### Badge — iframe

For CMS or wikis that only allow iframes (not `<img>`):

```html
<iframe
  src="{BADGE_URL}"
  title="Harness Score L4"
  width="112"
  height="20"
  style="border:0;overflow:hidden"
></iframe>
```

### Badge — SVG object / embed

```html
<object data="{BADGE_URL}" type="image/svg+xml" width="112" height="20">
  <a href="{BADGE_URL}">Harness Score L4</a>
</object>
```

```html
<embed src="{BADGE_URL}" type="image/svg+xml" width="112" height="20" />
```

### Badge — JSX / React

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

### Badge — AsciiDoc

```asciidoc
image:{BADGE_URL}[Harness Score L4,link={LINK},height=20]
```

### Badge — BBCode (forums)

```text
[url={LINK}][img]{BADGE_URL}[/img][/url]
```

### Badge — direct URL

Cole em chat, bloco de imagem Notion, Slack, Discord ou ferramenta que aceite
URL de imagem crua:

```text
{BADGE_URL}
```

### Share card — Markdown / HTML

Banner para hero do README, posts de blog ou previews sociais (`{N}` = `0`–`4`):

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

### Share card — iframe

```html
<iframe
  src="{CARD_URL}"
  title="Harness Score L4 · Self-correcting"
  width="560"
  height="157"
  style="border:0;max-width:100%"
></iframe>
```

### Share card — direct URL

```text
{CARD_URL}
```

### Exemplo prático (badge L3 fixo)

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

> **Fã de shields.io?** Sua Action também pode escrever JSON pequeno e apontar um
> [endpoint shields](https://shields.io/badges/endpoint-badge) para ele
> (`{ "schemaVersion": 1, "label": "harness", "message": "L3", "color": "brightgreen" }`).
> Os SVGs com marca acima são autocontidos e não precisam de terceiros.

## Catálogo de checks {#the-check-catalog}

Cada check que o scanner roda, com receita de remediação. IDs de check são
estáveis; a CLI liga cada falha à entrada aqui.

### Context & Guides (20 pt)

#### CTX-01 · Agent context file present — 4 pts {#ctx-01}
A project guide exists: root `AGENTS.md`, `AGENT.md`, `AGENTS.local.md`, `CLAUDE.md`, or `GEMINI.md`, or Claude
Code instructions at `.claude/CLAUDE.md` or `.claude/AGENTS.md` (session-start
memory — not scoped rules), or JetBrains Junie's legacy `.junie/guidelines.md`. Junie's `.junie/AGENTS.md` counts as a nested
`AGENTS.md` rule (CTX-03..06), as it did before Junie was a supported tool.
**Correção:** create `AGENTS.md` answering: what is this project, how do I build
and test it, what conventions hold, what must I never touch. Recipe in
[capítulo 3](./guides-feedforward#writing-an-agents-md-that-works).

#### CTX-02 · Context file is substantive — 3 pts {#ctx-02}
≥20 meaningful lines and ≥2 headings — a stub scores nothing.
Only real Markdown headings count: `#` headings and setext headings (a line
underlined with `===` or `---`). A `#` line inside a code block, an HTML
comment or frontmatter does not.
**Correção:** cover layout, build & test commands, conventions, and no-go zones.
Commands over descriptions; point to rules instead of pasting them.

#### CTX-03 · Scoped rules in use — 4 pts {#ctx-03}
At least one scoped rule file for any supported tool (e.g. `.cursor/rules/*.mdc`,
`.windsurf/rules/*.md`, `.clinerules/*.md`, `.continue/rules/*.md`,
`.cline/rules/*.md`, `.devin/rules/*.md`, `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md`, `.rules`, `.agents/rules/*`, `.claude/rules/**/*.md`, `.junie/rules/*.md`, `.kilo/rules/*.md`, `.kiro/steering/*.md`, `.grok/rules/*.md`).
Nested context files in code subdirectories (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`
below the root, but not `.claude/CLAUDE.md` or `.claude/AGENTS.md`) also count —
they are directory-scoped rules in tools like Claude Code and Codex.
**Correção:** start with one short always-on rule holding your non-negotiables,
then add path-scoped rules per area (or nested context files per subtree).

#### CTX-04 · Rules have valid frontmatter — 3 pts {#ctx-04}
Every rule declares activation metadata (`description`, `globs`/`trigger`/`paths`/`applyTo`, or `alwaysApply`).
Rules a tool auto-loads without metadata — `.continue/rules/*`, `.cline/rules/*`, `.clinerules/*`, `.rules`, `.github/copilot-instructions.md`, `.junie/rules/*`, `.kilo/rules/*`, `.kiro/steering/*`, `.grok/rules/*`, `.claude/rules/*`
(optional `paths` only), and nested context files — pass by construction.
**Correção:** add the frontmatter block; without it the agent can't decide when the
rule applies.

#### CTX-05 · Rules are scoped — 2 pts {#ctx-05}
Not every rule is blanket always-on. Nested context files count as scoped —
they apply only to their subtree. Claude Code `.claude/rules/*.md` without
`paths` frontmatter is always-on; omit `paths` on only one rule, or scope
with `paths:`.
**Correção:** scope rules to paths (`globs:`, `trigger:` glob, `paths:`, `applyTo:`, Kiro `inclusion: fileMatch`)
so they load only when relevant — every always-on rule taxes every request's context.

#### CTX-06 · No bloated rules — 2 pts {#ctx-06}
No single rule exceeds 500 lines.
**Correção:** split by concern, or move procedural content into a skill.

#### CTX-07 · README present — 1 pt {#ctx-07}
**Correção:** add a README.md; it's the first orientation document for humans and
a fallback for agents.

#### CTX-08 · No legacy .cursorrules — 1 pt {#ctx-08}
The deprecated single-file format is absent (or modern scoped rules also exist).
**Correção:** migrate `.cursorrules` content into scoped rules for your tool.

### Skills & Commands (17 pts)

#### SKL-01 · At least one skill — 4 pts {#skl-01}
A `SKILL.md` under `.cursor/skills/<name>/`, `.claude/skills/<name>/`, `.commandcode/skills/**/`, `.agents/skills/<name>/`, `.cline/skills/<name>/`, `.clinerules/skills/<name>/`, `.devin/skills/<name>/`, `.junie/skills/<name>/`, `.kilo/skills/<name>/`, `.kiro/skills/<name>/`, `.grok/skills/<name>/`, `.gemini/skills/<name>/`, `.github/skills/<name>/`, `.opencode/skills/<name>/`, or — when the scan root is a Claude Code or Cursor plugin repository — under default plugin `skills/<name>/` (manifest at `.claude-plugin/plugin.json` or `.cursor-plugin/plugin.json` at the scan root).
**Correção:** package your most repeated procedure (deploy, release, migration)
as a skill — [capítulo 3](./guides-feedforward#skills-the-procedural-layer).

#### SKL-02 · Skills declare name and description — 3 pts {#skl-02}
Frontmatter with `name:` and `description:` on every skill.
**Correção:** the agent decides whether to load a skill from these two fields
alone; without them the skill is invisible.

#### SKL-03 · Explicit workflows/commands defined — 3 pts {#skl-03}
Command or workflow files (`.cursor/commands/`, `.windsurf/workflows/`,
`.claude/commands/`, `.commandcode/commands/**/*.md`, `.continue/prompts/`, `.zed/commands/`, `.agents/workflows/`, `.github/prompts/`, `.opencode/commands/`, `.devin/workflows/`, `.cline/workflows/`, `.clinerules/workflows/`, `.gemini/commands/`, `.junie/commands/`, `.kilo/commands/`, `.kiro/workflows/`, or plugin `commands/` at the scan root).
**Correção:** encode workflows you trigger deliberately (`/review`, `/release`)
as command/workflow files.

#### SKL-04 · Skill descriptions are trigger-worthy — 2 pts {#skl-04}
Descriptions ≥40 characters.
**Correção:** write descriptions as trigger conditions — "Use when the user asks
to deploy or release; covers tagging, pipeline, rollback, smoke tests."

#### AGT-01 · Custom subagent defined — 3 pts {#agt-01}
A delegable subagent file under `.cursor/agents/`, `.claude/agents/`, `.opencode/agents/`, `.devin/agents/`, `.codex/agents/*.toml`, `.gemini/agents/`, `.junie/agents/`, `.kilo/agents/`, `.kiro/agents/`, or plugin `agents/` at the scan root. Copilot custom agents identify the tool but are not counted as subagents.
**Correção:** package a purpose-built subagent for a job the primary agent should
delegate (planning, review, release) — see
[Subagents](./cursor-harness-surface#subagents-purpose-built-delegates)
no capítulo 2.

#### AGT-02 · Subagents declare name and description — 2 pts {#agt-02}
`name` and `description` on every subagent definition: frontmatter in Markdown agents, top-level keys in Codex `.codex/agents/*.toml` agents.
**Correção:** the parent agent decides whether to delegate from these two fields
alone; without them the subagent is never invoked.

### Hooks & Guardrails (14 pts)

Os artefatos do harness são reconhecidos tanto a partir da raiz do repositório, pelo caminho
canônico, quanto quando o próprio diretório da ferramenta é a raiz do scan. Por exemplo, ao
escanear `.claude`, os caminhos físicos `settings.json`, `hooks/`, `skills/` e `agents/` são
reconhecidos como seus equivalentes `.claude/...`; ao escanear `.devin`, `hooks.v1.json`,
`config.json` (chave `hooks`), `hooks/` e `skills/` também são reconhecidos. Escanear a raiz de um
repositório plugin (`.claude-plugin/plugin.json` ou `.cursor-plugin/plugin.json` na raiz do scan)
reconhece `skills/`, `commands/`, `agents/` e `hooks/hooks.json` default como equivalentes canônicos
da ferramenta. Manifestos plugin aninhados em outras pastas não ativam esse alias. Raízes genéricas
com outro nome não recebem esse tratamento. A evidência sempre usa o caminho físico que foi lido.

**Antigravity, Cline e OpenCode.** O `.agents/hooks.json` do Antigravity é um mapa de hooks
nomeados; os eventos de cada hook habilitado são somados, `PreToolUse` conta como gate (HKS-03) e
`PostToolUse` ou `Stop` como feedback (HKS-04). Hooks com `"enabled": false` não registram nada. Os
hooks do Cline são um script por evento em `.cline/hooks/` ou `.clinerules/hooks/`, com o nome do
evento (`PreToolUse`, ou `PreToolUse.ps1` no Windows); `PreToolUse` é gate, `PostToolUse` ou
`TaskComplete` é feedback, e outros arquivos da pasta são ignorados. O bit de execução não é
verificado. Plugins do OpenCode em `.opencode/plugins/*.{ts,js}` são código: identificam o OpenCode,
mas não contam para esta dimensão.

#### HKS-01 · Hooks configuration present and valid JSON — 4 pts {#hks-01}
`.cursor/hooks.json`, `.claude/settings.json` (chave `hooks`), `.github/hooks/*.json`, `.gemini/settings.json` (chave `hooks`), `.agents/hooks.json` (Antigravity), `.kiro/hooks/*.json`, `.cline/hooks/<Event>` / `.clinerules/hooks/<Event>`, `.codex/hooks.json` ou `[[hooks.*]]` inline em `.codex/config.toml`, plugin `hooks/hooks.json` na raiz do
scan, `.devin/hooks.v1.json` (mapa
standalone de eventos) ou `.devin/config.json` (chave `hooks`) existe e parseia como JSON. Quando há
várias configurações, uma configuração válida e não vazia vence; profundidade da raiz nativa,
cobertura de gate e feedback (gate conta mais que feedback), scripts de hooks existentes, quantidade de eventos e caminho lexical
são os desempates determinísticos. `.devin/config.local.json`
(gitignored) não é escaneado.
**Correção:** crie a configuração de hooks e evolua a partir das receitas do
[capítulo 5](./guardrails-and-safety#gate-hooks).

#### HKS-02 · Hook events and handlers are structurally valid — 2 pts {#hks-02}
O mapa de eventos não está vazio, todo evento contém handlers válidos e os metadados obrigatórios
do fornecedor, como `version` no Cursor, estão presentes. Handlers do Claude Code podem usar
`command`, `http`, `mcp_tool`, `prompt` ou `agent`; cada tipo deve fornecer seus campos
obrigatórios. O catálogo inclui os 31 eventos documentados do Claude Code: `SessionStart`,
`Setup`, `InstructionsLoaded`, `UserPromptSubmit`, `UserPromptExpansion`, `MessageDisplay`,
`PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`,
`PermissionDenied`, `Notification`, `SubagentStart`, `SubagentStop`, `TaskCreated`,
`TaskCompleted`, `Stop`, `StopFailure`, `TeammateIdle`, `ConfigChange`, `CwdChanged`,
`DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`, `PreCompact`, `PostCompact`,
`SessionEnd`, `Elicitation` e `ElicitationResult`. O mapa standalone do Devin documenta
`PreToolUse`, `PostToolUse`, `PermissionRequest`, `UserPromptSubmit`, `Stop`, `PostCompaction`,
`SessionStart` e `SessionEnd` (sem campo `version`).
**Compatibilidade futura:** um evento desconhecido, mas estruturalmente válido, preserva os pontos
e emite o warning `unknown-hook-event`. Eventos vazios ou malformados continuam reprovando.

#### HKS-03 · Risky operations are gated — 4 pts {#hks-03}
A gate hook registered (Cursor: `beforeShellExecution`, `beforeMCPExecution`,
`preToolUse`, or `beforeReadFile`; Claude Code, Codex ou Devin: `PreToolUse` ou `PermissionRequest`; Copilot: `preToolUse` ou `permissionRequest`; Antigravity, Cline: `PreToolUse`; Gemini CLI: `BeforeTool`; Kiro: `PreToolUse` ou `PermissionRequest`).
Ou um guardrail declarativo commitado, que a ferramenta aplica sem rodar código do repositório: `.claude/settings.json` (`permissions.deny`, `permissions.ask` or `sandbox.enabled: true`), `.codex/rules/*.rules` (`prefix_rule` with `decision = "forbidden"` or `"prompt"`), `opencode.json(c)` (`ask`/`deny` permission rules, global or per agent), `.kiro/settings/sandbox.json` (`"enabled": true`). Regras guardadas fora do repositório (`permissions.yaml` do Kiro, regras de usuário do Grok Build) não são lidas.
**Correção:** gate de deny de comandos destrutivos do capítulo 5 — rules em prosa são
pedidos; gates são fatos.

#### HKS-04 · Feedback hook observes output — 2 pts {#hks-04}
A feedback hook registered (Cursor: `afterFileEdit`, `postToolUse`, …;
Claude Code/Codex: `PostToolUse`; Devin: `PostToolUse` ou `Stop`; Copilot: `postToolUse`, `postToolUseFailure` ou `agentStop`; Antigravity: `PostToolUse` ou `Stop`; Cline: `PostToolUse` ou `TaskComplete`; Gemini CLI: `AfterTool` ou `AfterAgent`; Kiro: `PostToolUse`, `PostFileSave`, `Stop` ou `SubagentStop`).
**Correção:** format-and-lint on edit gives the agent instant feedback inside the
session.

#### HKS-05 · Hook scripts present — 2 pts {#hks-05}
O scanner verifica caminhos locais do repositório encontrados em executáveis, comandos de shell e entradas de `args`.
Ele não verifica se o Git rastreia os arquivos; arquivos não rastreados podem passar. Caminhos em
`node_modules/.bin` são isentos da verificação de existência. Caminhos canônicos prefixados pelo projeto, como
`${CLAUDE_PROJECT_DIR}/.claude/hooks/check.js` e `${DEVIN_PROJECT_DIR}/.devin/hooks/check.py`
também resolvem para caminhos físicos de hooks sob raízes nativas de scan. Comandos Devin na forma
`os.path.join(os.environ['DEVIN_PROJECT_DIR'], …)` são resolvidos sem executar Python. Handlers válidos que não executam comandos
passam sem scripts locais aplicáveis.
Prefixos de shell `NOME=valor` e opções de saída reconhecidas, como `--output`,
não são tratados como scripts de entrada.
**Correção:** commite todo script local referenciado; um único caminho ausente reprova o HKS-05.

### Sensors & Feedback (20 pts)

#### SNS-01 · Test runner configured — 6 pts {#sns-01}
A real test script/config (vitest, jest, pytest, go test, cargo test, rspec/minitest, dotnet test,
`node --test` when a file loads `node:test`, phpunit.xml, pest.php, …) or a declared Composer test package
(`phpunit/phpunit`, `pestphp/pest`, …).
Em projetos Cargo com um `Cargo.toml` na raiz, funções Rust marcadas com `#[test]`
em `src/**/*.rs` contam como evidência estática de testes. Elas podem estar dentro
de um módulo `#[cfg(test)}`, mas `#[cfg(test)]` sozinho não basta; atributos em
comentários ou literais de string não contam. Isso não garante que o Cargo descubra
ou execute um teste.
No Gradle Kotlin DSL, o scanner reconhece declarações explícitas de JUnit ou Kotlin Test em `build.gradle.kts`.
**Correção:** wire up the runner with one obvious entry point and document it in
AGENTS.md — tests are how the agent verifies its own work.

#### SNS-02 · Linter configured — 5 pts {#sns-02}
eslint/biome, ruff, golangci-lint, rubocop, phpcs/rector, or equivalent.
Plugins Checkstyle, ktlint ou detekt aplicados em `build.gradle.kts` também contam.
**Correção:** every convention expressible as a lint rule stops needing prose.

#### SNS-03 · Type checking in place — 4 pts {#sns-03}
tsconfig (ideally `strict: true`), mypy/pyright/ty, phpstan/psalm, or a
statically typed language.
Um plugin JVM ou Android aplicado em um subprojeto Gradle Kotlin também conta quando o `settings.gradle.kts` da raiz lista o subprojeto em um `include(...)` literal.
**Correção:** the type checker is the only sensor that reviews every agent edit
for free — [capítulo 4](./sensors-feedback#type-checking-the-free-sensor).

#### SNS-04 · Formatter configured — 3 pts {#sns-04}
prettier/biome/oxfmt, black/ruff-format, gofmt/rustfmt/dotnet format, rubocop, pint, or php-cs-fixer
(including `laravel/pint` in `composer.json` when no config file exists).
O plugin Spotless aplicado em `build.gradle.kts` também conta. Os checks de sensores do Gradle leem o build da raiz e os subprojetos declarados em `include(...)` literais, incluindo diretórios mapeados com `projectDir = file("...")`. Os checks resolvem aliases `libs.plugins` e aliases de JUnit ou Kotlin Test usados em `testImplementation(...)` a partir de `gradle/libs.versions.toml`.
**Correção:** formatting noise in diffs hides real mistakes from review.

#### SNS-05 · Test files exist — 2 pts {#sns-05}
At least one actual test file in the tree.
**Correção:** a configured runner with zero tests is a green light nobody earned.

### CI Feedback (14 pts)

#### CI-01 · CI pipeline configured — 4 pts {#ci-01}
Pipelines YAML do Buildkite também são detectados em qualquer profundidade: `buildkite.yml`, `.buildkite/pipeline.yml` ou `buildkite/pipeline.yml` (incluindo variantes `.yaml`).

Também são detectados em qualquer profundidade: GitLab CI (`.gitlab-ci.yml` e arquivos `include:` em `.gitlab-ci/`), Azure Pipelines (`azure-pipelines.yml`), CircleCI (`.circleci/config.yml`), Jenkins (`Jenkinsfile`), Bitbucket Pipelines, Semaphore (`.semaphore/*.yml`), AppVeyor, Cirrus CI (`.cirrus.yml`), Codefresh, Travis, Woodpecker/Drone e Cloud Build. CI-02 e CI-03 leem apenas as chaves de comando de cada provedor, então um repositório em qualquer um deles ganha os mesmos pontos de CI que um no GitHub Actions.
Workflow do GitHub Actions (ou equivalente do GitLab/CircleCI/Jenkins), incluindo
uma configuração do Google Cloud Build em `cloudbuild/` ou um `cloudbuild.yaml` na raiz.
Também contam arquivos do Gitea Actions (`.gitea/workflows/`), Travis CI, Woodpecker
e Drone (`.travis.yml`, `.woodpecker/*.yaml`, `.woodpecker.yaml`, `.drone.yml`).
A detecção se baseia no filesystem e funciona em qualquer profundidade abaixo
da raiz do scan. Portanto, arquivos de CI em projetos aninhados de um workspace
também contam. Ela não verifica se o provedor realmente executa o arquivo.
**Correção:** add `.github/workflows/ci.yml` running your sensors on every push.

#### CI-02 · CI runs the tests — 4 pts {#ci-02}
Um comando de teste no arquivo de CI, ou alcançado a partir dele: um script do package, um alvo do make ou um script shell
(dois níveis), um build Maven ou Gradle que não pule os testes, ou as actions de teste de Julia e R.
**Correção:** no agent-authored change should be mergeable without the suite
firing.

#### CI-03 · CI runs lint/typecheck — 3 pts {#ci-03}
**Correção:** cheap computational sensors belong on every push — keep quality
left.

#### CI-04 · Pre-commit checks installed — 3 pts {#ci-04}
husky/lint-staged, `pre-commit`, `.githooks/pre-commit` ou lefthook. Arquivos de configuração do pre-commit também são detectados nos caminhos descobertos.
**Correção:** the earliest feedback a commit can get; catches what on-edit hooks
missed before it enters history.
Se o pacote Node.js na raiz tiver um script `test`, o relatório recomenda
conectá-lo ao hook se for rápido o suficiente e informa o gerenciador de pacotes quando consegue
identificá-lo. Para outras stacks, mantém a recomendação geral.

### Hygiene & Safety (23 pts)

#### HYG-01 · .gitignore present — 2 pts {#hyg-01}
**Correção:** agents commit what they see; make build output and local state
invisible.

#### HYG-02 · .gitignore covers env files — 3 pts {#hyg-02}
A `.env` pattern in .gitignore.
**Correção:** add `.env` and `.env.*` (allow `!.env.example`) — the cheapest
guardrail in existence.

#### HYG-03 · No unprotected .env files — 4 pts {#hyg-03}
No real env files in the tree unless gitignored and not tracked by git
(templates are fine). A committed env file fails even when `.gitignore`
matches it, because ignore rules don't untrack files, and so does any env
file when the git index can't be read.
**Correção:** move secrets out (`git rm --cached` committed env files); keep
`.env.example` documenting required variables.

#### HYG-04 · MCP config free of credentials — 4 pts {#hyg-04}
No credential signatures in MCP config (`.cursor/mcp.json`, `.mcp.json`,
`.agents/mcp_config.json`, `.continue/mcpServers/`, `.vscode/mcp.json`, `opencode.json[c]`, `.codex/config.toml`, `.gemini/settings.json`, `.junie/mcp/mcp.json`, `kilo.jsonc`, `.kiro/settings/mcp.json`, `.grok/config.toml` ou configuração MCP do Devin).
**Correção:** use `${ENV_VAR}` interpolation — an inlined key in MCP config is a
secret published to every clone.

#### HYG-05 · License present — 2 pts {#hyg-05}
Arquivo `LICENSE`, `LICENSE.md`, `LICENSE.txt` ou `COPYING` na raiz.
Variantes como `LICENSE-MIT`, `LICENCE` e `UNLICENSE` também contam.
**Não se aplica** quando esse arquivo está ausente e o `license` do
`composer.json` ou `package.json` da raiz é `proprietary` ou `UNLICENSED`
(declaração de código fechado). O check sai do numerador e do denominador.
`"private": true` e `publish = false` no Cargo não fazem isso. Arquivo
ausente ao lado de um SPDX como `MIT` continua falhando.
**Correção:** adicione um LICENSE; exigido para uso open-source e marketplaces de plugins.

#### HYG-06 · No secrets in harness files — 2 pts {#hyg-06}
AGENTS.md, rules, and hooks config are clean of token signatures.
**Correção:** these files are loaded into model context every session — a key
there is exfiltrated by design.

#### HYG-07 · Lockfile committed — 3 pts {#hyg-07}
package-lock.json, uv.lock, Cargo.lock, go.sum, pdm.lock, pylock.toml, or
equivalent. npm-shrinkwrap.json also counts, but npm v12 no longer reads it,
so it only locks installs on npm 11 and earlier.
**Correção:** reproducible installs mean your sensors test the same dependency
tree everywhere.

#### HYG-08 · MCP config uses env interpolation for credentials — 3 pts {#hyg-08}
Quando existe config MCP (`.cursor/mcp.json`, `.mcp.json`,
`.agents/mcp_config.json` ou configurações Continue YAML, OpenCode JSONC e Codex TOML), ela é válida, e qualquer campo no formato
de credencial (token, key, secret, password…) referencia uma variável de
ambiente ou segredo em vez de um literal. Vale a sintaxe documentada de cada
cliente: `${VAR}`, `${VAR:-}`, `${env:VAR}`, `${input:id}`, `{env:VAR}`, <code v-pre>${{ secrets.NAME }}</code>, e chaves
`*_env_var` e as tabelas `env_http_headers` do Codex, que nomeiam uma variável. O complemento positivo de HYG-04.
Um fallback não vazio como `${VAR:-valor}` falha, porque o fallback é um
literal commitado no repositório.
**Não se aplica** quando o repositório não tem config MCP. Não usar MCP não
é uma interpolação faltando, então o check sai do numerador e do denominador.
Adicionar uma config depois torna o check aplicável de novo.
**Correção:** referencie segredos como `"${VAR_NAME}"` e documente as
variáveis exigidas em `.env.example`.

## Plano de melhoria prático

Partindo de repo de produto típico em L0, uma sessão focada por nível:

1. **→ L1 (uma tarde).** Escreva `AGENTS.md` (CTX-01/02). Inclua comandos build/test
   mesmo com sensores fracos — o agente usará.
2. **→ L2 (um dia).** Três rules com escopo + uma skill para procedimento mais repetido
   (CTX-03…06, SKL-01/02). Corrija higiene: gitignore, env files,
   licença (HYG-01…05).
3. **→ L3 (trabalho real, se sensores faltarem).** Test runner + linter +
   tipos strict + `ci.yml` rodando os três (SNS-*, CI-01…03). Se já
   tiver, este nível é grátis.
4. **→ L4 (uma manhã).** Os dois hooks do capítulo 5 — um gate, um
   formatter — commitados com scripts (HKS-*), pre-commit (CI-04),
   depois `--min-level 4` no CI para nunca regredir.
