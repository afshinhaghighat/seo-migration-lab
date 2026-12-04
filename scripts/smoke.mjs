#!/usr/bin/env node
// Smoke test for the built package: runs the real CLI binary and imports the public entry points.
import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist', 'cli.js');
const fixture = join(root, 'fixtures', 'acme-outdoors');

function run(...args) {
  try {
    return { code: 0, out: execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8', stdio: 'pipe' }) };
  } catch (err) {
    return { code: err.status, out: String(err.stdout) + String(err.stderr) };
  }
}

const initial = run('check', '--fixture', fixture, '--scenario', 'initial');
assert.equal(initial.code, 1, 'initial scenario should exit 1');
assert.match(initial.out, /Redirect loop \(1\)/);

const repaired = run('check', '--fixture', fixture, '--scenario', 'repaired', '--check-links');
assert.equal(repaired.code, 0, 'repaired scenario should exit 0');

assert.equal(run('check').code, 2, 'usage error should exit 2');

const lib = await import(join(root, 'dist', 'index.js'));
const node = await import(join(root, 'dist', 'node.js'));
assert.equal(typeof lib.runMigrationCheck, 'function');
assert.equal(typeof node.loadFixture, 'function');

console.log('smoke: ok (initial exits 1, repaired exits 0, usage exits 2, entry points import)');
