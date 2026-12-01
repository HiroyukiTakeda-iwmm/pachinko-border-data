# pachinko-border-data

パチンコ回転数カウンター（KaitenChecker / `pachi-kaiten-ios`）が実行時に参照する、パチンコ機種の**交換率別ボーダー回転数・基礎スペック**データリポジトリです。

`slot-analyzer-data` と同じ GitHub Raw 配信アーキテクチャを採用し、全機種に一次情報ページの出典 URL（`provenance.refs[].url`）と取得日（`retrievedAt`）を必須としています。

## 収録状況（`npm run quality` 実測）

- **収録機種数**: 30 台（P機: 14 / スマパチ e機: 16）
- **カテゴリ内訳**: LT・MAX 12台 / ミドル 6台 / ライトミドル 4台 / 甘デジ 8台
- **主要5交換率（25/28/30/33/40玉）充足**: 29 / 30（`e-enen-2-shinra` は一次出典 DMMぱちタウンに 40玉未掲載のため 25/28/30/33玉のみ収録）
- **出典 HTTPS URL 充足**: 30 / 30（100%）
- **期待獲得玉数充足**: 3 / 30

## アプリ側からの配信 URL

- インデックス: `https://raw.githubusercontent.com/HiroyukiTakeda-iwmm/pachinko-border-data/main/machines/index.json`
- 各機種データ: `https://raw.githubusercontent.com/HiroyukiTakeda-iwmm/pachinko-border-data/main/machines/{entry.file}`

## 交換率キー仕様

循環小数による表記揺れを防ぐため、キーは **100円あたりの交換玉数** で統一しています（単位は 250玉＝4円パチンコ 1,000円あたりの回転数）。

| キー | 4円パチンコ換金率 | 備考 |
|---|---|---|
| `"25"` | 4.00円（等価） | **必須** |
| `"28"` | 3.57円 | 28玉交換 |
| `"30"` | 3.33円 | 30玉交換 |
| `"33"` | 3.03円 | 33玉交換 |
| `"35"` | 2.86円 | 35玉交換 |
| `"40"` | 2.50円 | 40玉交換 |

## コマンド

```bash
npm install
npm run sync:index      # machines/*/*.json から index.json を再生成
npm run sync:index:check # index.json が最新と一致しているか検証（CI 用）
npm run validate        # JSON Schema・交換率単調性・出典URL・index整合チェック
npm test                # Vitest 実行
npm run quality         # 品質・充足率レポート出力
npm run export:preset   # iOS 同梱用 PresetMachines.json を出力
```

## ライセンス

MIT License
