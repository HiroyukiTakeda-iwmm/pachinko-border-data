import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateRatesMonotonicity, validateRepository } from '../scripts/validate.mjs';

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

describe('validateRepository', () => {
  it('リポジトリ本体がエラー0で検証通過する', () => {
    const result = validateRepository();
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.machineCount).toBeGreaterThan(0);
  });

  it('出典URLに仮ドメインを含むデータを拒否する', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbd-test-'));
    try {
      fs.cpSync(path.resolve('schemas'), path.join(tmp, 'schemas'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'machines', 'sample'), { recursive: true });
      const badMachine = {
        schemaVersion: 1,
        id: 'p-sample-bad',
        name: 'Pサンプル',
        shortName: 'サンプル',
        maker: 'テスト',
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
          rates: { '25': 17.0, '28': 17.8 },
        },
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
        author: 'test',
        version: '1.0.0',
        lastUpdated: '2026-11-30',
      };
      fs.writeFileSync(
        path.join(tmp, 'machines', 'sample', 'p-sample-bad.json'),
        JSON.stringify(badMachine, null, 2),
      );
      fs.writeFileSync(
        path.join(tmp, 'machines', 'index.json'),
        JSON.stringify({
          schemaVersion: 1,
          version: '1.0.0',
          updatedAt: '2026-11-30T00:00:00Z',
          machines: [
            {
              id: 'p-sample-bad',
              name: 'Pサンプル',
              shortName: 'サンプル',
              maker: 'テスト',
              format: 'P',
              category: 'middle',
              hasLuckyTrigger: false,
              jackpotProbability: 319.7,
              equalBorder: 17.0,
              file: 'sample/p-sample-bad.json',
              tags: [],
              version: '1.0.0',
              lastUpdated: '2026-11-30',
            },
          ],
        }),
      );
      const result = validateRepository(tmp);
      expect(result.ok).toBe(false);
      expect(result.errors.some((e) => e.includes('仮URL'))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
