#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectMachineFiles } from './validate.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export function buildIndex(rootDir = ROOT_DIR, version = '1.0.0') {
  const machinesDir = path.join(rootDir, 'machines');
  const files = collectMachineFiles(machinesDir);
  const entries = files.map(({ relPath, absPath }) => {
    const m = JSON.parse(fs.readFileSync(absPath, 'utf8'));
    return {
      id: m.id,
      name: m.name,
      shortName: m.shortName,
      maker: m.maker,
      format: m.format,
      category: m.category,
      hasLuckyTrigger: m.spec.hasLuckyTrigger,
      jackpotProbability: m.spec.jackpotProbability,
      equalBorder: m.borders.rates['25'],
      file: relPath,
      tags: m.tags ?? [],
      aliases: m.aliases ?? [],
      version: m.version,
      lastUpdated: m.lastUpdated,
    };
  });

  entries.sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: 1,
    version,
    updatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    machines: entries,
  };
}

export function isIndexInSync(rootDir = ROOT_DIR, version = '1.0.0') {
  const indexPath = path.join(rootDir, 'machines', 'index.json');
  if (!fs.existsSync(indexPath)) return false;
  const current = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const expected = buildIndex(rootDir, version);
  const normalize = (obj) => JSON.stringify({ ...obj, updatedAt: '' });
  return normalize(current) === normalize(expected);
}

if (process.argv[1] === __filename) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  const checkMode = process.argv.includes('--check');
  if (checkMode) {
    if (!isIndexInSync(ROOT_DIR, pkg.version)) {
      console.error('ERROR: machines/index.json が最新ではありません。npm run sync:index を実行してください。');
      process.exit(1);
    }
    console.log('OK: machines/index.json は同期済みです');
    process.exit(0);
  }

  const index = buildIndex(ROOT_DIR, pkg.version);
  const outPath = path.join(ROOT_DIR, 'machines', 'index.json');
  fs.writeFileSync(outPath, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  console.log(`machines/index.json を更新しました (${index.machines.length} 機種, v${index.version})`);
}
