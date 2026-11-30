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

if (process.argv[1] === __filename) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  const index = buildIndex(ROOT_DIR, pkg.version);
  const outPath = path.join(ROOT_DIR, 'machines', 'index.json');
  fs.writeFileSync(outPath, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  console.log(`machines/index.json を更新しました (${index.machines.length} 機種, v${index.version})`);
}
