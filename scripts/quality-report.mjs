#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectMachineFiles } from './validate.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const files = collectMachineFiles(path.join(ROOT_DIR, 'machines'));
const byCategory = {};
const byFormat = { P: 0, e: 0 };
let withFullRates = 0;
let withProvenanceUrl = 0;
let withExpectedBalls = 0;

for (const { absPath } of files) {
  const m = JSON.parse(fs.readFileSync(absPath, 'utf8'));
  byCategory[m.category] = (byCategory[m.category] ?? 0) + 1;
  byFormat[m.format] = (byFormat[m.format] ?? 0) + 1;
  const keys = Object.keys(m.borders?.rates ?? {});
  if (['25', '28', '30', '33', '40'].every((k) => keys.includes(k))) {
    withFullRates += 1;
  }
  if ((m.provenance?.refs ?? []).some((r) => typeof r.url === 'string' && r.url.startsWith('https://'))) {
    withProvenanceUrl += 1;
  }
  if (typeof m.spec?.expectedBallsPerFirstHit === 'number') {
    withExpectedBalls += 1;
  }
}

const report = {
  totalMachines: files.length,
  byFormat,
  byCategory,
  withFullRates,
  withProvenanceUrl,
  withExpectedBalls,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`収録機種数: ${report.totalMachines} 台 (P機: ${byFormat.P} / スマパチe機: ${byFormat.e})`);
  console.log(`カテゴリ内訳: ${JSON.stringify(byCategory)}`);
  console.log(`主要5交換率(25/28/30/33/40玉)充足: ${withFullRates}/${files.length}`);
  console.log(`出典HTTPS URL充足: ${withProvenanceUrl}/${files.length}`);
  console.log(`期待獲得玉数充足: ${withExpectedBalls}/${files.length}`);
}
