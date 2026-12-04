import { ISSUE_INFO, type IssueCode } from '../../../src/index';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Colour the CLI's plain text report the way a terminal would. */
export function highlightTerminal(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const e = esc(line);
      const head = /^(.+) \((\d+)\)  ([a-z-]+)$/.exec(line);
      if (head && head[3]! in ISSUE_INFO) {
        const sev = ISSUE_INFO[head[3] as IssueCode].severity;
        return `<span class="${sev === 'error' ? 't-red' : 't-amber'} t-b">${esc(head[1]!)} (${head[2]})</span>  <span class="t-dim">${head[3]}</span>`;
      }
      if (line.startsWith('✖')) return e.replace(/(✖ \d+ failing)/, '<span class="t-red">$1</span>').replace(/(▲ \d+ warning)/, '<span class="t-amber">$1</span>').replace(/(✔ \d+ passing)/, '<span class="t-green">$1</span>');
      if (/^\s+(expected|actual|why)/.test(line)) return e.replace(/^(\s+)(expected|actual\s*|why\s*)/, '$1<span class="t-dim">$2</span>');
      if (/^\s+→/.test(line) || line.startsWith('Target:')) return `<span class="t-dim">${e}</span>`;
      if (line.startsWith('SEO Migration Lab')) return `<span class="t-b">${e}</span>`;
      if (line.startsWith('Migration check failed')) return `<span class="t-red">${e}</span>`;
      if (line.startsWith('Migration check passed')) return `<span class="t-green">${e}</span>`;
      return e;
    })
    .join('\n');
}
