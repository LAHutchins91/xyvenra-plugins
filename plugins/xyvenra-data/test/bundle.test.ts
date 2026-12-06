import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
// @ts-expect-error plain ESM build script without type declarations
import { bundle } from '../scripts/bundle.mjs';

const root = resolve(import.meta.dirname, '..');

test('committed dist/server.mjs matches a fresh bundle of src/', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'xyv-bundle-'));
  try {
    const out = await bundle(join(dir, 'server.mjs'));
    assert.ok((await readFile(out)).equals(await readFile(join(root, 'dist', 'server.mjs'))), 'Run npm run bundle and commit dist/server.mjs.');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
