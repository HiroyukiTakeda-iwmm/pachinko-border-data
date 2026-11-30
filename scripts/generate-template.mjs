#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key.startsWith('--')) {
      result[key.slice(2)] = argv[i + 1];
      i++;
    }
  }
  return result;
}

const args = parseArgs(process.argv.slice(2));
const { id, name, shortName, maker, format = 'P', category = 'middle', dir } = args;

if (!id || !name || !dir) {
  console.error(
    '使い方: node scripts/generate-template.mjs --id <id> --name "<機種名>" --dir <series> [--shortName "<短縮名>"] [--maker "<メーカー>"] [--format P|e] [--category max_lt|middle|light_middle|amadeji|other]',
  );
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const template = {
  schemaVersion: 1,
  id,
  name,
  shortName: shortName || name,
  maker: maker || '要記入',
  format,
  category,
  releaseDate: today,
  spec: {
    jackpotProbability: 319.7,
    rushEntryRate: null,
    rushContinuationRate: null,
    hasLuckyTrigger: false,
    standardPayoutPerRound: null,
    expectedBallsPerFirstHit: null,
    typicalSpinsPerHour: 200,
    rushSpeedBallsPerHour: null,
  },
  borders: {
    unit: 'per_250_balls',
    basis: 'mixed_session_10h',
    conditionNote: '4円パチンコ・打ち出し250玉あたり・電サポ増減なし・出玉増減なし',
    rates: {
      '25': 17.0,
      '28': 17.8,
      '30': 18.3,
      '33': 19.0,
      '35': 19.5,
      '40': 20.5,
    },
  },
  tags: [],
  notes: '',
  provenance: {
    refs: [
      {
        url: 'https://chonborista.com/...',
        siteName: '要記入',
        retrievedAt: today,
        covers: ['spec', 'borders.rates'],
      },
    ],
  },
  author: 'iwmm',
  version: '1.0.0',
  lastUpdated: today,
};

const outDir = path.join(ROOT_DIR, 'machines', dir);
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, `${id}.json`);
if (fs.existsSync(outPath)) {
  console.error(`すでにファイルが存在します: ${outPath}`);
  process.exit(1);
}
fs.writeFileSync(outPath, `${JSON.stringify(template, null, 2)}\n`, 'utf8');
console.log(`テンプレートを生成しました: ${outPath}`);
