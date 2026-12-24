import type { Report } from '../types.js';
import { reportScopeIsComplete } from '../verdict.js';

const W = 1200;
const H = 630;
const FONT = 'Verdana,Geneva,DejaVu Sans,sans-serif';
const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';

/** Escape text for use inside SVG element content. */
function esc(text: string): string {
  return (
    text
      // biome-ignore lint/suspicious/noControlCharactersInRegex: strip characters that are invalid in XML
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  );
}

/** Rough rendered width in em: wide (CJK, fullwidth, emoji) characters are 1em, uppercase 0.82em, the rest 0.66em in bold. */
function widthEm(text: string): number {
  let w = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    w += cp >= 0x1100 ? 1 : /[WMmw@]/.test(ch) ? 1 : /[A-Z]/.test(ch) ? 0.82 : 0.66;
  }
  return w;
}

/** Title that always fits the left column (x 90 to the divider at 470, with a margin): shrink first, then truncate. */
function fitTitle(text: string): { text: string; size: number } {
  const room = 335;
  let out = text;
  let size = 34;
  while (size > 22 && widthEm(out) * size > room) size -= 2;
  while (out.length > 1 && widthEm(out) * size > room) out = `${[...out].slice(0, -2).join('')}…`;
  return { text: out, size };
}

function clamp(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Social share card (1200×630, the Open Graph size). Pure SVG, no scripts, no external
 * assets. Colors adapt to light and dark mode through `prefers-color-scheme`, which
 * browsers and GitHub honor for SVG loaded through <img>.
 */
export function renderCard(report: Report, options: { name?: string } = {}): string {
  const complete = reportScopeIsComplete(report, 'maturity');
  const level = complete ? `L${report.level.index}` : '?';
  const levelName = complete ? report.level.name : 'incomplete scan';
  const percent = complete ? Math.round(report.score.percent) : 0;
  const title = options.name ?? 'Harness Score';
  const fit = fitTitle(title);
  const label = complete ? `${level} ${levelName}, ${percent}%` : 'incomplete';

  const rows = report.dimensions
    .map((d, i) => {
      const y = 190 + i * 54;
      const pct = d.applicable ? Math.max(0, Math.min(100, d.percent)) : 0;
      const w = Math.round((pct / 100) * 300);
      const value = d.applicable ? `${pct}%` : 'n/a';
      return `<text x="520" y="${y + 14}" class="dim ink">${esc(clamp(d.title, 24))}</text>
  <rect x="760" y="${y}" width="300" height="14" rx="7" class="track"/>
  ${w > 0 ? `<rect x="760" y="${y}" width="${Math.max(w, 14)}" height="14" rx="7" class="fill"/>` : ''}
  <text x="1110" y="${y + 13}" text-anchor="end" class="val mute">${value}</text>`;
    })
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}: harness maturity ${esc(label)}">
  <title>${esc(title)}: harness maturity ${esc(label)}</title>
  <style>
    .bg{fill:#f6faf8}.card{fill:#fff;stroke:#d5e3dc}.ink{fill:#10202a}.mute{fill:#52665f}
    .track{fill:#e3ede8}.fill{fill:#16a877}.big{fill:#0e8f64}.chip{fill:#e3f6ee}
    @media (prefers-color-scheme: dark){
      .bg{fill:#0b141b}.card{fill:#14232f;stroke:#25394a}.ink{fill:#e9f2ee}.mute{fill:#93a9a1}
      .track{fill:#223646}.fill{fill:#3ce3a3}.big{fill:#3ce3a3}.chip{fill:#173a30}
    }
    text{font-family:${FONT}}
    .t{font-size:34px;font-weight:700}.sub{font-size:20px}.dim{font-size:20px}.val{font-size:16px}
    .lvl{font-size:190px;font-weight:700}.nm{font-size:30px;font-weight:700}.cmd{font-family:${MONO};font-size:22px}
  </style>
  <rect class="bg" width="${W}" height="${H}"/>
  <rect class="card" x="40" y="40" width="${W - 80}" height="${H - 80}" rx="28" stroke-width="2"/>
  <text x="90" y="110" class="t ink" style="font-size:${fit.size}px">${esc(fit.text)}</text>
  <text x="90" y="146" class="sub mute">AI-harness maturity</text>
  <text x="90" y="350" class="lvl big">${level}</text>
  <text x="94" y="410" class="nm ink">${esc(clamp(levelName, 22))}</text>
  <text x="94" y="448" class="sub mute">${complete ? `${percent}% of ${report.score.max} points` : 'scan did not finish'}</text>
  <rect x="469" y="90" width="2" height="450" class="track"/>
  ${rows}
  <rect x="90" y="490" width="330" height="44" rx="10" class="chip"/>
  <text x="108" y="519" class="cmd ink">npx harness-score</text>
  <text x="1110" y="110" text-anchor="end" class="sub mute">paladini/harness-score</text>
</svg>
`;
}
