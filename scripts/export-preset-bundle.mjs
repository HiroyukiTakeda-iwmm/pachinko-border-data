#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectMachineFiles } from './validate.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * iOS アプリ同梱用のオフラインフォールバックバンドル (PresetMachines.json) を生成する。
 */
export function buildPresetBundle(rootDir = ROOT_DIR) {
  const machinesDir = path.join(rootDir, 'machines');
  const indexPath = path.join(machinesDir, 'index.json');
  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const files = collectMachineFiles(machinesDir);
  const machines = files.map(({ absPath }) => JSON.parse(fs.readFileSync(absPath, 'utf8')));
  machines.sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: 1,
    version: index.version,
    updatedAt: index.updatedAt,
    machines,
  };
}

if (process.argv[1] === __filename) {
  const customOut = process.argv[2];
  const defaultOut = path.resolve(
    ROOT_DIR,
    '../pachi-kaiten-ios/KaitenChecker/Resources/PresetMachines.json',
  );
  const outPath = customOut ? path.resolve(process.cwd(), customOut) : defaultOut;
  const bundle = buildPresetBundle(ROOT_DIR);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(bundle, null, 2)}\n`, 'utf8');
  console.log(`PresetMachines.json を出力しました: ${outPath} (${bundle.machines.length} 機種)`);
}
