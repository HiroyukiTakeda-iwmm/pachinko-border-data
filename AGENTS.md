# AGENTS.md — pachinko-border-data

パチンコ回転数カウンター（`pachi-kaiten-ios`）向け機種ボーダーマスタリポジトリ。

## 現在地（最初に読む）

- スキーマ: `schemas/machine.schema.json` / `schemas/index.schema.json`（`schemaVersion: 1`）
- 収録データ: `machines/{series}/{id}.json` + `machines/index.json`
- 配信 URL: `https://raw.githubusercontent.com/HiroyukiTakeda-iwmm/pachinko-border-data/main/machines/`

## 必須ルール

1. **推測で数値を埋めない**: ボーダー・確率・RUSH 性能は必ず一次情報サイトから確認し、`provenance.refs[]` に実ページの HTTPS URL（リダイレクトURL禁止）と取得日（`YYYY-MM-DD`）を記入する。未確認の任意フィールドは `null` にする。
2. **交換率ボーダー単調増加**: `rates["25"] <= ["28"] <= ["30"] <= ["33"] <= ["35"] <= ["40"]` を常に満たす。
3. **変更後の必須検証**:
   ```bash
   npm run sync:index
   npm run validate
   npm test
   npm run quality
   ```
4. iOS アプリの同梱フォールバックを更新するときは `npm run export:preset` を実行する。
