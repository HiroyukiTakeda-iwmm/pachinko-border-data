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

export function validateRepository(rootDir = ROOT_DIR, options = {}) {
  const { schemaOnly = false, indexOnly = false } = options;
  const errors = [];
  const warnings = [];

  const schemasDir = path.join(rootDir, 'schemas');
  const machinesDir = path.join(rootDir, 'machines');
  const indexPath = path.join(machinesDir, 'index.json');

  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);

  const indexSchema = JSON.parse(
    fs.readFileSync(path.join(schemasDir, 'index.schema.json'), 'utf8'),
  );
  const machineSchema = JSON.parse(
    fs.readFileSync(path.join(schemasDir, 'machine.schema.json'), 'utf8'),
  );
  const validateIndexSchema = ajv.compile(indexSchema);
  const validateMachineSchema = ajv.compile(machineSchema);

  const machineFiles = collectMachineFiles(machinesDir);
  const loadedMachines = new Map();

  if (!indexOnly) {
    for (const { relPath, absPath } of machineFiles) {
      let data;
      try {
        data = JSON.parse(fs.readFileSync(absPath, 'utf8'));
      } catch (err) {
        errors.push(`${relPath}: JSON パース失敗 (${err.message})`);
        continue;
      }

      if (!validateMachineSchema(data)) {
        for (const e of validateMachineSchema.errors ?? []) {
          errors.push(`${relPath}: スキーマ違反 ${e.instancePath || '/'} ${e.message}`);
        }
        continue;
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
        errors.push(...validateRatesMonotonicity(data.borders.rates, `${relPath} borders.rates`));
        if (data.borders.cashOnlyRates) {
          errors.push(
            ...validateRatesMonotonicity(
              data.borders.cashOnlyRates,
              `${relPath} borders.cashOnlyRates`,
            ),
          );
          for (const key of RATE_KEYS_ORDERED) {
            const mixed = data.borders.rates[key];
            const cashOnly = data.borders.cashOnlyRates[key];
            if (mixed !== undefined && cashOnly !== undefined && cashOnly + 0.05 < mixed) {
              errors.push(
                `${relPath}: 全現金ボーダー(${key}玉=${cashOnly})が持ち玉込みボーダー(${mixed})を下回っています`,
              );
            }
          }
        }

        // 理論等価ボーダーとの大幅乖離を警告
        const prob = data.spec.jackpotProbability;
        const expBalls = data.spec.expectedBallsPerFirstHit;
        const eqBorder = data.borders.rates['25'];
        if (prob && expBalls) {
          const theoreticalEq = (250 * prob) / expBalls;
          const relDiff = Math.abs(theoreticalEq - eqBorder) / eqBorder;
          if (relDiff > 0.25) {
            warnings.push(
              `${relPath}: 等価ボーダー(${eqBorder})と理論概算(${theoreticalEq.toFixed(1)})の乖離が大きいです (${(relDiff * 100).toFixed(0)}%)`,
            );
          }
        }

        // 出典 URL のリダイレクト/仮URL拒否
        for (const ref of data.provenance.refs) {
          if (
            ref.url.includes('vertexaisearch.cloud.google.com') ||
            ref.url.includes('example.com')
          ) {
            errors.push(`${relPath}: 出典 URL にリダイレクトURLまたは仮URLは使用できません (${ref.url})`);
          }
        }
      }
    }
  }

  if (!schemaOnly) {
    if (!fs.existsSync(indexPath)) {
      errors.push('machines/index.json が存在しません');
    } else {
      let indexData;
      try {
        indexData = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
      } catch (err) {
        errors.push(`machines/index.json: JSON パース失敗 (${err.message})`);
      }

      if (indexData) {
        if (!validateIndexSchema(indexData)) {
          for (const e of validateIndexSchema.errors ?? []) {
            errors.push(`machines/index.json: スキーマ違反 ${e.instancePath || '/'} ${e.message}`);
          }
        } else {
          const indexIds = new Set();
          const indexFiles = new Set();
          for (const entry of indexData.machines) {
            if (indexIds.has(entry.id)) {
              errors.push(`machines/index.json: 重複 id (${entry.id})`);
            }
            indexIds.add(entry.id);
            indexFiles.add(entry.file);

            const absMachinePath = path.join(machinesDir, entry.file);
            if (!fs.existsSync(absMachinePath)) {
              errors.push(`machines/index.json: 参照先ファイルが存在しません (${entry.file})`);
              continue;
            }
            const loaded = loadedMachines.get(entry.id);
            if (loaded) {
              const m = loaded.data;
              if (loaded.relPath !== entry.file) {
                errors.push(`machines/index.json: ${entry.id} の file が不一致 (${entry.file} vs ${loaded.relPath})`);
              }
              if (m.name !== entry.name) {
                errors.push(`machines/index.json: ${entry.id} の name が不一致`);
              }
              if (m.shortName !== entry.shortName) {
                errors.push(`machines/index.json: ${entry.id} の shortName が不一致`);
              }
              if (m.borders.rates['25'] !== entry.equalBorder) {
                errors.push(
                  `machines/index.json: ${entry.id} の equalBorder (${entry.equalBorder}) が borders.rates["25"] (${m.borders.rates['25']}) と不一致`,
                );
              }
              if (m.spec.jackpotProbability !== entry.jackpotProbability) {
                errors.push(`machines/index.json: ${entry.id} の jackpotProbability が不一致`);
              }
              if (m.lastUpdated !== entry.lastUpdated) {
                errors.push(`machines/index.json: ${entry.id} の lastUpdated が不一致`);
              }
            }
          }

          for (const { relPath } of machineFiles) {
            if (!indexFiles.has(relPath)) {
              errors.push(`${relPath}: machines/index.json に未登録です`);
            }
          }
        }
      }
    }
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
