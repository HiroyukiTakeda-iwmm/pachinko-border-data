#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const RATE_KEYS_ORDERED = ['25', '28', '30', '33', '35', '40'];
const CASH_ONLY_ROUNDING_TOLERANCE = 0.15;
const SAFE_SLUG_PATTERN = /^[a-z0-9-]+$/;
const FORBIDDEN_URL_PATTERNS = [
  'vertexaisearch.cloud.google.com',
  'example.com',
  '...',
];

export function collectMachineFiles(machinesDir) {
  if (!fs.existsSync(machinesDir)) return [];
  const entries = [];
  for (const dirent of fs.readdirSync(machinesDir, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const seriesDir = path.join(machinesDir, dirent.name);
    for (const file of fs.readdirSync(seriesDir, { withFileTypes: true })) {
      if (file.isFile() && file.name.endsWith('.json')) {
        entries.push({
          relPath: `${dirent.name}/${file.name}`,
          absPath: path.join(seriesDir, file.name),
        });
      }
    }
  }
  return entries.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export function validateMachineDirectoryLayout(machinesDir) {
  if (!fs.existsSync(machinesDir)) return [];
  const errors = [];
  for (const dirent of fs.readdirSync(machinesDir, { withFileTypes: true })) {
    if (dirent.name === '.DS_Store') continue;
    if (!dirent.isDirectory()) {
      if (dirent.name !== 'index.json') {
        errors.push(`machines/${dirent.name}: machines/ 直下に index.json 以外のファイルは配置できません`);
      }
      continue;
    }
    if (!SAFE_SLUG_PATTERN.test(dirent.name)) {
      errors.push(`machines/${dirent.name}: シリーズディレクトリ名は英小文字・数字・ハイフンのみ使用できます`);
    }
    errors.push(...validateSeriesDirectory(machinesDir, dirent.name));
  }
  return errors;
}

function validateSeriesDirectory(machinesDir, seriesName) {
  const errors = [];
  const seriesDir = path.join(machinesDir, seriesName);
  for (const child of fs.readdirSync(seriesDir, { withFileTypes: true })) {
    if (child.name === '.DS_Store') continue;
    if (child.isDirectory()) {
      errors.push(`machines/${seriesName}/${child.name}: 2階層を超えるディレクトリ配置は禁止です`);
    } else if (!child.isFile() || !child.name.endsWith('.json')) {
      errors.push(`machines/${seriesName}/${child.name}: シリーズ配下には .json ファイルのみ配置できます`);
    }
  }
  return errors;
}

export function validateRatesMonotonicity(rates, label) {
  const errors = [];
  let prevKey = null;
  let prevValue = null;
  for (const key of RATE_KEYS_ORDERED) {
    if (rates[key] === undefined) continue;
    const value = rates[key];
    if (prevValue !== null && value < prevValue) {
      errors.push(
        `${label}: 交換率ボーダーが非単調です (${prevKey}玉=${prevValue} > ${key}玉=${value})`,
      );
    }
    prevKey = key;
    prevValue = value;
  }
  return errors;
}

export function validateRatesCashOnlyCeiling(rates, eqBorder, label) {
  if (typeof eqBorder !== 'number') return [];
  const errors = [];
  for (const key of RATE_KEYS_ORDERED) {
    if (key === '25' || rates[key] === undefined) continue;
    const rateNum = Number(key);
    const theoreticalMax = eqBorder * (rateNum / 25);
    const maxAllowed = theoreticalMax + CASH_ONLY_ROUNDING_TOLERANCE;
    if (rates[key] > maxAllowed + 1e-9) {
      errors.push(
        `${label}: ${key}玉ボーダー(${rates[key]})が全現金理論上限(${theoreticalMax.toFixed(2)}+${CASH_ONLY_ROUNDING_TOLERANCE})を超過しています`,
      );
    }
  }
  return errors;
}

function validateCashOnlyRates(borders, relPath) {
  const { rates, cashOnlyRates } = borders;
  if (!cashOnlyRates) return [];
  const eq = cashOnlyRates['25'] ?? rates['25'];
  const errors = [
    ...validateRatesMonotonicity(cashOnlyRates, `${relPath} borders.cashOnlyRates`),
    ...validateRatesCashOnlyCeiling(cashOnlyRates, eq, `${relPath} borders.cashOnlyRates`),
  ];
  for (const key of RATE_KEYS_ORDERED) {
    const mixed = rates[key];
    const cashOnly = cashOnlyRates[key];
    if (mixed !== undefined && cashOnly !== undefined && cashOnly + 0.05 < mixed) {
      errors.push(
        `${relPath}: 全現金ボーダー(${key}玉=${cashOnly})が持ち玉込みボーダー(${mixed})を下回っています`,
      );
    }
  }
  return errors;
}

function validateProvenanceUrls(refs, relPath) {
  const errors = [];
  for (const ref of refs) {
    if (FORBIDDEN_URL_PATTERNS.some((pattern) => ref.url.includes(pattern))) {
      errors.push(
        `${relPath}: 出典 URL にリダイレクトURLまたは仮URLは使用できません (${ref.url})`,
      );
    }
  }
  return errors;
}

function checkTheoreticalEqualBorder(data, relPath) {
  const prob = data.spec.jackpotProbability;
  const expBalls = data.spec.expectedBallsPerFirstHit;
  const eqBorder = data.borders.rates['25'];
  if (!prob || !expBalls) return [];
  const theoreticalEq = (250 * prob) / expBalls;
  const relDiff = Math.abs(theoreticalEq - eqBorder) / eqBorder;
  if (relDiff <= 0.25) return [];
  return [
    `${relPath}: 等価ボーダー(${eqBorder})と理論概算(${theoreticalEq.toFixed(1)})の乖離が大きいです (${(relDiff * 100).toFixed(0)}%)`,
  ];
}

function validateMachineSemantics(data, relPath, errors, warnings) {
  const eq = data.borders.rates['25'];
  errors.push(...validateRatesMonotonicity(data.borders.rates, `${relPath} borders.rates`));
  errors.push(...validateRatesCashOnlyCeiling(data.borders.rates, eq, `${relPath} borders.rates`));
  errors.push(...validateCashOnlyRates(data.borders, relPath));
  errors.push(...validateProvenanceUrls(data.provenance.refs, relPath));
  warnings.push(...checkTheoreticalEqualBorder(data, relPath));
}

function loadJsonFile(absPath, label, errors) {
  try {
    return JSON.parse(fs.readFileSync(absPath, 'utf8'));
  } catch (err) {
    errors.push(`${label}: JSON パース失敗 (${err.message})`);
    return null;
  }
}

function createSchemaValidators(schemasDir) {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  const indexSchema = JSON.parse(
    fs.readFileSync(path.join(schemasDir, 'index.schema.json'), 'utf8'),
  );
  const machineSchema = JSON.parse(
    fs.readFileSync(path.join(schemasDir, 'machine.schema.json'), 'utf8'),
  );
  return {
    validateIndexSchema: ajv.compile(indexSchema),
    validateMachineSchema: ajv.compile(machineSchema),
  };
}

function validateSingleMachineFile(
  { relPath, absPath },
  validateMachineSchema,
  schemaOnly,
  loadedMachines,
  errors,
  warnings,
) {
  const data = loadJsonFile(absPath, relPath, errors);
  if (!data) return;

  if (!validateMachineSchema(data)) {
    for (const e of validateMachineSchema.errors ?? []) {
      errors.push(`${relPath}: スキーマ違反 ${e.instancePath || '/'} ${e.message}`);
    }
    return;
  }

  const expectedFileName = `${data.id}.json`;
  if (path.basename(relPath) !== expectedFileName) {
    errors.push(
      `${relPath}: ファイル名が id (${data.id}) と一致しません (期待: ${expectedFileName})`,
    );
  }
  if (loadedMachines.has(data.id)) {
    errors.push(`${relPath}: 重複した id (${data.id})`);
  }
  loadedMachines.set(data.id, { relPath, data });

  if (!schemaOnly) {
    validateMachineSemantics(data, relPath, errors, warnings);
  }
}

function arraysEqual(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function validateIndexEntryMatchesMachine(entry, loaded, errors) {
  const m = loaded.data;
  const scalarChecks = [
    ['file', entry.file, loaded.relPath],
    ['name', entry.name, m.name],
    ['shortName', entry.shortName, m.shortName],
    ['maker', entry.maker, m.maker],
    ['format', entry.format, m.format],
    ['category', entry.category, m.category],
    ['hasLuckyTrigger', entry.hasLuckyTrigger, m.spec.hasLuckyTrigger],
    ['jackpotProbability', entry.jackpotProbability, m.spec.jackpotProbability],
    ['equalBorder', entry.equalBorder, m.borders.rates['25']],
    ['version', entry.version, m.version],
    ['lastUpdated', entry.lastUpdated, m.lastUpdated],
  ];
  for (const [field, indexVal, machineVal] of scalarChecks) {
    if (indexVal !== machineVal) {
      errors.push(
        `machines/index.json: ${entry.id} の ${field} (${indexVal}) が本体 (${machineVal}) と不一致`,
      );
    }
  }
  if (!arraysEqual(entry.tags ?? [], m.tags ?? [])) {
    errors.push(`machines/index.json: ${entry.id} の tags が本体と不一致`);
  }
  if (!arraysEqual(entry.aliases ?? [], m.aliases ?? [])) {
    errors.push(`machines/index.json: ${entry.id} の aliases が本体と不一致`);
  }
}

function validateIndexFile(
  indexPath,
  machinesDir,
  machineFiles,
  loadedMachines,
  validateIndexSchema,
  errors,
) {
  if (!fs.existsSync(indexPath)) {
    errors.push('machines/index.json が存在しません');
    return;
  }
  const indexData = loadJsonFile(indexPath, 'machines/index.json', errors);
  if (!indexData) return;

  if (!validateIndexSchema(indexData)) {
    for (const e of validateIndexSchema.errors ?? []) {
      errors.push(`machines/index.json: スキーマ違反 ${e.instancePath || '/'} ${e.message}`);
    }
    return;
  }

  const indexIds = new Set();
  const indexFiles = new Set();
  for (const entry of indexData.machines) {
    if (indexIds.has(entry.id)) {
      errors.push(`machines/index.json: 重複 id (${entry.id})`);
    }
    indexIds.add(entry.id);
    indexFiles.add(entry.file);

    const absMachinePath = path.join(machinesDir, entry.file);
    if (!fs.existsSync(absMachinePath) || !fs.statSync(absMachinePath).isFile()) {
      errors.push(`machines/index.json: 参照先ファイルが存在しません (${entry.file})`);
      continue;
    }
    const loaded = loadedMachines.get(entry.id);
    if (loaded) {
      validateIndexEntryMatchesMachine(entry, loaded, errors);
    }
  }

  for (const { relPath } of machineFiles) {
    if (!indexFiles.has(relPath)) {
      errors.push(`${relPath}: machines/index.json に未登録です`);
    }
  }
}

export function validateRepository(rootDir = ROOT_DIR, options = {}) {
  const { schemaOnly = false, indexOnly = false } = options;
  const errors = [];
  const warnings = [];

  const schemasDir = path.join(rootDir, 'schemas');
  const machinesDir = path.join(rootDir, 'machines');
  const indexPath = path.join(machinesDir, 'index.json');
  const { validateIndexSchema, validateMachineSchema } = createSchemaValidators(schemasDir);

  const machineFiles = collectMachineFiles(machinesDir);
  const loadedMachines = new Map();

  if (!indexOnly) {
    errors.push(...validateMachineDirectoryLayout(machinesDir));
    for (const entry of machineFiles) {
      validateSingleMachineFile(
        entry,
        validateMachineSchema,
        schemaOnly,
        loadedMachines,
        errors,
        warnings,
      );
    }
  }

  if (!schemaOnly) {
    validateIndexFile(
      indexPath,
      machinesDir,
      machineFiles,
      loadedMachines,
      validateIndexSchema,
      errors,
    );
  }

  return {
    machineCount: machineFiles.length,
    errors,
    warnings,
    ok: errors.length === 0,
  };
}

if (process.argv[1] === __filename) {
  const args = new Set(process.argv.slice(2));
  const result = validateRepository(ROOT_DIR, {
    schemaOnly: args.has('--schema-only'),
    indexOnly: args.has('--index-only'),
  });

  for (const w of result.warnings) {
    console.warn(`WARN: ${w}`);
  }
  for (const e of result.errors) {
    console.error(`ERROR: ${e}`);
  }

  console.log(
    `検証結果: ${result.machineCount} 機種 / エラー ${result.errors.length} 件 / 警告 ${result.warnings.length} 件`,
  );
  process.exit(result.ok ? 0 : 1);
}
