# SheetORM

[![CI](https://github.com/Sato1994/sheet-orm/actions/workflows/ci.yml/badge.svg)](https://github.com/Sato1994/sheet-orm/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/sheet-orm.svg)](https://www.npmjs.com/package/sheet-orm)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-brightgreen)

[English](./README.md) | 日本語

Google Sheets を型安全に扱う、Prisma ライクなクライアントです。

> **Status: early development.** この README は `main` ブランチの内容です。APIキー認証と書き込み操作（0.2.0 で予定）を含みますが、最新の npm リリースは 0.1.0（読み取り専用）のため、これらの機能は npm からはまだ利用できない場合があります。

## 特徴

- スプレッドシートから TypeScript の型と実行時スキーマメタデータを生成
- 型安全な `findMany` / `findFirst`
- 型安全な単一行の `create` / `update` / `delete`（0.2.0 で予定、`main` では利用可能）
- `where` / `orderBy` / `limit` / `offset`
- ヘッダーで定義する型安全なリレーションと `include`（多対1・1対多）
- 公開スプレッドシート向けの APIキー認証（読み取り専用）
- 非公開スプレッドシート向けのサービスアカウント認証
- `sorm pull` と `createClient` でスプレッドシート ID と Google Sheets URL の両方を受け付け
- 非ASCII・記号・改行を含むヘッダーに対応
- 設定ファイル不要

## 必要なもの

- Node.js 22 以上
- Google Cloud プロジェクトで Google Sheets API を有効化
- 以下のいずれか:
  - 「リンクを知っている全員」を **閲覧者** として共有したスプレッドシートと Google APIキー（読み取り専用）
  - スプレッドシートへアクセスできるサービスアカウント（書き込みには **編集者** 権限が必要）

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

`createClient` の `sheetId` には生のスプレッドシート ID または Google Sheets URL を渡せます。
URL を渡した場合、ID は自動的に抽出されます。

合成データを使った実行可能なサンプルは [examples/basic](./examples/basic/README.md) にあります。

## 認証方法の比較

| 方法 | スプレッドシートの共有設定 | 準備 | 備考 |
|------|----------------------------|------|------|
| APIキー | リンクを知っている全員（閲覧者） | Google APIキー | 公開シートのみ。読み取り専用（書き込みは `WriteNotSupportedError`） |
| サービスアカウント | サービスアカウントのメールアドレスへ共有（読み取りは閲覧者、書き込みは編集者） | サービスアカウントの JSONキー | 非公開シートに対応 |

## サービスアカウント認証

スプレッドシートが公開されていない場合はサービスアカウントを使います。

1. Google Cloud プロジェクトを作成します。
2. Google Sheets API を有効化します。
3. サービスアカウントを作成し、JSONキーをダウンロードします。
4. JSONファイルの `client_email` を控えます。
5. スプレッドシートは読み取り専用なら **閲覧者**、書き込みが必要なら **編集者** としてそのメールアドレスに共有します。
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

`createClient` が作るサービスアカウントのクライアントは write scope
（`https://www.googleapis.com/auth/spreadsheets`）を要求します。実際に書き込むには
スプレッドシート側でサービスアカウントに **編集者** 権限が必要です。**閲覧者** として
共有した場合は読み取りのみ可能です。`sorm pull` は読み取り専用スコープを使います。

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
| `author_id:ref(users.id)` | 参照先カラムの型（リレーション FK） |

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

## リレーション

リレーションはカラムヘッダーで定義し、`sorm pull` が解決します。

```text
<column>:ref(<targetSheet>.<targetColumn>[, <forwardName>[, <inverseName>]])?
```

例:

| ヘッダー | 意味 |
|----------|------|
| `author_id:ref(users.id)` | `posts.author_id` → `users.id`。リレーション名は順方向 `author`、逆方向 `posts`（既定） |
| `author_id:ref(users.id, author, authoredPosts)` | 順方向・逆方向のリレーション名を明示 |
| `parent_id:ref(categories.id, parent, children)?` | nullable な自己参照 |
| `editor_id?` | 通常の nullable カラム（リレーションなし） |

- 参照先カラムはパース後の名前（型サフィックスなし）で指定します（`id:number` ではなく `id`）。
- 参照先カラムは存在し、nullable でなく（空セルが黙ってキー照合に混ざらないようにするため）、`string` または `number` である必要があります。
- 順方向名の既定は FK 列名から末尾の `_id` または `Id` を除いた名前です。導出できない場合は明示名が必要です。
- 逆方向名の既定は子シートのスキーマプロパティ名です。
- 自己参照では、シートのプロパティ名と異なる逆方向名を明示する必要があります。
- 名前は同じシートの列名・他のリレーション名と衝突してはいけません。`AND` / `OR` や `__proto__` などの危険な名前は拒否されます。
- キーの一意性は `sorm pull` では検証されず、リレーション読み込み時に重複する親キーが実行時エラーになります。
- 同じ2シート間の複数リレーションは、明示名が一意であれば利用できます。
- v1 では `.`・括弧・カンマを含むシート名は参照できません。
- リレーション注釈の構文エラーは `sorm pull` を失敗させます。それ以外の不正ヘッダーは従来どおり警告してスキップします。

### リレーションのクエリ

`include` で取得します。1階層まで、宣言済みのリレーションのみ指定できます。

```ts
const posts = await db.posts.findMany({
  where: { published: true },
  include: {
    author: true,
    comments: {
      where: { approved: true },
      orderBy: { createdAt: 'desc' },
      limit: 5,
    },
  },
})
// (Post & { author: User; comments: Comment[] })[]
```

- 多対1は `true` のみ受け付けます。FK が nullable なら `Target | null`、非 nullable なら `Target` になります。
- 1対多は `true` または `{ where?, orderBy?, limit?, offset? }` を受け付け、設定は親ごとに適用されます。既定順はシートの行順です。
- ネストした `include`、`where` でのリレーション条件、リレーションによるソート、子クエリ内の `include` は未対応です。
- 1クエリ内で参照するシートは最大1回だけ読み込まれます（N+1 なし）。
- FK が `null` の場合は結果も `null` です。FK が非 null で参照先が存在しない場合は、nullable な FK でも `RelationIntegrityError` を投げます。
- 空キー（空セル / `''`）は索引対象外です。親キーの重複は `DuplicateRelationKeyError`、子の FK 重複は正常です。親キーの一意性は親シート（多対1では参照先シート、1対多では元シート）の全行で確認されます。
- 索引構築時にはキーカラムの全行が変換され、壊れたキーセルがある場合は `CellConversionError` を投げます。
- 多対多、1対1、複合キー、ネスト書き込み、カスケード削除は未対応です。

### 書き込み時の外部キーチェック

`create` / `update` は書き込み前にリレーションの FK カラムを参照先シートと照合します。

- 書き込む FK のうち非 null の値のみ確認します。`update` で FK を指定しない場合は参照先シートを読みません。
- 参照先が存在しない場合は `ForeignKeyNotFoundError` を投げ、シートを変更しません。
- 参照先シートは自己参照を含め操作単位でキャッシュされます。
- `delete` や親キーの変更・削除は検証しません。チェックはベストエフォートで非アトミックであり、新規作成した行はまだ存在しないため自分自身を参照できません。
- 非 nullable `string` カラムの空文字 FK は値として扱われ、FK チェックに失敗します。

## データを書き込む

書き込み操作は `main` で利用可能で、0.2.0 で公開予定です（npm にはまだ公開されていません）。
サービスアカウントに **編集者** 権限が必要です。APIキー認証は読み取り専用であり、
書き込み時は `WriteNotSupportedError` を投げます。

```ts
const created = await db.users.create({
  data: { id: 4, name: 'Dave', active: true },
})

const updated = await db.users.update({
  where: { id: 4 },
  data: { email: 'dave@example.com', active: false },
})

const deleted = await db.users.delete({
  where: { id: 4 },
})
```

- `create` は行を末尾に追加し、作成した行を返します。非 null 許容カラムは必須です。
  null 許容カラムは省略可能で、省略時は `null` になります。
- `update` は `data` に指定したフィールドだけを更新し、更新後の行全体を返します。
- `delete` は一致する行を削除し、削除前の行を返します。
- `update` / `delete` には、ちょうど1行に一致する非空の `where` が必須です。
  0件の場合は `RowNotFoundError`、複数件の場合は `MultipleRowsMatchedError` を投げます。
- `where` はクエリと同じ演算子を使えます。1行を確実に特定するため、`id` のような
  一意なカラムをシートに用意してください。
- 単一行の操作のみ対応しています。バッチ操作（`createMany` / `updateMany` / `deleteMany`）は
  今後のリリースで対応予定です。
- 書き込みは `RAW` で行うため、文字列はそのまま保存され、数式（`=` で始まる文字列）は
  評価されません。
- `null` は空セルとして書き込まれます。null 許容 `string` カラムは `''` も受け付けますが、
  null 許容の `number` / `boolean` カラムは `null` のみ受け付けます。null 許容カラムでは
  `null` や空セルは読み取り時に `null` になります。空白のみの文字列も空セルとして扱われます
  （null 許容カラムでは `null`、非 null `string` では `''`）。
- トランザクションやロックはありません。Google Sheets にはトランザクションがないため、
  同時編集は last-write-wins になります。`update` は指定したセルだけを更新し、`delete` は
  一致した行を位置ベースで削除します。
- 行番号や安定した行識別子は公開されません。行は操作実行時の `where` で特定します。

サービスアカウントを使った実行可能な書き込み例は [examples/write](./examples/write/README.md) にあります。

## 値の変換

値は `UNFORMATTED_VALUE` で読み取るため、表示形式（桁区切り・通貨記号・パーセントなど）は変換に影響しません。

| 型 | 空セル（null許容） | 空セル（非null） | 非空セル |
|----|--------------------|------------------|----------|
| `string` | `null` | `''` | 元の文字列 |
| `number` | `null` | `CellConversionError` | ネイティブ数値または数値文字列。`NaN` と `Infinity` は拒否 |
| `boolean` | `null` | `CellConversionError` | ネイティブ真偽値または `true` / `false` 文字列（大文字小文字無視） |

### 値の書き込み

書き込み入力は実行時に厳密に検証され、暗黙変換は行いません。たとえば `number` カラムに
文字列 `"123"` を渡したり、`boolean` カラムに `"true"` を渡したりするとエラーになります。

| 入力 | 書き込まれる値 |
|------|----------------|
| `string` | 文字列として保存（空白のみでない文字列は前後の空白を保持） |
| 有限の `number` | 数値として保存 |
| `boolean` | 真偽値として保存 |
| `null`（null許容） | 空セル（`''`）。読み取り時は `null` |
| `''` または空白のみの `string` | 空セル（`''`）。読み取り時は null許容カラムなら `null`、非null `string` なら `''` |

## 制限事項

- 書き込み操作は1行ずつが対象です。`createMany` / `updateMany` / `deleteMany` は未実装です。
- `update` / `delete` には、ちょうど1行に一致する非空の `where` が必要です。複数行に
  一致する条件は `MultipleRowsMatchedError` になります。
- APIキー認証は読み取り専用です。書き込みにはサービスアカウント認証とスプレッドシートの
  **編集者** 権限が必要です。
- トランザクション、ロック、楽観的排他制御はありません。同時編集は last-write-wins になります。
- 行はシート上の位置で識別され、行番号は公開されません。`update` ですべてのセルを空にした行は
  シートに残りますが、クエリ結果には現れなくなります。
- 各クエリはシートの全行を読み込み、メモリ上でフィルタ・ソートします。
- リレーションは多対1・1対多の1階層 `include` のみ対応しています。多対多、1対1、複合キー、ネストした include、リレーション条件、カスケード書き込み・削除は未対応です。
- FK チェックはベストエフォートかつ非アトミックです。親キーの削除・変更は検証されません。
- 日付は `Date` オブジェクトに変換されません。未フォーマット読み取りでは、日付形式のセルが数値シリアルとして返る場合があります。
- 生成されたマニフェストは現在のシートヘッダーに依存します。ヘッダーが変わった場合は再生成してください。

## Roadmap

- バッチ書き込み操作（`createMany` / `updateMany` / `deleteMany`）
- 発展的なリレーション（多対多、1対1、ネストした include、リレーション条件）
- キャッシュと大量行のパフォーマンス改善

## トラブルシューティング

- **APIキーで「Sheet is private」や権限エラーになる**: スプレッドシートを
  **リンクを知っている全員** が **閲覧者** になるよう共有してください。
- **`WriteNotSupportedError` になる**: APIキー認証は読み取り専用です。サービスアカウント認証を使い、
  スプレッドシートをサービスアカウントへ **編集者** として共有してください。
- **書き込み時に権限エラーになる**: スプレッドシートがサービスアカウントに
  **編集者** として共有されているか確認してください（**閲覧者** では書き込めません）。
- **`RowNotFoundError` / `MultipleRowsMatchedError` になる**: `update` / `delete` は
  `where` がちょうど1行に一致する必要があります。`id` のような一意なカラムを使ってください。
- **`RelationParseError` になる**: ヘッダー構文を確認してください。参照先カラムはパース後の名前（`:number` なし）で指定し、リレーション名は有効かつ一意な識別子である必要があります。`.`・括弧・カンマを含むシート名は参照できません。
- **`RelationIntegrityError` / `DuplicateRelationKeyError` / `ForeignKeyNotFoundError` になる**: 参照切れ、参照先キーカラムの重複、FK の参照先不在を確認してください。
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
