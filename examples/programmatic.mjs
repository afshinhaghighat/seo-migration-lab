// Run a migration check from code and print a Markdown report.
// node examples/programmatic.mjs   (after `npm run build`)
import { createFixtureTransport, formatMarkdownReport, runMigrationCheck } from '../dist/index.js';
import { loadFixture } from '../dist/node.js';

const fixture = await loadFixture(new URL('../fixtures/acme-outdoors', import.meta.url).pathname, {
  scenario: 'initial',
});

const report = await runMigrationCheck(fixture.inventory, {
  base: fixture.manifest.origin,
  transport: createFixtureTransport(fixture.site),
  checkLinks: true,
  onResult: (r, done, total) => console.error(`[${done}/${total}] ${r.status.padEnd(4)} ${r.entry.old}`),
});

console.log(formatMarkdownReport(report));
console.log(`Loops found: ${report.graph.cycles.map((c) => c.join(' → ')).join('; ') || 'none'}`);
