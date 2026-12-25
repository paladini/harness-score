# De um repositório a uma empresa

::: warning A 2.0.0 ainda não foi lançada
As partes abaixo marcadas como **Disponível a partir da 2.0.0** (`--org`, o servidor MCP) chegam com a 2.0.0. Todo o resto já está no npm. A 2.0.0 é um marco de produto: não muda nenhuma pontuação, flag, código de saída ou campo JSON existente.
:::

O harness-score começou como um comando que pontua um repositório. Entre a 1.17 e a 2.0 esse mesmo comando passou a cobrir um time, um monorepo, uma organização inteira do GitHub e o próprio agente de código, sem mudar como a pontuação é calculada. Esta página é o mapa.

O scanner continua o mesmo: local, somente leitura, sem LLM e sem telemetria. O único uso de rede é o `--org`, opcional.

## Um repositório

```bash
npx -y harness-score
```

Você recebe um nível (L0 a L4), os pontos por dimensão e as correções que mais valem pontos primeiro. Adicione `--html report.html` para uma página única e compartilhável (1.19.0), `harness-score explain CTX-01` para ler o que cada check pede (1.18.0) e `--json` para um [contrato estável](/reference/json-contract) com um JSON Schema por documento (1.18.0).

## Um time

```bash
npx -y harness-score --repos ../api ../web ../mobile --html team.html
```

O modo equipe (1.14) pontua vários repositórios locais de uma vez e mostra a distribuição de níveis e as correções de maior alcance. A partir da 1.19.0 ele também gera SARIF, JUnit e Code Quality para o time todo. Veja [Escanear vários repositórios](./measure-and-improve#team-mode).

## Um monorepo

```bash
npx -y harness-score --packages
```

Disponível a partir da 1.19.0. Cada pacote do workspace recebe a própria pontuação ao lado da pontuação do repositório, e herda os arquivos da raiz que compartilha. Veja [Medir e melhorar](./measure-and-improve).

## Uma empresa

```bash
npx -y harness-score --policy ../policies/acme.json --min-level 2
```

Disponível a partir da 1.20.0. Um arquivo de política compartilhado pode exigir checks e um nível mínimo em todos os repositórios, e cada repositório registra exceções justificadas como waivers com responsável e data de validade. Um waiver nunca muda a pontuação, só o veredito da política. Veja [Política da empresa e waivers](./measure-and-improve#policies-and-waivers).

```bash
npx -y harness-score --org acme --html report.html --history ./harness-history
```

**Disponível a partir da 2.0.0.** `--org` pontua todos os repositórios de uma organização do GitHub sem clonar nada, com cache retomável, e avisa claramente quando a execução foi parcial. `--history` guarda snapshots para a próxima execução mostrar quem melhorou. Veja [Escanear uma organização inteira do GitHub](./measure-and-improve#org-mode).

## No seu pipeline

Disponível a partir da 1.18.0. SARIF para o GitHub Code Scanning, JUnit para Jenkins, GitLab, Azure Pipelines e CircleCI, GitLab Code Quality, hooks de pre-commit e um input da GitHub Action. Veja [Receitas de CI](./ci-recipes).

## Isso realmente roda?

```bash
npx -y harness-score --verify
```

Disponível a partir da 1.20.0, desligado por padrão. Um scan normal só confere se os arquivos existem. O `--verify` também executa os comandos de teste, lint e tipos detectados e envia eventos de exemplo aos seus hooks, e relata o que falhou. Ele executa código do repositório, então use só em repositórios em que você confia. Nunca altera a pontuação.

## Dentro do agente

**Disponível a partir da 2.0.0.** `harness-score mcp` inicia um [servidor MCP](./mcp-server) somente leitura, para que Claude Code, Cursor, Codex, Copilot, Gemini CLI, Kiro e outros clientes MCP pontuem o repositório em que trabalham, corrijam o item principal e conferam o resultado. O scan é o mesmo que a CLI executa.

## O que não mudou

- As pontuações. A 2.0.0 em si não muda nenhuma pontuação. As poucas mudanças desde a 1.17 (1.21.0: credenciais literais em configs de MCP; 1.22.0: checks de CI que deixam de contar comandos que não podem falhar) estão marcadas com **Scores:** nas notas de cada versão.
- Flags, códigos de saída e campos JSON. Nada foi removido ou renomeado; os campos novos são opcionais.
- A regra de que um scan normal não executa código do repositório, não usa rede e não chama LLM.

## O que ainda está em aberto

Ainda não foi medido com pessoas se uma pontuação maior prevê melhores resultados dos agentes. Um estudo de validação humana está planejado e será divulgado quando existir. Até lá, trate o nível como um checklist estrutural, não como uma promessa.
