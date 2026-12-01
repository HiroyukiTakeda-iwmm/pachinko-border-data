import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  validateRatesCashOnlyCeiling,
  validateRatesMonotonicity,
  validateRepository,
} from '../scripts/validate.mjs';
import { validateTemplateArgs } from '../scripts/generate-template.mjs';
import { isIndexInSync } from '../scripts/sync-index.mjs';

function createValidMachine(overrides = {}) {
  const base = {
    schemaVersion: 1,
    id: 'p-sample-ok',
    name: 'Pサンプル',
    shortName: 'サンプル',
    maker: 'テストメーカー',
    format: 'P',
    category: 'middle',
    spec: {
      jackpotProbability: 319.7,
      hasLuckyTrigger: false,
      typicalSpinsPerHour: 200,
    },
    borders: {
      unit: 'per_250_balls',
      basis: 'mixed_session_10h',
      conditionNote: 'テスト',
      rates: { '25': 17.0, '28': 17.8, '30': 18.3, '33': 19.0, '40': 20.5 },
    },
    tags: ['ミドル', '319'],
    aliases: ['さんぷる', 'サンプル'],
    provenance: {
      refs: [
        {
          url: 'https://p-town.dmm.com/machines/9999',
          siteName: 'DMMぱちタウン',
          retrievedAt: '2026-11-30',
          covers: ['borders.rates'],
        },
      ],
    },
    author: 'test',
    version: '1.0.0',
    lastUpdated: '2026-11-30',
  };
  return {
    ...base,
    ...overrides,
    spec: { ...base.spec, ...(overrides.spec ?? {}) },
    borders: { ...base.borders, ...(overrides.borders ?? {}) },
    provenance: overrides.provenance ?? base.provenance,
  };
}

function createIndexEntry(machine, file = `sample/${machine.id}.json`, overrides = {}) {
  return {
    id: machine.id,
    name: machine.name,
    shortName: machine.shortName,
    maker: machine.maker,
    format: machine.format,
    category: machine.category,
    hasLuckyTrigger: machine.spec.hasLuckyTrigger,
    jackpotProbability: machine.spec.jackpotProbability,
    equalBorder: machine.borders.rates['25'],
    file,
    tags: machine.tags ?? [],
    aliases: machine.aliases ?? [],
    version: machine.version,
    lastUpdated: machine.lastUpdated,
    ...overrides,
  };
}

function withTempRepo(machine, indexEntryOverrides, callback) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbd-test-'));
  try {
    fs.cpSync(path.resolve('schemas'), path.join(tmp, 'schemas'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'machines', 'sample'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'machines', 'sample', `${machine.id}.json`),
      JSON.stringify(machine, null, 2),
    );
    const entry = createIndexEntry(machine, `sample/${machine.id}.json`, indexEntryOverrides);
    fs.writeFileSync(
      path.join(tmp, 'machines', 'index.json'),
      JSON.stringify({
        schemaVersion: 1,
        version: '1.0.0',
        updatedAt: '2026-11-30T00:00:00Z',
        machines: [entry],
      }),
    );
    return callback(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

describe('validateRatesMonotonicity', () => {
  it('単調増加する交換率ボーダーを通過させる', () => {
    const errors = validateRatesMonotonicity(
      { '25': 17.2, '28': 18.0, '30': 18.5, '33': 19.2, '35': 19.6, '40': 20.6 },
      'test',
    );
    expect(errors).toEqual([]);
  });

  it('交換率が下がったのにボーダーが下がった逆転を検出する', () => {
    const errors = validateRatesMonotonicity(
      { '25': 17.2, '28': 18.0, '30': 17.5, '33': 19.2 },
      'test',
    );
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('非単調');
  });
});

describe('validateRatesCashOnlyCeiling', () => {
  it('全現金理論上限+0.15の丸め誤差範囲内を通過させる', () => {
    // 16.2 * (40/25) = 25.92, +0.15 = 26.07 >= 26.0
    const errors = validateRatesCashOnlyCeiling(
      { '25': 16.2, '28': 18.2, '30': 19.5, '33': 21.4, '40': 26.0 },
      16.2,
      'test',
    );
    expect(errors).toEqual([]);
  });

  it('全現金理論上限を大幅に超過するレートを検出する', () => {
    // 17.0 * (28/25) = 19.04, +0.15 = 19.19 < 19.5
    const errors = validateRatesCashOnlyCeiling(
      { '25': 17.0, '28': 19.5 },
      17.0,
      'test',
    );
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('全現金理論上限');
  });
});

describe('validateRepository', () => {
  it('リポジトリ本体がエラー0・警告0で検証通過し index.json が同期済みである', () => {
    const result = validateRepository();
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.machineCount).toBeGreaterThan(0);

    const indexOnlyResult = validateRepository(undefined, { indexOnly: true });
    expect(indexOnlyResult.errors).toEqual([]);
    expect(indexOnlyResult.ok).toBe(true);

    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
    expect(isIndexInSync(path.resolve('.'), pkg.version)).toBe(true);

    const index = JSON.parse(fs.readFileSync(path.resolve('machines/index.json'), 'utf8'));
    expect(index.machines.length).toBe(30);
    for (const entry of index.machines) {
      expect(Array.isArray(entry.aliases)).toBe(true);
      expect(entry.aliases.length).toBeGreaterThan(0);
      expect(entry.aliases.some((alias) => /[ぁ-ん]/.test(alias))).toBe(true);
    }
  });

  it('出典URLに仮ドメインを含むデータを拒否する', () => {
    const badMachine = createValidMachine({
      provenance: {
        refs: [
          {
            url: 'https://example.com/bad',
            siteName: 'テスト',
            retrievedAt: '2026-11-30',
            covers: ['borders.rates'],
          },
        ],
      },
    });
    const result = withTempRepo(badMachine, {}, (tmp) => validateRepository(tmp));
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('仮URL'))).toBe(true);
  });

  it('出典URLに ... を含むテンプレート仮URLを拒否する', () => {
    const badMachine = createValidMachine({
      provenance: {
        refs: [
          {
            url: 'https://chonborista.com/...',
            siteName: 'ちょんぼりすた',
            retrievedAt: '2026-11-30',
            covers: ['borders.rates'],
          },
        ],
      },
    });
    const result = withTempRepo(badMachine, {}, (tmp) => validateRepository(tmp));
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('仮URL'))).toBe(true);
  });

  it('不正日付 2026-99-99 を lastUpdated / retrievedAt / index.json のいずれでも拒否する', () => {
    const badLastUpdated = createValidMachine({ lastUpdated: '2026-99-99' });
    const res1 = withTempRepo(badLastUpdated, { lastUpdated: '2026-11-30' }, (tmp) =>
      validateRepository(tmp),
    );
    expect(res1.ok).toBe(false);
    expect(res1.errors.some((e) => e.includes('/lastUpdated') && e.includes('date'))).toBe(true);

    const badRetrievedAt = createValidMachine({
      provenance: {
        refs: [
          {
            url: 'https://p-town.dmm.com/machines/9999',
            siteName: 'DMMぱちタウン',
            retrievedAt: '2026-99-99',
            covers: ['borders.rates'],
          },
        ],
      },
    });
    const res2 = withTempRepo(badRetrievedAt, {}, (tmp) => validateRepository(tmp));
    expect(res2.ok).toBe(false);
    expect(res2.errors.some((e) => e.includes('retrievedAt') && e.includes('date'))).toBe(true);

    const okMachine = createValidMachine();
    const res3 = withTempRepo(okMachine, { lastUpdated: '2026-99-99' }, (tmp) =>
      validateRepository(tmp),
    );
    expect(res3.ok).toBe(false);
    expect(res3.errors.some((e) => e.includes('machines/index.json') && e.includes('date'))).toBe(
      true,
    );
  });

  it('borders.rates が全現金理論上限を大幅に超過するデータを拒否する', () => {
    const badMachine = createValidMachine({
      borders: {
        rates: { '25': 17.0, '28': 19.5, '30': 21.0 },
      },
    });
    const result = withTempRepo(badMachine, {}, (tmp) => validateRepository(tmp));
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('全現金理論上限'))).toBe(true);
  });

  it('borders.rates の単調性違反をリポジトリ検証で拒否する', () => {
    const badMachine = createValidMachine({
      borders: {
        rates: { '25': 17.0, '28': 18.0, '30': 17.6, '33': 19.0 },
      },
    });
    const result = withTempRepo(badMachine, {}, (tmp) => validateRepository(tmp));
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('非単調'))).toBe(true);
  });

  it('index.json の maker / format / category / hasLuckyTrigger / tags / aliases / version 不一致をすべて検出する', () => {
    const machine = createValidMachine();
    const result = withTempRepo(
      machine,
      {
        maker: '別メーカー',
        format: 'e',
        category: 'max_lt',
        hasLuckyTrigger: true,
        tags: ['別タグ'],
        aliases: ['べつよみ'],
        version: '9.9.9',
      },
      (tmp) => validateRepository(tmp),
    );
    expect(result.ok).toBe(false);
    for (const field of ['maker', 'format', 'category', 'hasLuckyTrigger', 'tags', 'aliases', 'version']) {
      expect(result.errors.some((e) => e.includes(`の ${field}`))).toBe(true);
    }
  });

  it('aliases に重複項目を含むデータをスキーマ検証で拒否する', () => {
    const badMachine = createValidMachine({
      aliases: ['ほくと', 'ほくと'],
    });
    const result = withTempRepo(badMachine, {}, (tmp) => validateRepository(tmp));
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('/aliases'))).toBe(true);
  });

  it('machines/ 直下の不正ファイルおよび2階層超の不正配置を検知する', () => {
    const machine = createValidMachine();
    const result = withTempRepo(machine, {}, (tmp) => {
      fs.writeFileSync(path.join(tmp, 'machines', 'stray.json'), '{}');
      fs.mkdirSync(path.join(tmp, 'machines', 'sample', 'nested'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'machines', 'sample', 'nested', 'deep.json'), '{}');
      return validateRepository(tmp);
    });
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('stray.json'))).toBe(true);
    expect(result.errors.some((e) => e.includes('2階層を超える'))).toBe(true);
  });

  it('--index-only でも参照先ファイルの欠落を検知する', () => {
    const machine = createValidMachine();
    const result = withTempRepo(machine, { file: 'sample/missing.json' }, (tmp) =>
      validateRepository(tmp, { indexOnly: true }),
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('参照先ファイルが存在しません'))).toBe(true);
  });
});

describe('validateTemplateArgs', () => {
  it('正規スラッグの --id と --dir を通過させる', () => {
    expect(
      validateTemplateArgs({ id: 'e-sample-1', name: 'eサンプル', dir: 'sample' }),
    ).toBeNull();
  });

  it('パストラバーサルや不正文字を含む --id / --dir を拒否する', () => {
    expect(
      validateTemplateArgs({ id: '../evil', name: '悪意', dir: 'sample' }),
    ).toContain('--id');
    expect(
      validateTemplateArgs({ id: 'e-sample-1', name: '悪意', dir: '../outside' }),
    ).toContain('--dir');
    expect(
      validateTemplateArgs({ id: 'e-sample-1', name: '悪意', dir: 'a/b' }),
    ).toContain('--dir');
  });
});
