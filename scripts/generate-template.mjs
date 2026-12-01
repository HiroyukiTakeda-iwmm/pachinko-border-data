#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const SAFE_SLUG_PATTERN = /^[a-z0-9-]+$/;
const ALLOWED_FORMATS = new Set(['P', 'e']);
const ALLOWED_CATEGORIES = new Set(['max_lt', 'middle', 'light_middle', 'amadeji', 'other']);

export function parseArgs(argv) {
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

export function validateTemplateArgs(args) {
  const { id, name, dir, format = 'P', category = 'middle' } = args;
  if (!id || !name || !dir) {
    return '使い方: node scripts/generate-template.mjs --id <id> --name "<機種名>" --dir <series> [--shortName "<短縮名>"] [--maker "<メーカー>"] [--format P|e] [--category max_lt|middle|light_middle|amadeji|other]';
  }
  if (!SAFE_SLUG_PATTERN.test(id)) {
    return `不正な --id です (^[a-z0-9-]+$ のみ許可): ${id}`;
  }
  if (!SAFE_SLUG_PATTERN.test(dir)) {
    return `不正な --dir です (^[a-z0-9-]+$ のみ許可): ${dir}`;
  }
  if (!ALLOWED_FORMATS.has(format)) {
    return `不正な --format です (P または e): ${format}`;
  }
  if (!ALLOWED_CATEGORIES.has(category)) {
    return `不正な --category です: ${category}`;
  }
  return null;
}

if (process.argv[1] === __filename) {
  const args = parseArgs(process.argv.slice(2));
  const validationError = validateTemplateArgs(args);
  if (validationError) {
    console.error(validationError);
    process.exit(1);
  }

  const { id, name, shortName, maker, format = 'P', category = 'middle', dir } = args;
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
    aliases: [],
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

  const machinesRoot = path.resolve(ROOT_DIR, 'machines');
  const outDir = path.resolve(machinesRoot, dir);
  const outPath = path.resolve(outDir, `${id}.json`);
  if (!outPath.startsWith(`${machinesRoot}${path.sep}`)) {
    console.error(`出力先パスが machines/ 配下から逸脱しています: ${outPath}`);
    process.exit(1);
  }

  fs.mkdirSync(outDir, { recursive: true });
  if (fs.existsSync(outPath)) {
    console.error(`すでにファイルが存在します: ${outPath}`);
    process.exit(1);
  }
  fs.writeFileSync(outPath, `${JSON.stringify(template, null, 2)}\n`, 'utf8');
  console.log(`テンプレートを生成しました: ${outPath}`);
}
