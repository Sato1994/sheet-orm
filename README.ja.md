# SheetORM

[![CI](https://github.com/Sato1994/sheet-orm/actions/workflows/ci.yml/badge.svg)](https://github.com/Sato1994/sheet-orm/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/sheet-orm.svg)](https://www.npmjs.com/package/sheet-orm)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-brightgreen)

[English](./README.md) | 日本語

Google Sheets を型安全に扱う、Prisma ライクなクライアントです。

> **Status: early development.** 読み取り専用のクエリ API を実装済みです。書き込み操作は今後のリリースで対応予定です。

## 特徴

- スプレッドシートから TypeScript の型と実行時スキーマメタデータを生成
- 型安全な `findMany` / `findFirst`
- `where` / `orderBy` / `limit` / `offset`
- 公開スプレッドシート向けの APIキー認証
- 非公開スプレッドシート向けのサービスアカウント認証
- `sorm pull` でスプレッドシート ID と Google Sheets URL の両方を受け付け
- 非ASCII・記号・改行を含むヘッダーに対応
- 設定ファイル不要

## 必要なもの

- Node.js 22 以上
- Google Cloud プロジェクトで Google Sheets API を有効化
- 以下のいずれか:
  - 「リンクを知っている全員」を **閲覧者** として共有したスプレッドシートと Google APIキー
  - スプレッドシートへアクセスできるサービスアカウント

## インストール

```bash
pnpm add sheet-orm
```

## クイックスタート: 公開シート + APIキー

サービスアカウントや JSONキーファイルは不要です。スプレッドシートを
**リンクを知っている全員** が **閲覧者** として共有している場合に使えます。

### 1. APIキーを用意する

1. Google Cloud プロジェクトで Google Sheets API を有効化します。
2. APIキーを作成します。
3. APIキーを Google Sheets API に制限します。
4. CLI やサーバー用途では HTTP リファラ制限を設定しないでください。必要なら
   IP 制限を設定するか、ローカル確認ではアプリケーション制限を未設定にします。

スプレッドシートは **リンクを知っている全員** が **閲覧者** になるよう共有します。

### 2. 型を生成する

スプレッドシートの ID は URL から確認できます。

```text
https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
```

`--sheet-id` には生のスプレッドシート ID または Google Sheets URL を渡せます。URL を渡した場合、
CLI が ID を抽出します。

APIキーはシェル履歴やプロセス一覧に残らないよう、`SORM_API_KEY` 環境変数の利用を推奨します。

```bash
export SHEET_ID="<SPREADSHEET_ID>"
export SORM_API_KEY="<API_KEY>"

pnpm exec sorm pull \
  --sheet-id "$SHEET_ID" \
  --output ./generated
```

`--sheet-id` に URL をそのまま渡すこともできます。

```bash
pnpm exec sorm pull \
  --sheet-id "<SPREADSHEET_URL>" \
  --output ./generated
```

`--api-key` で明示的に渡すこともできます。

```bash
pnpm exec sorm pull \
  --sheet-id "<SPREADSHEET_ID_OR_URL>" \
  --api-key "<API_KEY>" \
  --output ./generated
```

`--credentials` と `--api-key` は同時に指定できません。`--credentials` を指定した場合、
`SORM_API_KEY` は無視されます。

`pnpm exec sorm`（単発実行なら `npx --package sheet-orm sorm`）を使うと、このパッケージの CLI が使われます。

出力は `generated/client.ts` に書き込まれます。生成物をコミットしたくない場合は `generated/` を `.gitignore` に追加してください。

### 3. データをクエリする

```ts
import { createClient } from 'sheet-orm'
import { schema } from './generated/client'

const db = createClient(schema, {
  sheetId: process.env.SHEET_ID!,
  apiKey: process.env.SORM_API_KEY!,
})

const activeUsers = await db.users.findMany({
  where: { active: true },
  orderBy: { name: 'asc' },
  limit: 10,
})

const userWithoutEmail = await db.users.findFirst({
  where: { email: null },
})
```

`createClient` の `sheetId` には URL ではなく生のスプレッドシート ID を渡してください。

合成データを使った実行可能なサンプルは [examples/basic](./examples/basic/README.md) にあります。

## 認証方法の比較

| 方法 | スプレッドシートの共有設定 | 準備 | 備考 |
|------|----------------------------|------|------|
| APIキー | リンクを知っている全員（閲覧者） | Google APIキー | 公開シートのみ。読み取り専用 |
| サービスアカウント | サービスアカウントのメールアドレスへ共有（閲覧者） | サービスアカウントの JSONキー | 非公開シートに対応 |

## サービスアカウント認証

スプレッドシートが公開されていない場合はサービスアカウントを使います。

1. Google Cloud プロジェクトを作成します。
2. Google Sheets API を有効化します。
3. サービスアカウントを作成し、JSONキーをダウンロードします。
4. JSONファイルの `client_email` を控えます。
5. スプレッドシートをそのメールアドレスに **閲覧者** として共有します。
6. JSONファイルはリポジトリ外に保管します。

```bash
mkdir -p ~/.config/sheet-orm
# ダウンロードしたキーを保存:
# ~/.config/sheet-orm/service-account.json

export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/sheet-orm/service-account.json"
```

認証情報ファイルを指定して型を生成します。

```bash
pnpm exec sorm pull \
  --sheet-id "<SPREADSHEET_ID_OR_URL>" \
  --credentials "$GOOGLE_APPLICATION_CREDENTIALS" \
  --output ./generated
```

クエリでは `apiKey` の代わりに `credentials` を指定します。

```ts
const db = createClient(schema, {
  sheetId: process.env.SHEET_ID!,
  credentials: process.env.GOOGLE_APPLICATION_CREDENTIALS!,
})
```

ローカルのチェックアウトから実行する場合は、`pnpm exec sorm` の代わりに `pnpm exec tsx bin/sorm.ts` を使ってください。

## ヘッダー構文

1行目にカラムヘッダーを記述します。

| ヘッダー | 生成される型 |
|----------|--------------|
| `name` | 先頭100行から推論 |
| `id:number` | `number` |
| `active:boolean` | `boolean` |
| `note?` | `string \| null` |
| `score:number?` | `number \| null` |

- 型サフィックスがない場合、型は先頭100行から推論されます。null許容かどうかは全行で確認されます。
- `?` を付けると null許容カラムになります。
- `?` のない明示的な型は、空セルが含まれていても非nullとして扱われます。
- ヘッダーは TypeScript の識別子である必要はありません。スペース・括弧・改行を含む名前は引用符付きプロパティ名として出力されます。
- シート名は安全なインターフェース名・プロパティ名に変換されます。
- `AND` と `OR` は予約済みのクエリ演算子名であり、フィルター項目には使えません。

## データをクエリする

生成ファイルには行のインターフェースと、`createClient` が使う実行時スキーママニフェストの両方が含まれます。

```ts
import type { TypedSchemaManifest } from 'sheet-orm'

export interface Users {
  id: number
  name: string
  email: string | null
}

export interface SheetORMSchema {
  users: Users
}

export const schema = {
  users: {
    sheetName: 'users',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
      name: { header: 'name', type: 'string', nullable: false },
      email: { header: 'email?', type: 'string', nullable: true },
    },
  },
} as const satisfies TypedSchemaManifest<SheetORMSchema>
```

```ts
const users = await db.users.findMany({
  where: {
    age: { gte: 20, lt: 60 },
    name: { contains: 'a' },
  },
  orderBy: [{ age: 'desc' }, { name: 'asc' }],
  limit: 50,
})
```

## クエリ演算子

| 演算子 | 対応する型 |
|--------|------------|
| `equals`, `not` | すべて |
| `in`, `notIn` | すべて |
| `lt`, `lte`, `gt`, `gte` | `number`, `string` |
| `contains` | `string` |
| `AND`, `OR` | Where 句 |

- 複数フィールドは AND で結合されます。
- `AND` と `OR` は予約済みの論理演算子キーです。
- `null` は null許容カラムの等価比較に使えます。
- `null` は常に最後にソートされます。
- 文字列のソートはコードユニット順です。
- `findFirst` は `limit` 以外の同じオプションを受け付けます。

## 値の変換

値は `UNFORMATTED_VALUE` で読み取るため、表示形式（桁区切り・通貨記号・パーセントなど）は変換に影響しません。

| 型 | 空セル（null許容） | 空セル（非null） | 非空セル |
|----|--------------------|------------------|----------|
| `string` | `null` | `''` | 元の文字列 |
| `number` | `null` | `CellConversionError` | ネイティブ数値または数値文字列。`NaN` と `Infinity` は拒否 |
| `boolean` | `null` | `CellConversionError` | ネイティブ真偽値または `true` / `false` 文字列（大文字小文字無視） |

## 制限事項

- クライアントは読み取り専用です。`create` / `update` / `delete` は未実装です。
- APIキー認証は「リンクを知っている全員」に共有されたスプレッドシートのみ読み取れます。
- 各クエリはシートの全行を読み込み、メモリ上でフィルタ・ソートします。
- リレーション、join、トランザクションには対応していません。
- 日付は `Date` オブジェクトに変換されません。未フォーマット読み取りでは、日付形式のセルが数値シリアルとして返る場合があります。
- 生成されたマニフェストは現在のシートヘッダーに依存します。ヘッダーが変わった場合は再生成してください。
- `sorm pull` はスプレッドシート URL を受け付けますが、`createClient` は生のスプレッドシート ID を必要とします。`createClient` の URL 対応は今後のリリースで予定しています。

## Roadmap

- 書き込み操作（`create` / `update` / `delete`）
- `createClient` でのスプレッドシート URL 対応
- リレーションと join
- キャッシュと大量行のパフォーマンス改善

## トラブルシューティング

- **APIキーで「Sheet is private」や権限エラーになる**: スプレッドシートを
  **リンクを知っている全員** が **閲覧者** になるよう共有してください。
- **APIキーエラーになる**: キーが有効で Google Sheets API に制限されているか確認してください。
  HTTP リファラ制限は CLI・サーバーからのリクエストでは動作しません。IP 制限を設定するか、
  アプリケーション制限を未設定にしてください。
- **API が有効になっていない**: APIキーまたはサービスアカウントを作成した Google Cloud
  プロジェクトで Google Sheets API を有効化してください。
- **公開用 URL が拒否される**: `https://docs.google.com/spreadsheets/d/e/.../pubhtml`
  （ファイル → 共有 → ウェブに公開）の形式は Sheets API のスプレッドシート ID として使えません。
  通常のスプレッドシート URL を使用してください。
- **`sorm pull` がエラー終了する**: 認証・API・通信エラー時はコマンドが失敗します。空シートは
  警告を出してスキップされます。

## 開発

Node.js 22 以上と pnpm 10 が必要です。CI は Node.js 22 と 24 で実行されます。

```bash
pnpm install
pnpm check
pnpm typecheck
pnpm typecheck:test
pnpm typecheck:examples
pnpm test:run
pnpm build
pnpm pack:check
```

開発ガイドラインは [CONTRIBUTING.md](./CONTRIBUTING.md) を参照してください。

## コントリビュート

コントリビュートを歓迎します。プルリクエストを作成する前に [CONTRIBUTING.md](./CONTRIBUTING.md) と [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) を読んでください。

## セキュリティ

脆弱性は非公開で報告してください。詳細は [SECURITY.md](./SECURITY.md) を参照してください。公開の Issue にはサービスアカウントキー、APIキー、スプレッドシート ID、シートの内容を含めないでください。

## ライセンス

MIT

SheetORM は独立したプロジェクトであり、Google とは提携・承認関係にありません。
