import type { LocaleId } from './localePath';

export interface LandingCopy {
  levels: { n: number; name: string; hint: string }[];
  toolStatus: { flagship: string; supported: string };
  installs: {
    title: string;
    cmd: string;
    note: string;
    href: string;
    external: boolean;
    primary: boolean;
  }[];
  pitch: { eyebrow: string; title: string; lede: string };
  audience: {
    eyebrow: string;
    title: string;
    items: { who: string; title: string; body: string }[];
  };
  team: { eyebrow: string; title: string; lede: string; cta: string; ariaLabel: string };
  proof: {
    eyebrow: string;
    title: string;
    lede: string;
    stats: { value: string; label: string }[];
    showcase: string;
    analysis: string;
  };
  steps: {
    eyebrow: string;
    items: { title: string; body: string }[];
  };
  terminal: {
    eyebrow: string;
    title: string;
    lede: string;
    cta: string;
    ariaLabel: string;
  };
  install: { eyebrow: string; title: string };
  maturity: { eyebrow: string; title: string; lede: string; cta: string };
  tools: { eyebrow: string; title: string; lede: string; cta: string };
  showcase: {
    eyebrow: string;
    title: string;
    lede: string;
    gallery: string;
    embeds: string;
    cardAlt: string;
  };
  products: {
    eyebrow: string;
    items: { title: string; body: string; href: string; external?: boolean }[];
  };
  guidePath: string;
  maturityPath: string;
  multiHarnessPath: string;
  measurePath: string;
  measureShowPath: string;
  measureEmbedPath: string;
  whatIsPath: string;
  teamPath: string;
}

const terminalSample = `  harness-score v1.13.2  ~/my-app

  Maturity: L2 · Guided   Score: 70/108 (65%)
  Detected: Cursor / Grok Build, Claude Code

  Context & Guides     ████████████████░░░░  80%
  Skills & Commands    █████████████░░░░░░░  65%
  Hooks & Guardrails   ░░░░░░░░░░░░░░░░░░░░   0%
  Sensors & Feedback   ████████████████░░░░  80%
  CI Feedback          ██████████████░░░░░░  71%
  Hygiene & Safety     ███████████████░░░░░  74%

  To reach L3: sensors ≥ 60%; ci ≥ 50%`;

export const LANDING: Record<LocaleId, LandingCopy> = {
  root: {
    levels: [
      { n: 0, name: 'Unharnessed', hint: 'Cold-start every session' },
      { n: 1, name: 'Documented', hint: 'AGENTS.md orients the agent' },
      { n: 2, name: 'Guided', hint: 'Rules, skills, hygiene' },
      { n: 3, name: 'Sensing', hint: 'Tests, types, CI verify work' },
      { n: 4, name: 'Self-correcting', hint: 'Hooks close the loop' },
    ],
    toolStatus: { flagship: 'Flagship', supported: 'Supported' },
    installs: [
      {
        title: 'Run once',
        cmd: 'npx harness-score',
        note: 'No install. Point at any repo path.',
        href: '/guide/measure-and-improve',
        external: false,
        primary: true,
      },
      {
        title: 'npm',
        cmd: 'npm i -g harness-score',
        note: 'Latest release on npmjs.org',
        href: 'https://www.npmjs.com/package/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'GitHub Action',
        cmd: 'uses: paladini/harness-score@v1',
        note: 'CI gate, PR comment and README badge',
        href: 'https://github.com/marketplace/actions/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'JSR',
        cmd: 'npx jsr add @paladini/harness-score',
        note: 'Deno & Bun users',
        href: 'https://jsr.io/@paladini/harness-score',
        external: true,
        primary: false,
      },
    ],
    pitch: {
      eyebrow: 'The problem',
      title: 'Your AI agent is only as reliable as the harness around it.',
      lede: 'Two repos can run the same model and get wildly different results. One has guides that steer the agent, sensors that verify its work, and guardrails that stop damage — the other has none. Harness Score measures that harness in seconds, across the AI coding tools you use, and tells you what to fix next.',
    },
    audience: {
      eyebrow: "Who it's for",
      title: 'Built for the people who ship with AI agents',
      items: [
        {
          who: 'Developers & AI engineers',
          title: 'Stop fighting the same agent mistakes',
          body: 'See why the agent keeps tripping over your repo and fix the biggest gap in minutes. Every failed check names the file and links a recipe.',
        },
        {
          who: 'Tech leads, senior & staff engineers',
          title: 'Set a bar every repo has to meet',
          body: 'Agree on a target level, gate pull requests on it in CI, and post the score on every PR so it only goes up.',
        },
        {
          who: 'Engineering managers & IT leaders',
          title: 'See your whole team at a glance',
          body: 'Scan every repository at once: the level spread, which AI tools are set up where, and the fixes that help the most repos.',
        },
      ],
    },
    team: {
      eyebrow: 'Team mode',
      title: 'One command for every repository you own',
      lede: 'Point it at a folder of repositories and get one report: the level of each repo, the average, and the fixes with the widest reach. Free and local, like the rest: no account, no upload.',
      cta: 'Team mode guide →',
      ariaLabel: 'Example team mode output',
    },
    teamPath: '/guide/measure-and-improve#team-mode',
    proof: {
      eyebrow: 'Tested in the open',
      title: 'Tested on thousands of real repositories',
      lede: 'Every release is run on a public corpus of open-source projects pinned to exact commits. All reports are public, so you can see how projects like yours score. Independent human validation of the levels is still open.',
      stats: [
        { value: '5,900+', label: 'public repositories scored' },
        { value: '15', label: 'AI coding tools recognized' },
        { value: '36', label: 'checks across 6 dimensions' },
        { value: '0', label: 'LLM calls, network requests or sign-ups' },
      ],
      showcase: 'Browse the showcase →',
      analysis: 'Read the analysis →',
    },
    steps: {
      eyebrow: 'How it works',
      items: [
        {
          title: 'Scan',
          body: 'Run npx harness-score in your repo. The CLI reads your filesystem — 36 checks, zero LLM calls, zero network.',
        },
        {
          title: 'Level',
          body: 'Get a maturity level L0–L4, a 108-point breakdown across six dimensions, and the exact gap blocking the next level.',
        },
        {
          title: 'Fix',
          body: 'Every failed check links to a remediation recipe in the guide.',
        },
      ],
    },
    terminal: {
      eyebrow: 'Example output',
      title: 'A diagnosis, not a vibe check',
      lede: 'The scan reads your files and never asks an AI, so the result is reproducible: your laptop and CI always agree. Gate merges with --min-level 3 so maturity only goes up.',
      cta: 'Run the scanner →',
      ariaLabel: 'Example harness-score output',
    },
    install: { eyebrow: 'Get started', title: 'Install anywhere you work' },
    maturity: {
      eyebrow: 'Maturity ladder',
      title: 'Five levels you can measure and gate on',
      lede: 'Levels gate on the shape of your harness — not just points. Eighty points of docs with zero tests is L1, not L3.',
      cta: 'Full maturity model →',
    },
    tools: {
      eyebrow: 'Works with',
      title: '15 AI coding tools, plus AGENTS.md',
      lede: 'One harness, one maturity model, many tools. Harness Score reads the native config of the 15 tools below (Devin Local includes legacy Windsurf files), and any tool that reads AGENTS.md benefits from the tool-agnostic checks.',
      cta: 'Learn about multi-harness support →',
    },
    showcase: {
      eyebrow: 'Show your score',
      title: 'Branded badges for your README',
      lede: '112×20 pill for shield rows. CI regenerates it, or pin a static badge-lN.svg. Copy-paste embeds in Markdown, HTML, iframe, and JSX.',
      gallery: 'Gallery',
      embeds: 'Embed snippets',
      cardAlt: 'Harness Score L4 · Self-correcting share card',
    },
    products: {
      eyebrow: 'What ships in this repo',
      items: [
        {
          title: 'Guide',
          body: '10 chapters on harness engineering for AI coding agents — feedforward, sensors, guardrails.',
          href: '/guide/what-is-harness-engineering',
        },
        {
          title: 'CLI',
          body: 'harness-score — JSON, markdown, badge output. Zero runtime deps.',
          href: '/guide/measure-and-improve',
        },
        {
          title: 'Team mode',
          body: 'Scan every repository in a folder and get one report: levels, average and the fixes that help the most repos.',
          href: '/guide/measure-and-improve#team-mode',
        },
        {
          title: 'GitHub Action',
          body: 'Scan on every push, emit the badge, fail below --min-level.',
          href: 'https://github.com/marketplace/actions/harness-score',
          external: true,
        },
        {
          title: 'From one repo to a company',
          body: 'Repository, team, monorepo, CI and company policy with one command. Organization scans and an MCP server for your coding agent arrive in 2.0.0. 2.0 changes no existing score.',
          href: '/guide/from-one-repo-to-a-company',
        },
      ],
    },
    guidePath: '/guide/measure-and-improve',
    maturityPath: '/guide/maturity-model',
    multiHarnessPath: '/guide/multi-harness',
    measurePath: '/guide/measure-and-improve',
    measureShowPath: '/guide/measure-and-improve#show-your-maturity',
    measureEmbedPath: '/guide/measure-and-improve#embed-snippets',
    whatIsPath: '/guide/what-is-harness-engineering',
  },
  'pt-BR': {
    levels: [
      { n: 0, name: 'Sem harness', hint: 'Recomeça do zero a cada sessão' },
      { n: 1, name: 'Documentado', hint: 'AGENTS.md orienta o agente' },
      { n: 2, name: 'Orientado', hint: 'Rules, skills, higiene' },
      { n: 3, name: 'Com sensores', hint: 'Testes, tipos e CI verificam' },
      { n: 4, name: 'Autocorretivo', hint: 'Hooks fecham o loop' },
    ],
    toolStatus: { flagship: 'Principal', supported: 'Suportado' },
    installs: [
      {
        title: 'Executar uma vez',
        cmd: 'npx harness-score',
        note: 'Sem instalar. Aponte para qualquer repositório.',
        href: '/pt-BR/guide/measure-and-improve',
        external: false,
        primary: true,
      },
      {
        title: 'npm',
        cmd: 'npm i -g harness-score',
        note: 'Última versão no npmjs.org',
        href: 'https://www.npmjs.com/package/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'GitHub Action',
        cmd: 'uses: paladini/harness-score@v1',
        note: 'Gate de CI, comentário no PR e badge no README',
        href: 'https://github.com/marketplace/actions/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'JSR',
        cmd: 'npx jsr add @paladini/harness-score',
        note: 'Usuários Deno e Bun',
        href: 'https://jsr.io/@paladini/harness-score',
        external: true,
        primary: false,
      },
    ],
    pitch: {
      eyebrow: 'O problema',
      title: 'Seu agente de IA só é tão confiável quanto o harness ao redor dele.',
      lede: 'Dois repositórios podem usar o mesmo modelo e ter resultados muito diferentes. Um tem guias que orientam o agente, sensores que verificam o trabalho e guardrails que evitam danos — o outro não tem nada disso. O Harness Score mede esse harness em segundos, nas ferramentas de IA que você usa, e mostra o que corrigir em seguida.',
    },
    audience: {
      eyebrow: 'Para quem é',
      title: 'Feito para quem entrega software com agentes de IA',
      items: [
        {
          who: 'Devs e AI engineers',
          title: 'Pare de corrigir os mesmos erros do agente',
          body: 'Entenda por que o agente tropeça no seu repositório e resolva a maior lacuna em minutos. Cada verificação que falha aponta o arquivo e uma receita.',
        },
        {
          who: 'Tech leads, seniores e staff engineers',
          title: 'Defina um padrão para todo repositório',
          body: 'Combine um nível mínimo, bloqueie pull requests abaixo dele no CI e mostre a pontuação em cada PR para ela só subir.',
        },
        {
          who: 'Gestores de engenharia e de TI',
          title: 'Veja o time inteiro de uma vez',
          body: 'Escaneie todos os repositórios de uma vez: a distribuição de níveis, quais ferramentas de IA estão configuradas onde e as correções que ajudam mais repositórios.',
        },
      ],
    },
    team: {
      eyebrow: 'Modo time',
      title: 'Um comando para todos os seus repositórios',
      lede: 'Aponte para uma pasta de repositórios e receba um relatório só: o nível de cada repo, a média e as correções de maior alcance. Gratuito e local como o resto: sem conta, sem upload.',
      cta: 'Guia do modo time →',
      ariaLabel: 'Exemplo de saída do modo time',
    },
    teamPath: '/pt-BR/guide/measure-and-improve#team-mode',
    proof: {
      eyebrow: 'Testado em público',
      title: 'Validado em milhares de repositórios reais',
      lede: 'Cada versão roda num corpus público de projetos open-source fixados em commits exatos. Todos os relatórios são públicos: veja como projetos parecidos com o seu pontuam. A validação humana independente dos níveis ainda está em aberto.',
      stats: [
        { value: '5.900+', label: 'repositórios públicos avaliados' },
        { value: '15', label: 'ferramentas de IA reconhecidas' },
        { value: '36', label: 'verificações em 6 dimensões' },
        { value: '0', label: 'chamadas a LLM, requisições de rede ou cadastros' },
      ],
      showcase: 'Ver o showcase →',
      analysis: 'Ler a análise →',
    },
    steps: {
      eyebrow: 'Como funciona',
      items: [
        {
          title: 'Escanear',
          body: 'Execute npx harness-score no repositório. A CLI lê o filesystem — 36 checks, zero chamadas a LLM, zero rede.',
        },
        {
          title: 'Nível',
          body: 'Receba um nível de maturidade L0–L4, a pontuação em 108 pontos em seis dimensões e exatamente o que falta para o próximo nível.',
        },
        {
          title: 'Corrigir',
          body: 'Cada check que falha aponta para uma receita de remediação no guia.',
        },
      ],
    },
    terminal: {
      eyebrow: 'Exemplo de saída',
      title: 'Um diagnóstico, não um palpite',
      lede: 'O scan lê os seus arquivos e nunca consulta uma IA, então o resultado é reproduzível: seu laptop e o CI sempre concordam. Bloqueie merges com --min-level 3 para a maturidade só subir.',
      cta: 'Executar o scanner →',
      ariaLabel: 'Exemplo de saída do harness-score',
    },
    install: { eyebrow: 'Começar', title: 'Instale onde você trabalha' },
    maturity: {
      eyebrow: 'Escada de maturidade',
      title: 'Cinco níveis que você pode medir e exigir no CI',
      lede: 'Os níveis dependem da forma do harness — não só da pontuação. Oitenta pontos de documentação sem testes é L1, não L3.',
      cta: 'Modelo de maturidade completo →',
    },
    tools: {
      eyebrow: 'Funciona com',
      title: '15 ferramentas de código com IA, e mais o AGENTS.md',
      lede: 'Um harness, um modelo de maturidade, várias ferramentas. O Harness Score lê a config nativa das 15 ferramentas abaixo (Devin Local inclui os arquivos legados do Windsurf), e qualquer ferramenta que lê AGENTS.md aproveita as verificações agnósticas.',
      cta: 'Saiba mais sobre multi-harness →',
    },
    showcase: {
      eyebrow: 'Mostre sua pontuação',
      title: 'Badges com a marca para o README',
      lede: 'Pílula 112×20 para fileiras de shields. O CI regenera, ou fixe um badge-lN.svg estático. Copie embeds em Markdown, HTML, iframe e JSX.',
      gallery: 'Galeria',
      embeds: 'Snippets de embed',
      cardAlt: 'Harness Score L4 · card de compartilhamento autocorretivo',
    },
    products: {
      eyebrow: 'O que este repositório entrega',
      items: [
        {
          title: 'Guia',
          body: '10 capítulos sobre engenharia de harness para agentes de código — feedforward, sensores, guardrails.',
          href: '/pt-BR/guide/what-is-harness-engineering',
        },
        {
          title: 'CLI',
          body: 'harness-score — saída JSON, markdown e badge. Zero deps em runtime.',
          href: '/pt-BR/guide/measure-and-improve',
        },
        {
          title: 'Modo time',
          body: 'Escaneie todos os repositórios de uma pasta e receba um relatório só: níveis, média e as correções que ajudam mais repositórios.',
          href: '/pt-BR/guide/measure-and-improve#team-mode',
        },
        {
          title: 'GitHub Action',
          body: 'Escaneia a cada push, emite o badge, falha abaixo de --min-level.',
          href: 'https://github.com/marketplace/actions/harness-score',
          external: true,
        },
        {
          title: 'De um repo a uma empresa',
          body: 'Repositório, time, monorepo, CI e política da empresa com um só comando. Scan de organização e um servidor MCP para o seu agente de código chegam na 2.0.0. A 2.0 não muda nenhuma pontuação existente.',
          href: '/pt-BR/guide/from-one-repo-to-a-company',
        },
      ],
    },
    guidePath: '/pt-BR/guide/measure-and-improve',
    maturityPath: '/pt-BR/guide/maturity-model',
    multiHarnessPath: '/pt-BR/guide/multi-harness',
    measurePath: '/pt-BR/guide/measure-and-improve',
    measureShowPath: '/pt-BR/guide/measure-and-improve#show-your-maturity',
    measureEmbedPath: '/pt-BR/guide/measure-and-improve#embed-snippets',
    whatIsPath: '/pt-BR/guide/what-is-harness-engineering',
  },
  es: {
    levels: [
      { n: 0, name: 'Sin harness', hint: 'Empieza de cero en cada sesión' },
      { n: 1, name: 'Documentado', hint: 'AGENTS.md orienta al agente' },
      { n: 2, name: 'Guiado', hint: 'Rules, skills, higiene' },
      { n: 3, name: 'Con sensores', hint: 'Tests, tipos y CI verifican' },
      { n: 4, name: 'Autocorrección', hint: 'Los hooks cierran el ciclo' },
    ],
    toolStatus: { flagship: 'Principal', supported: 'Compatible' },
    installs: [
      {
        title: 'Ejecutar una vez',
        cmd: 'npx harness-score',
        note: 'Sin instalar. Apunta a cualquier repositorio.',
        href: '/es/guide/measure-and-improve',
        external: false,
        primary: true,
      },
      {
        title: 'npm',
        cmd: 'npm i -g harness-score',
        note: 'Última versión en npmjs.org',
        href: 'https://www.npmjs.com/package/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'GitHub Action',
        cmd: 'uses: paladini/harness-score@v1',
        note: 'Gate de CI, comentario en el PR y badge en el README',
        href: 'https://github.com/marketplace/actions/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'JSR',
        cmd: 'npx jsr add @paladini/harness-score',
        note: 'Usuarios de Deno y Bun',
        href: 'https://jsr.io/@paladini/harness-score',
        external: true,
        primary: false,
      },
    ],
    pitch: {
      eyebrow: 'El problema',
      title: 'Tu agente de IA solo es tan confiable como el harness que lo rodea.',
      lede: 'Dos repos pueden usar el mismo modelo y obtener resultados muy distintos. Uno tiene guías que orientan al agente, sensores que verifican el trabajo y guardrails que evitan daños — el otro no tiene nada de eso. Harness Score mide ese harness en segundos, en las herramientas de IA que usas, y te dice qué corregir después.',
    },
    audience: {
      eyebrow: 'Para quién es',
      title: 'Hecho para quienes entregan software con agentes de IA',
      items: [
        {
          who: 'Devs y AI engineers',
          title: 'Deja de corregir los mismos errores del agente',
          body: 'Entiende por qué el agente tropieza con tu repositorio y resuelve la mayor brecha en minutos. Cada check que falla nombra el archivo y enlaza una receta.',
        },
        {
          who: 'Tech leads, seniors y staff engineers',
          title: 'Define un estándar para cada repositorio',
          body: 'Acuerden un nivel mínimo, bloqueen pull requests por debajo en CI y muestren la puntuación en cada PR para que solo suba.',
        },
        {
          who: 'Managers de ingeniería y de TI',
          title: 'Ve a todo el equipo de un vistazo',
          body: 'Escanea todos los repositorios a la vez: la distribución de niveles, qué herramientas de IA están configuradas dónde y las correcciones que ayudan a más repos.',
        },
      ],
    },
    team: {
      eyebrow: 'Modo equipo',
      title: 'Un comando para todos tus repositorios',
      lede: 'Apúntalo a una carpeta de repositorios y obtén un solo informe: el nivel de cada repo, el promedio y las correcciones de mayor alcance. Gratis y local como el resto: sin cuenta, sin subir nada.',
      cta: 'Guía del modo equipo →',
      ariaLabel: 'Ejemplo de salida del modo equipo',
    },
    teamPath: '/es/guide/measure-and-improve#team-mode',
    proof: {
      eyebrow: 'Probado en abierto',
      title: 'Validado en miles de repositorios reales',
      lede: 'Cada versión se ejecuta sobre un corpus público de proyectos open source fijados en commits exactos. Todos los informes son públicos: mira cómo puntúan proyectos como el tuyo. La validación humana independiente de los niveles sigue abierta.',
      stats: [
        { value: '5.900+', label: 'repositorios públicos evaluados' },
        { value: '15', label: 'herramientas de IA reconocidas' },
        { value: '36', label: 'checks en 6 dimensiones' },
        { value: '0', label: 'llamadas a LLM, peticiones de red o registros' },
      ],
      showcase: 'Ver el showcase →',
      analysis: 'Leer el análisis →',
    },
    steps: {
      eyebrow: 'Cómo funciona',
      items: [
        {
          title: 'Escanear',
          body: 'Ejecuta npx harness-score en tu repo. La CLI lee el filesystem — 36 checks, cero llamadas a LLM, cero red.',
        },
        {
          title: 'Nivel',
          body: 'Obtén un nivel de madurez L0–L4, el desglose de 108 puntos en seis dimensiones y exactamente qué falta para el siguiente nivel.',
        },
        {
          title: 'Corregir',
          body: 'Cada check fallido enlaza a una receta de remediación en la guía.',
        },
      ],
    },
    terminal: {
      eyebrow: 'Ejemplo de salida',
      title: 'Un diagnóstico, no una corazonada',
      lede: 'El escaneo lee tus archivos y nunca consulta a una IA, así que el resultado es reproducible: tu laptop y el CI siempre coinciden. Bloquea merges con --min-level 3 para que la madurez solo suba.',
      cta: 'Ejecutar el escáner →',
      ariaLabel: 'Ejemplo de salida de harness-score',
    },
    install: { eyebrow: 'Empezar', title: 'Instala donde trabajas' },
    maturity: {
      eyebrow: 'Escalera de madurez',
      title: 'Cinco niveles que puedes medir y exigir en CI',
      lede: 'Los niveles dependen de la forma del harness — no solo de los puntos. Ochenta puntos de docs sin tests es L1, no L3.',
      cta: 'Modelo de madurez completo →',
    },
    tools: {
      eyebrow: 'Funciona con',
      title: '15 herramientas de código con IA, más AGENTS.md',
      lede: 'Un harness, un modelo de madurez, muchas herramientas. Harness Score lee la config nativa de las 15 herramientas de abajo (Devin Local incluye los archivos legados de Windsurf), y cualquier herramienta que lea AGENTS.md aprovecha las verificaciones agnósticas.',
      cta: 'Más sobre multi-harness →',
    },
    showcase: {
      eyebrow: 'Muestra tu puntuación',
      title: 'Badges con marca para tu README',
      lede: 'Píldora 112×20 para filas de shields. CI la regenera, o fija un badge-lN.svg estático. Copia embeds en Markdown, HTML, iframe y JSX.',
      gallery: 'Galería',
      embeds: 'Snippets de embed',
      cardAlt: 'Harness Score L4 · tarjeta de compartir autocorrección',
    },
    products: {
      eyebrow: 'Qué incluye este repo',
      items: [
        {
          title: 'Guía',
          body: '10 capítulos sobre ingeniería de harness para agentes de código — feedforward, sensores, guardrails.',
          href: '/es/guide/what-is-harness-engineering',
        },
        {
          title: 'CLI',
          body: 'harness-score — salida JSON, markdown y badge. Cero deps en runtime.',
          href: '/es/guide/measure-and-improve',
        },
        {
          title: 'Modo equipo',
          body: 'Escanea todos los repositorios de una carpeta y obtén un solo informe: niveles, promedio y las correcciones que ayudan a más repos.',
          href: '/es/guide/measure-and-improve#team-mode',
        },
        {
          title: 'GitHub Action',
          body: 'Escanea en cada push, emite el badge, falla bajo --min-level.',
          href: 'https://github.com/marketplace/actions/harness-score',
          external: true,
        },
        {
          title: 'De un repo a una empresa',
          body: 'Repositorio, equipo, monorepo, CI y política de empresa con un solo comando. El escaneo de organizaciones y un servidor MCP para tu agente de código llegan en la 2.0.0. La 2.0 no cambia ninguna puntuación existente.',
          href: '/es/guide/from-one-repo-to-a-company',
        },
      ],
    },
    guidePath: '/es/guide/measure-and-improve',
    maturityPath: '/es/guide/maturity-model',
    multiHarnessPath: '/es/guide/multi-harness',
    measurePath: '/es/guide/measure-and-improve',
    measureShowPath: '/es/guide/measure-and-improve#show-your-maturity',
    measureEmbedPath: '/es/guide/measure-and-improve#embed-snippets',
    whatIsPath: '/es/guide/what-is-harness-engineering',
  },
  'zh-CN': {
    levels: [
      { n: 0, name: '无 harness', hint: '每次会话从零开始' },
      { n: 1, name: '已文档化', hint: 'AGENTS.md 引导智能体' },
      { n: 2, name: '已引导', hint: 'Rules、skills、卫生规范' },
      { n: 3, name: '有传感器', hint: '测试、类型与 CI 验证工作' },
      { n: 4, name: '自我纠正', hint: 'Hooks 闭合反馈环' },
    ],
    toolStatus: { flagship: '旗舰', supported: '已支持' },
    installs: [
      {
        title: '运行一次',
        cmd: 'npx harness-score',
        note: '无需安装。可对任意仓库路径运行。',
        href: '/zh-CN/guide/measure-and-improve',
        external: false,
        primary: true,
      },
      {
        title: 'npm',
        cmd: 'npm i -g harness-score',
        note: 'npmjs.org 上的最新版本',
        href: 'https://www.npmjs.com/package/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'GitHub Action',
        cmd: 'uses: paladini/harness-score@v1',
        note: 'CI 门禁、PR 评论与 README 徽章',
        href: 'https://github.com/marketplace/actions/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'JSR',
        cmd: 'npx jsr add @paladini/harness-score',
        note: 'Deno 与 Bun 用户',
        href: 'https://jsr.io/@paladini/harness-score',
        external: true,
        primary: false,
      },
    ],
    pitch: {
      eyebrow: '问题',
      title: 'AI 智能体的可靠性取决于其 harness。',
      lede: '两个仓库可以运行同一模型，结果却天差地别。一个有引导智能体的指南、验证工作的传感器、阻止损害的 guardrails — 另一个什么都没有。Harness Score 在几秒内测量该 harness，适用于你使用的 AI 编码工具，并指出下一步该改进什么。',
    },
    audience: {
      eyebrow: '适合谁',
      title: '为用 AI 智能体交付软件的人而做',
      items: [
        {
          who: '开发者与 AI 工程师',
          title: '不再反复修正智能体的同类错误',
          body: '看清智能体为何总在你的仓库里出错，几分钟内补上最大的缺口。每个失败的检查都会指出文件并链接修复方法。',
        },
        {
          who: 'Tech Lead、高级与 Staff 工程师',
          title: '为每个仓库设定统一标准',
          body: '约定目标级别，在 CI 中据此门禁 PR，并在每个 PR 上展示分数，让它只升不降。',
        },
        {
          who: '工程经理与 IT 负责人',
          title: '一眼看清整个团队',
          body: '一次扫描所有仓库：级别分布、各仓库配置了哪些 AI 工具，以及能惠及最多仓库的修复。',
        },
      ],
    },
    team: {
      eyebrow: '团队模式',
      title: '一条命令覆盖你所有的仓库',
      lede: '指向一个包含多个仓库的文件夹，得到一份报告：每个仓库的级别、平均分，以及覆盖面最广的修复。和其余功能一样免费且本地运行：无需账号，不上传任何内容。',
      cta: '团队模式指南 →',
      ariaLabel: '团队模式输出示例',
    },
    teamPath: '/zh-CN/guide/measure-and-improve#team-mode',
    proof: {
      eyebrow: '公开验证',
      title: '在数千个真实仓库上检验',
      lede: '每个版本都会在固定到具体 commit 的公开开源项目语料上运行。所有报告公开可查，你可以看到与你相似的项目得分如何。独立的人工验证目前仍未完成。',
      stats: [
        { value: '5,900+', label: '个公开仓库已评分' },
        { value: '15', label: '种 AI 编码工具可识别' },
        { value: '36', label: '项检查，覆盖 6 个维度' },
        { value: '0', label: '次 LLM 调用、网络请求或注册' },
      ],
      showcase: '浏览展示页 →',
      analysis: '阅读分析 →',
    },
    steps: {
      eyebrow: '工作原理',
      items: [
        {
          title: '扫描',
          body: '在仓库中运行 npx harness-score。CLI 只读文件系统 — 36 项 check，零大模型调用，零网络。',
        },
        {
          title: '定级',
          body: '获得 L0–L4 成熟度等级、六个维度的 108 分细分，以及阻碍下一等级的具体差距。',
        },
        {
          title: '修复',
          body: '每项失败的 check 都链接到指南中的修复方案。',
        },
      ],
    },
    terminal: {
      eyebrow: '示例输出',
      title: '诊断，而非直觉',
      lede: '扫描只读取你的文件，从不调用 AI，因此结果可复现：本地与 CI 始终一致。用 --min-level 3 门禁合并，让成熟度只升不降。',
      cta: '运行扫描器 →',
      ariaLabel: 'harness-score 示例输出',
    },
    install: { eyebrow: '开始', title: '在任何工作环境中安装' },
    maturity: {
      eyebrow: '成熟度阶梯',
      title: '五个可测量、可门禁的等级',
      lede: '等级取决于 harness 的形态 — 不仅是分数。文档满分但零测试仍是 L1，不是 L3。',
      cta: '完整成熟度模型 →',
    },
    tools: {
      eyebrow: '兼容',
      title: '15 种 AI 编码工具，外加 AGENTS.md',
      lede: '一个 harness、一个成熟度模型、多种工具。Harness Score 读取下方 15 种工具的原生配置（Devin Local 包含旧版 Windsurf 文件），任何读取 AGENTS.md 的工具也能受益于与工具无关的检查。',
      cta: '了解多 harness 支持 →',
    },
    showcase: {
      eyebrow: '展示分数',
      title: 'README 品牌徽章',
      lede: '112×20 胶囊形徽章，适合 README shield 行。CI 自动更新，或固定静态 badge-lN.svg。可复制 Markdown、HTML、iframe 与 JSX 嵌入代码。',
      gallery: '图库',
      embeds: '嵌入片段',
      cardAlt: 'Harness Score L4 · 自我纠正分享卡片',
    },
    products: {
      eyebrow: '本仓库包含',
      items: [
        {
          title: '指南',
          body: '10 章 AI 编码智能体 harness 工程 — feedforward、传感器、guardrails。',
          href: '/zh-CN/guide/what-is-harness-engineering',
        },
        {
          title: 'CLI',
          body: 'harness-score — JSON、markdown、徽章输出。零运行时依赖。',
          href: '/zh-CN/guide/measure-and-improve',
        },
        {
          title: '团队模式',
          body: '扫描文件夹中的所有仓库，得到一份报告：级别、平均分，以及惠及最多仓库的修复。',
          href: '/zh-CN/guide/measure-and-improve#team-mode',
        },
        {
          title: 'GitHub Action',
          body: '每次 push 扫描，生成徽章，低于 --min-level 则失败。',
          href: 'https://github.com/marketplace/actions/harness-score',
          external: true,
        },
        {
          title: '从一个仓库到一家公司',
          body: '仓库、团队、monorepo、CI 和公司策略,一条命令搞定。组织扫描和面向编码智能体的 MCP 服务器将随 2.0.0 推出。2.0 不改变任何现有分数。',
          href: '/zh-CN/guide/from-one-repo-to-a-company',
        },
      ],
    },
    guidePath: '/zh-CN/guide/measure-and-improve',
    maturityPath: '/zh-CN/guide/maturity-model',
    multiHarnessPath: '/zh-CN/guide/multi-harness',
    measurePath: '/zh-CN/guide/measure-and-improve',
    measureShowPath: '/zh-CN/guide/measure-and-improve#show-your-maturity',
    measureEmbedPath: '/zh-CN/guide/measure-and-improve#embed-snippets',
    whatIsPath: '/zh-CN/guide/what-is-harness-engineering',
  },
  'hi-IN': {
    levels: [
      { n: 0, name: 'harness रहित', hint: 'हर सत्र शून्य से शुरू' },
      { n: 1, name: 'दस्तावेज़ीकृत', hint: 'AGENTS.md एजेंट को मार्गदर्शन देता है' },
      { n: 2, name: 'मार्गदर्शित', hint: 'Rules, skills, hygiene' },
      { n: 3, name: 'sensors के साथ', hint: 'Tests, types, CI काम verify करते हैं' },
      { n: 4, name: 'स्व-सुधार', hint: 'Hooks feedback loop बंद करते हैं' },
    ],
    toolStatus: { flagship: 'फ़्लैगशिप', supported: 'समर्थित' },
    installs: [
      {
        title: 'एक बार चलाएँ',
        cmd: 'npx harness-score',
        note: 'इंस्टॉल की ज़रूरत नहीं। किसी भी रिपॉज़िटरी path पर चलाएँ।',
        href: '/hi-IN/guide/measure-and-improve',
        external: false,
        primary: true,
      },
      {
        title: 'npm',
        cmd: 'npm i -g harness-score',
        note: 'npmjs.org पर नवीनतम रिलीज़',
        href: 'https://www.npmjs.com/package/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'GitHub Action',
        cmd: 'uses: paladini/harness-score@v1',
        note: 'CI gate, PR कमेंट और README बैज',
        href: 'https://github.com/marketplace/actions/harness-score',
        external: true,
        primary: false,
      },
      {
        title: 'JSR',
        cmd: 'npx jsr add @paladini/harness-score',
        note: 'Deno और Bun उपयोगकर्ताओं के लिए',
        href: 'https://jsr.io/@paladini/harness-score',
        external: true,
        primary: false,
      },
    ],
    pitch: {
      eyebrow: 'समस्या',
      title: 'AI एजेंट की विश्वसनीयता उसके harness पर निर्भर करती है।',
      lede: 'दो रिपॉज़िटरी एक ही मॉडल चला सकती हैं — परिणाम बिल्कुल अलग। एक में feedforward guides, sensors जो काम verify करते हैं, और guardrails जो नुकसान रोकते हैं; दूसरे में कुछ नहीं। Harness Score आपके AI coding tools के harness को सेकंडों में मापता है और अगला सुधार स्पष्ट बताता है।',
    },
    audience: {
      eyebrow: 'किसके लिए',
      title: 'AI एजेंट्स के साथ सॉफ़्टवेयर बनाने वालों के लिए',
      items: [
        {
          who: 'डेवलपर और AI इंजीनियर',
          title: 'एजेंट की वही गलतियाँ बार-बार ठीक करना बंद करें',
          body: 'समझें कि एजेंट आपकी रिपॉज़िटरी में क्यों अटकता है और सबसे बड़ी कमी मिनटों में ठीक करें। हर फ़ेल चेक फ़ाइल का नाम और एक रेसिपी देता है।',
        },
        {
          who: 'टेक लीड, सीनियर और स्टाफ़ इंजीनियर',
          title: 'हर रिपॉज़िटरी के लिए एक मानक तय करें',
          body: 'एक लक्ष्य लेवल तय करें, CI में उससे नीचे के pull request रोकें, और हर PR पर स्कोर दिखाएँ ताकि वह सिर्फ़ ऊपर जाए।',
        },
        {
          who: 'इंजीनियरिंग मैनेजर और IT लीडर',
          title: 'पूरी टीम एक नज़र में देखें',
          body: 'सभी रिपॉज़िटरी एक साथ स्कैन करें: लेवल का वितरण, कहाँ कौन-से AI टूल सेट हैं, और वे सुधार जो सबसे ज़्यादा रिपॉज़िटरी की मदद करते हैं।',
        },
      ],
    },
    team: {
      eyebrow: 'टीम मोड',
      title: 'आपकी हर रिपॉज़िटरी के लिए एक कमांड',
      lede: 'इसे रिपॉज़िटरी वाले फ़ोल्डर पर चलाएँ और एक रिपोर्ट पाएँ: हर रिपॉज़िटरी का लेवल, औसत, और सबसे व्यापक असर वाले सुधार। बाकी सब की तरह मुफ़्त और लोकल: न अकाउंट, न अपलोड।',
      cta: 'टीम मोड गाइड →',
      ariaLabel: 'टीम मोड आउटपुट का उदाहरण',
    },
    teamPath: '/hi-IN/guide/measure-and-improve#team-mode',
    proof: {
      eyebrow: 'खुले में परखा गया',
      title: 'हज़ारों असली रिपॉज़िटरी पर जाँचा गया',
      lede: 'हर रिलीज़ खास commits पर पिन किए गए ओपन-सोर्स प्रोजेक्ट्स के एक सार्वजनिक कॉर्पस पर चलती है। सभी रिपोर्ट सार्वजनिक हैं: देखें कि आप जैसे प्रोजेक्ट कैसा स्कोर करते हैं। स्तरों का स्वतंत्र मानवीय सत्यापन अभी खुला है।',
      stats: [
        { value: '5,900+', label: 'सार्वजनिक रिपॉज़िटरी स्कोर की गईं' },
        { value: '15', label: 'AI कोडिंग टूल पहचाने जाते हैं' },
        { value: '36', label: 'चेक, 6 आयामों में' },
        { value: '0', label: 'LLM कॉल, नेटवर्क रिक्वेस्ट या साइन-अप' },
      ],
      showcase: 'शोकेस देखें →',
      analysis: 'विश्लेषण पढ़ें →',
    },
    steps: {
      eyebrow: 'कैसे काम करता है',
      items: [
        {
          title: 'स्कैन',
          body: 'रिपॉज़िटरी में npx harness-score चलाएँ। CLI सिर्फ़ filesystem पढ़ती है — 36 checks, zero LLM calls, zero network.',
        },
        {
          title: 'स्तर',
          body: 'L0–L4 परिपक्वता स्तर, छह dimensions में 108 points का breakdown, और अगले स्तर की सटीक कमियाँ।',
        },
        {
          title: 'सुधार',
          body: 'हर fail हुआ check गाइड में remediation recipe से जुड़ा है।',
        },
      ],
    },
    terminal: {
      eyebrow: 'नमूना output',
      title: 'निदान, अनुमान नहीं',
      lede: 'स्कैन सिर्फ़ आपकी फ़ाइलें पढ़ता है और कभी AI से नहीं पूछता, इसलिए नतीजा दोहराने योग्य है: आपका लैपटॉप और CI हमेशा एक जैसा बताते हैं। --min-level 3 से merge gate करें ताकि परिपक्वता सिर्फ़ ऊपर जाए।',
      cta: 'स्कैनर चलाएँ →',
      ariaLabel: 'harness-score नमूना output',
    },
    install: { eyebrow: 'शुरू करें', title: 'जहाँ काम करते हैं वहाँ install करें' },
    maturity: {
      eyebrow: 'परिपक्वता सीढ़ी',
      title: 'पाँच स्तर जिन्हें measure और gate किया जा सकता है',
      lede: 'स्तर harness की *संरचना* पर depend करते हैं — सिर्फ़ points पर नहीं। Tests के बिना 80% docs = L1, L3 नहीं।',
      cta: 'पूरा परिपक्वता मॉडल →',
    },
    tools: {
      eyebrow: 'संगत',
      title: '15 AI coding tools, साथ में AGENTS.md',
      lede: 'एक harness, एक परिपक्वता मॉडल, कई tools। Harness Score नीचे दिए 15 tools का native config पढ़ता है (Devin Local में legacy Windsurf files शामिल हैं), और AGENTS.md पढ़ने वाला कोई भी tool tool-agnostic checks का लाभ उठाता है।',
      cta: 'Multi-harness समर्थन →',
    },
    showcase: {
      eyebrow: 'स्कोर दिखाएँ',
      title: 'README brand बैज',
      lede: '112×20 capsule बैज shield row के लिए। CI regenerate करती है, या static badge-lN.svg pin करें। Markdown, HTML, iframe, JSX embeds copy करें।',
      gallery: 'गैलरी',
      embeds: 'एम्बेड snippets',
      cardAlt: 'Harness Score L4 · स्व-सुधार share card',
    },
    products: {
      eyebrow: 'इस repo में',
      items: [
        {
          title: 'गाइड',
          body: '10 chapters — AI coding agents के लिए harness engineering: feedforward, sensors, guardrails.',
          href: '/hi-IN/guide/what-is-harness-engineering',
        },
        {
          title: 'CLI',
          body: 'harness-score — JSON, markdown, badge output। Zero runtime deps.',
          href: '/hi-IN/guide/measure-and-improve',
        },
        {
          title: 'टीम मोड',
          body: 'किसी फ़ोल्डर की हर रिपॉज़िटरी स्कैन करें और एक रिपोर्ट पाएँ: लेवल, औसत, और सबसे ज़्यादा रिपॉज़िटरी की मदद करने वाले सुधार।',
          href: '/hi-IN/guide/measure-and-improve#team-mode',
        },
        {
          title: 'GitHub Action',
          body: 'हर push पर scan, badge emit, --min-level से नीचे fail।',
          href: 'https://github.com/marketplace/actions/harness-score',
          external: true,
        },
        {
          title: 'एक रिपॉज़िटरी से पूरी कंपनी तक',
          body: 'रिपॉज़िटरी, टीम, monorepo, CI और कंपनी policy, एक ही कमांड से। organization स्कैन और कोडिंग एजेंट के लिए MCP सर्वर 2.0.0 में आ रहे हैं। 2.0 किसी मौजूदा स्कोर को नहीं बदलता।',
          href: '/hi-IN/guide/from-one-repo-to-a-company',
        },
      ],
    },
    guidePath: '/hi-IN/guide/measure-and-improve',
    maturityPath: '/hi-IN/guide/maturity-model',
    multiHarnessPath: '/hi-IN/guide/multi-harness',
    measurePath: '/hi-IN/guide/measure-and-improve',
    measureShowPath: '/hi-IN/guide/measure-and-improve#show-your-maturity',
    measureEmbedPath: '/hi-IN/guide/measure-and-improve#embed-snippets',
    whatIsPath: '/hi-IN/guide/what-is-harness-engineering',
  },
};

export const SUPPORTED_TOOLS = [
  'Claude Code',
  'Cursor / Grok Build',
  'GitHub Copilot',
  'Codex',
  'Cline',
  'Continue',
  'OpenCode',
  'Devin Local',
  'Antigravity',
  'Gemini CLI',
  'JetBrains Junie',
  'Kilo Code',
  'Kiro',
  'Zed',
  'Command Code',
] as const;

const teamSample = `  $ npx harness-score --repos ~/work

  harness-score team · 4 repositories · gate: maturity

  Repository   Level  Score            Tools
  api          L3     88/105 (84%)     Claude Code, Cursor
  web          L2     61/108 (56%)     Cursor
  mobile       L1     22/105 (21%)     -
  infra        L4     108/108 (100%)   Codex

  Levels: L0 0 · L1 1 · L2 1 · L3 1 · L4 1 · average 65%

  Fixes with the widest reach
  HKS-03  fails in 3/4 · Risky operations are gated
  CI-04   fails in 3/4 · Pre-commit checks installed`;

export { teamSample, terminalSample };
