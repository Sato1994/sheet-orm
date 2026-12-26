# リレーション実装計画（v1 / 1.0.0向け）

> 独立レビューを反映した改訂版。実装着手前に **M0（設計確定）** を置き、メタデータ正準形・エラー型・命名共通化・型プロトタイプ・pull のエラー分類を確定させる。

## 前提・確定要件

- 定義方法: ヘッダー注釈 `<column>:ref(<targetSheet>.<targetColumn>[, <forwardName>[, <inverseName>]])?`
- 対象: 多対1、1対多、自己参照（1対1・多対多・複合キーは対象外）
- クエリAPI: `include` のみ、1階層まで（リレーション先での `where` フィルタ等は対象外）
- 書き込み: `create` / `update` 時のFK存在チェック（削除時の子行制御・カスケードは対象外）
- 難易度: 同一の子シート→親シート間に複数リレーションを持てる（明示名で区別）
- 注釈なしスキーマは生成結果・公開型・挙動ともに後方互換を維持する

---

## M0: 設計確定事項

実装前に以下を確定し、型プロトタイプでコンパイル検証する。

### 0-1. 正準メタデータ形

`RelationDefinition` と生成マニフェストの `RelationManifest` は同じフィールド名・意味に統一する。**現在のシートを基準**にし、双方向で意味が反転しない形にする。

```ts
export type RelationKind = 'many-to-one' | 'one-to-many'

export interface RelationManifest {
  kind: RelationKind
  /** 実シート名。dataSource.getSheet() に渡す */
  targetSheet: string
  /** manifest のプロパティキー。型解決・schema 参照に使う */
  targetProperty: string
  /** 現在シート側の列（many-to-one: FK列 / one-to-many: 親キー列） */
  localColumn: string
  /** 参照先シート側の列（many-to-one: 親キー列 / one-to-many: 子FK列） */
  targetColumn: string
}

export interface RelationDefinition extends RelationManifest {
  name: string
}
```

例:

| シート | リレーション | kind | targetSheet | targetProperty | localColumn | targetColumn |
|---|---|---|---|---|---|---|
| posts | author | many-to-one | `users` | `users` | `authorId` | `id` |
| users | posts | one-to-many | `posts` | `posts` | `id` | `authorId` |

- `sheetName` と manifest キーが異なるケース（`order_items` → `orderItems`）を必ずテストする
- 列名列は**パース後のプロパティ名**（型サフィックスなし）で保持する

### 0-2. エラー型一覧（確定）

| エラー | 用途 |
|---|---|
| `RelationParseError extends SchemaParseError` | `:ref(...)` 構文エラー（pull 時、致命的） |
| `ForeignKeyNotFoundError` | create/update のFK参照先なし |
| `RelationIntegrityError` | include 時の dangling 参照（FKが非nullなのに参照先なし） |
| `DuplicateRelationKeyError` | 親キー索引構築時の非空キー重複（include / FKチェック共通） |
| 既存 `InvalidQueryError` | `include` の引数・形状不正、子クエリ不正 |
| 既存 `MultipleRowsMatchedError` | **流用しない**（update/delete 用途のメッセージ・挙動を維持） |

- すべて `src/core/errors/index.ts` に追加し、`src/index.ts` からエクスポートする
- エラーの公開プロパティ（シート名・列名・値・参照先など）を M0 で確定する

### 0-3. dangling・空セルの確定ルール

- FK が `null`（nullable 列の空セル含む）→ リレーション結果は `null`（参照先は読まない/照合しない）
- FK が**非null**で参照先が存在しない → nullable かどうかに関わらず `RelationIntegrityError`（データ破損を黙って `null` にしない）
- 非nullable 文字列FKの空セルは `convertCell` により `''` になる。`''` および空白のみのキーは**有効キーとして索引しない**。非nullの `''` FKは参照先なしとして `RelationIntegrityError` / `ForeignKeyNotFoundError` になる
- 親キー索引・子FK索引で空キーを扱う方法は共通ヘルパー `isEmptyRelationKey` で統一し、`converter.ts` / `write.ts` の正規化と一致させる
- 参照先カラムを nullable 禁止とする理由（型推論だけでなく空白キーの混入を防ぐ）をドキュメント化する

### 0-4. 命名共通化モジュール

`src/core/schema/naming.ts` を新設し、generator の命名ロジックを移動・共有する（core → cli の依存逆転を避ける）。

- 移動対象: `isValidIdentifier`, `capitalizeWord`, `toPascalCase`, `toCamelCase`, `formatPropertyName`, `formatManifestKey`, `makeUnique`, `buildSchemaNames`
- デフォルト名:
  - forwardName: FK列名から末尾 `_id` / `Id` を削除。**サフィックスがない・結果が空になる場合はエラー**（明示名必須）
  - inverseName: 子シートの一意なプロパティ名（`buildSchemaNames` と同じ結果を使用）
- リレーション名の制約:
  - 有効な TS 識別子、`AND` / `OR` でない
  - `__proto__`. `constructor`, `prototype`, `toString` などの危険名は拒否（防御として manifest 出力は `formatManifestKey`、実行時 lookup は `Object.hasOwn` / `Map`、結果行は null プロトタイプを維持）
  - 同一シート内で順方向名・逆方向名・列名のすべてと衝突しないこと
- 同一シート間に複数リレーションを許可する。逆方向名のデフォルトが衝突する場合は明示名を要求する
- 自己参照は1注釈から順方向・逆方向の2定義を生成する。順方向名と逆方向名が一致しないこと、衝突チェックは**定義単位**で行う（ペア単位の禁止はしない）
- manifest 出力順は「シート順 → 各シートの列順で forward 定義、その後シート順・FK列順で inverse 定義」など決定論的な順序に固定する

### 0-5. `SheetClient` 互換方針と型プロトタイプ

公開型 `SheetClient<Row>` を壊さないよう、**デフォルト型引数を持つ第2ジェネリック**または別型で後方互換を維持する。

```ts
export interface RelationInfo<Row = unknown> {
  kind: RelationKind
  target: Row
  nullable?: boolean
}

export type RelationMap = Record<string, RelationInfo<any>>

export interface SheetClient<Row, Relations extends RelationMap = {}> {
  findMany<I extends IncludeInput<Relations> = {}>(
    query?: FindManyQuery<Row> & { include?: I }
  ): Promise<Array<Row & Included<Relations, I>>>
  findFirst<I extends IncludeInput<Relations> = {}>(
    query?: FindFirstQuery<Row> & { include?: I }
  ): Promise<(Row & Included<Relations, I>) | null>
  // create/update/delete は従来どおり Row ベース
}
```

- `SheetORMClient<M>` が manifest の `relations` からシートごとの `RelationMap` を計算して渡す
- `RelationTarget` 相当の解決はシートキーとリレーション名の両方を受け取り、`targetProperty` で manifest のキーを引く
- `IncludeInput<R>` は **optional mapped type**（`include` は部分指定）
- `Included<R, I>` は `keyof I` のうちリレーションキーのみ交差。`I = {}` のとき `Row & {}` が `Row` と同等になることを型テストで確認
- one-to-many の値は `true | FindManyQuery<TargetRow>`（`include` を持たない型）、many-to-one は `true` のみ
- `TypedSchemaManifest<TSchema>` に任意の `relations?: Record<string, RelationManifest>` を追加し、生成 manifest の `as const satisfies` が検証できる形にする
- **M0 の段階で最小の型プロトタイプを作り**、`types.spec.ts` と生成物コンパイルで検証してから M2 に進む

### 0-6. pull のエラー分類

- `parseHeader` で `:ref(` の出現を明示検出し、構文が成立しない場合は `RelationParseError` を投げる（`)` 欠落も確実に検出）
- `pull.ts` は `RelationParseError` だけ rethrow し、既存の `SchemaParseError`（不正型サフィックス等）は従来どおりスキップする
- リレーション解決・検証エラーも pull を失敗させる（非ゼロ終了、出力ファイルを変更しない）
- 括弧・カンマ・`.` を含むシート名など未対応名は明示エラーにする（下記 Phase 1 の構文境界参照）
- `pull.ts` の型推論スキップは `header.includes(':')` の変更ではなく、**`parsed.relation !== undefined` の場合だけ推論をスキップ**する。既存のコロン付きヘッダー挙動は変えない
- リレーション列の nullable は `?` のみで決め、データからの nullability 推論は行わない

---

## 変更対象ファイル一覧

| ファイル | 内容 |
|---|---|
| `src/core/types/index.ts` | `RelationKind` / `RelationManifest` / `RelationDefinition` 追加、`ColumnDefinition.relation`、`SheetSchema.relations` |
| `src/core/schema/naming.ts`（新規） | 命名・一意化・identifier 検証の共通化 |
| `src/core/schema/parser.ts` | `:ref(...)` パース、`RelationParseError` |
| `src/core/schema/relations.ts`（新規） | リレーション解決・検証・名前解決 |
| `src/core/errors/index.ts` | 新規エラー追加 |
| `src/cli/commands/pull.ts` | 推論スキップ、`resolveRelations`、`RelationParseError` の致命的扱い、出力前検証 |
| `src/cli/generator.ts` | 命名モジュール利用、`relations` メタデータ出力、解決済み検証 |
| `src/client/types.ts` | `RelationManifest` / `IncludeInput` / `Included`、`SheetClient` の第2ジェネリック |
| `src/client/query.ts` | 必要なら `validateQuery` と `include` の分離（既存は変更せず呼び出し側で分離する方針） |
| `src/client/relations.ts`（新規） | include 検証、親キー索引・子FK索引、結合解決、共通キャッシュヘルパー |
| `src/client/client.ts` | 全体 schema 参照、クエリ/操作キャッシュ、include 処理、FK チェック呼び出し |
| `src/client/write.ts` | 必要に応じて FK 正規化ヘルパー |
| `src/index.ts` | 新規公開型・エラーのエクスポート |
| `tests/` / `src/**/__tests__/` | 単体・型・結合テスト |
| `README.md` / `README.ja.md` / `CHANGELOG.md` / `src/*/README.md` | ドキュメント更新 |
| `examples/` | 任意: リレーションのサンプル追加 |

---

## Phase 1: パーサーと命名モジュール

### 1-1. ヘッダーパース（`src/core/schema/parser.ts`）

1. 既存どおり末尾の `?` を nullable として分離
2. `:ref(` の出現を検出したらリレーション構文として処理
   - `REF_SUFFIX_PATTERN = /^(.+):ref\(([^()]+)\)$/` にマッチしなければ `RelationParseError`
   - 中身を**最初の `.`** で `targetSheet` / `targetColumn` に分割（残りに `.` があっても targetColumn 側に含める）
   - カンマ区切りで `forwardName` / `inverseName` を任意取得（前後 trim、空文字はエラー、3個以上はエラー）
   - 大文字小文字は `:ref(` の完全一致のみサポート
   - マッチ後に `column` 部分へ `:type` など別サフィックスが残っている場合（`col:number:ref(...)`）は `RelationParseError`
   - シート名に `.` を含む参照は解決時に検証エラー（`a.b.id` は targetSheet=`a`, targetColumn=`b.id` と解釈される前提を明記）
   - 括弧・カンマを名前を含む参照は構文エラー（v1制約として README 記載）
3. `:ref(...)` の場合は型を一時的に `'string'` とし、`relation` 情報を保持して解決フェーズで確定
4. 既存の `:type` 構文は従来どおり。`relation: undefined` を注釈なしオブジェクトに足さない（既存 `toEqual` 互換）
5. リレーション対象カラムに別の `:ref(...)` 列（循環参照）は解決時に拒否する

### 1-2. 名共通化（`src/core/schema/naming.ts`）

- generator から命名関数を移動し、generator は import に切り替える
- `formatManifestKey` はリレーションキー出力・列キー出力の両方で使用

### 1-3. テスト

- `author_id:ref(users.id)` / 明示名あり / `?` 付き / 自己参照
- 構文エラー（空、`)` 欠落、カンマ過多、`.` なし、空名、`col:number:ref(...)`、括弧入りターゲット）
- 既存ヘッダー（`age:number?`、日本語、括弧付き、コロンを含む通常ヘッダー）の回帰なし
- 命名関数の既存挙動（Pascal/Camel、重複連番、`__proto__`）の回帰なし

---

## Phase 2: リレーション解決・検証・生成

### 2-1. `src/core/schema/relations.ts`（新規）

`resolveRelations(schemas: SheetSchema[]): SheetSchema[]` を実装する（`generateTypeDefinition` からも呼び、冪等にする）。

1. 全シートの列パース完了後に一括処理
2. 名前解決のため `buildSchemaNames` を共通モジュールから利用し、シートごとの一意なプロパティ名を得る
3. 各 relation 列について検証:
   - 参照先シートが存在する（シート名に `.` を含む場合は明示エラー）
   - 参照先カラム（パース後の `name`）が存在する
   - 参照先カラムが nullable でない
   - 参照先カラムの型が `string` または `number`
   - 参照先カラム自身がリレーション列でない
4. FK の型を参照先カラムの型で確定（上書き）
5. 名前解決・衝突検証（0-4 のとおり）:
   - forwardName デフォルトは末尾 `_id` / `Id` 削除。該当なしはエラー
   - inverseName デフォルトは子シートの一意なプロパティ名
   - 自己参照は逆方向名がシートのプロパティ名と衝突しないか確認（衝突時は明示名必須）
   - 列名・他リレーション名・予約名・危険名との衝突を検出
   - 同一シート間の複数リレーションは、名前が全て一意なら許可
6. 両方向の `RelationDefinition` を生成して各シートの `relations` に決定論的順序で付与
   - 子: `kind: 'many-to-one'`, localColumn=FK列, targetColumn=親キー列
   - 親: `kind: 'one-to-many'`, localColumn=親キー列, targetColumn=子FK列
7. v1 では pull 時の参照先キー重複検証は行わない（実行時の `DuplicateRelationKeyError` で検出。意図をドキュメント化）

### 2-2. `pull.ts` の変更

- `parseColumnWithInference`: `parsed.relation` があれば推論せずそのまま返す（既存の `hasExplicitType` ロジックは変更しない）
- 全シート構築後に `resolveRelations` を実行。エラーは失敗扱い
- `RelationParseError` のみ列ループで rethrow。他の `SchemaParseError` は従来どおりスキップ
- 失敗時は出力ディレクトリ・既存 `client.ts` を変更しない

### 2-3. マニフェスト生成（`generator.ts`）

- `generateTypeDefinition` 冒頭で `resolveRelations` を呼ぶ（直接呼び出しでも未解決 schema を拒否）
- 解決後のリレーションが**1件以上あるシートだけ** `relations` を出力する（親シートの逆方向リレーションのみでも出力）
- リレーションキーは `formatManifestKey` を使用
- `relations` 内のフィールドは `kind`, `targetSheet`, `targetProperty`, `localColumn`, `targetColumn`
- 注釈のないスキーマでは従来と出力文字列が完全一致（`relations: {}` は出力しない）
- 出力順は決定論的（0-4）

### 2-4. テスト

- 正常解決（多対1・1対多・自己参照・同一シート間の複数リレーション）
- 各検証エラー（シート不在、列不在、参照先 nullable、boolean キー、対象列がリレーション列、名称衝突、危険名、サフィックスなしFK）
- シート名とプロパティ名が異なるケース（`order_items` → `orderItems`）
- 生成テスト: 注釈なし出力の完全一致、逆方向のみ出力、生成物が `tsc --noEmit` で通ること
- pull E2E: `RelationParseError` で非ゼロ終了・既存ファイル非上書き、既存不正ヘッダーはスキップ継続、対象シートがスキップされた場合のエラー

---

## Phase 3: ランタイム結合（`include`）

### 3-1. クエリ検証と既存挙動の維持

- `findMany` で `include` を分割してから既存 `validateQuery` に残りのオプションを渡す（`validateQuery` は変更しない）
- `validateQuery`・`validateInclude` は **`limit === 0` の早期リターンより前**に実行する。シート読み込みは行わない既存挙動を維持
- `findFirst` は `findMany({ ...query, limit: 1 })` に include を正しく伝播。親が0件でも子オプションの検証を実行する
- 子クエリに `include` が含まれた場合は実行時 `InvalidQueryError`。子の `where` / `orderBy` は子 manifest の列で検証
- `include` の実行時形状検証:
  - `include` が plain object でない → エラー
  - 未定義リレーションキー → エラー
  - many-to-one に `true` 以外（オプション、`false`、`null` など）→ エラー
  - one-to-many は `true` または plain object（`where` / `orderBy` / `limit` / `offset` のみ。`include` は拒否）
  - `undefined` の値は省略扱い
- `limit` / `offset` の負数・小数拒否は既存 `validateQuery` の挙動に合わせる

### 3-2. 索引・結合（`src/client/relations.ts`）

- `isEmptyRelationKey(value)`: `null` / `undefined` / 正規化後の空文字 `''` を空キーとする
- **親キー索引**: `Map<Key, RawSheetRow>`。空キーは登録しない。非空キーの重複は `DuplicateRelationKeyError`。**索引構築対象はシート全行**（未参照の重複でもエラー。仕様としてドキュメント化・テスト）
- **子FK索引**: `Map<Key, RawSheetRow[]>`。重複は正常。空キーは登録しない
- 値比較は `convertCell` 後の厳密一致（型タグ付きキーまたは型ごとの Map で `number`/`string` 混同を防ぐ）
- many-to-one 解決:
  - FK が `null` → `null`
  - FK が非null（空文字含む）で参照先なし → `RelationIntegrityError`
- one-to-many 解決:
  - 空配列は `[]`
  - 子クエリの `where` / `orderBy` / `limit` / `offset` を**親ごとに**適用
  - 既定順はシード行順、`orderBy` の同値は既存ソートと同一
  - `limit` / `offset` のみ、`limit: 0`、全件除外ケースをテスト
- 戻り値の行は既存同様に null プロトタイプを維持し、リレーション値は安全に代入する。各クエリで新しい行・配列を返す（共有なし）
- 参照先シートのヘッダーは **対象 manifest 全体**で `validateHeaders` する（既存読み取りと統一）

### 3-3. キャッシュとシート参照（`client.ts`）

- `createClientInternal` から `createSheetClient(schema, sheetKey, dataSource)` のように**全体 schema と現在キー**を渡す
- ターゲットの解決: `targetProperty` で `schema[targetProperty]` を取得し、読み込み・ヘッダー検証は `targetSheet`、型と列メタデータは target manifest を使う
- クエリ/操作単位の `Map<sheetTitle, SheetData>`（または Promise）キャッシュをクライアント内部に導入し、`getSheet` の重複呼び出しを防ぐ
  - include と FK チェックで共通のキャッシュ基盤を使う
  - 自己参照では本体シートの読み込みを共有する
- `include` の対象列索引は対象シートのキー列全行を変換するため、未参照行のキー列に壊れたセルがあれば `CellConversionError` になる。この挙動を仕様としてテスト・ドキュメント化
- `dataSource.load()` は1回のみ（既存のデータソース側キャッシュに依存）

### 3-4. テスト

- 多対1/1対多/自己参照、シート名とプロパティ名が異なるケース
- null FK → `null`、非null dangling（nullable/非nullable 両方）→ `RelationIntegrityError`、空文字FK、空キー索引除外
- 親キー重複（未参照列含む）→ `DuplicateRelationKeyError`、子FK重複は正常
- 子オプションの各挙動、`offset` のみ、`limit: 0`、全件除外
- `limit: 0` で `getSheet` 未呼び出し、`include` 未指定時の既存挙動・返却値の完全維持
- キャッシュ共有（同一シートを複数 include、自己参照、`load` 1回、`getSheet` 呼び出し回数）
- 対象シート不在・ヘッダー不一致・壊れたキーセル
- `__proto__` / `constructor` 等の安全性、結果行のプロトタイプ

---

## Phase 4: 書き込み時のFK存在チェック

### 4-1. 仕様

- 対象は `relations` の `many-to-one` の `localColumn`（FK列）すべて
- `create`: 正規化済みデータに含まれる FK のうち非null値を検証
- `update`: `data` に含まれ、かつ非null の FK のみ検証
  - FK未指定・`undefined`・nullable FK の `null` への更新では参照先シートを読まない
  - 非nullable 文字列FKへの `''` は検証対象となり、参照先になければ `ForeignKeyNotFoundError`
- 参照先シートは操作単位キャッシュで共有し、同一シートを指す複数FK・自己参照でも1回だけ読む
- 参照先シートのヘッダー検証は対象 manifest 全体で行う
- 参照先の親キー索引は include と同じ `DuplicateRelationKeyError` を投げる（重複時は曖昧な一致を許さない）
- 失敗時は書き込み・更新メソッドを呼ばない（シート非変更）
- 自己参照で新規行が自分自身を参照するケースは、行が未作成のため `ForeignKeyNotFoundError` になる（仕様としてテスト・ドキュメント化）
- 削除・親キー変更・親行削除は検証しない。チェックと書き込みの間の競合・非アトミック性もドキュメント化

### 4-2. 呼び出し順

- `create`: `assertWritable` → `validateCreateData` → 本体シート読み込み・ヘッダー検証（キャッシュ）→ FK検証 → `appendRow`
- `update`: `assertWritable` → `validateNonEmptyWhere` / `validateUpdateData` → `findSingleMatch`（キャッシュ経由）→ FK検証 → `updateCells`
- 複数FK・複数対象シート・自己参照での `getSheet` 呼び出し回数をテストで検証

### 4-3. テスト

- create/update の成功・FK不在エラー・シート未変更（書き込みメソッド未呼び出し）
- nullable FK の null/省略、update での FK未指定・null・undefined で参照先を読まないこと
- 非nullable 空文字FK、複数FK・複数対象シート・自己参照のキャッシュ回数
- 対象シートヘッダー不一致、対象キー重複時の `DuplicateRelationKeyError`
- APIキー時の `WriteNotSupportedError` が FK チェックより先に発生すること
- include 付き結果を `update` に渡した場合に余剰キーが `InvalidWriteError` になること（必要ならテスト・ドキュメント化）

---

## Phase 5: ドキュメント・サンプル・仕上げ

1. `README.md` / `README.ja.md`:
   - Header syntax 表に `:ref(...)` を追加し、ターゲット列はパース後の名前（型サフィックスなし）で指定することを例示
   - `include` の使い方、型の説明、1階層制約、子オプションが親ごとに適用されること
   - FK存在チェックの仕様・限界（削除/親キー変更非対応、非アトミック、新規行の自己参照不可）
   - dangling・空キー・親キー重複・索引構築全行・非nullable 文字列の空セルなどの仕様
   - Limitations の「Relations and joins are not supported」と Roadmap を更新
2. `CHANGELOG.md` の `[Unreleased]` に Added / Changed を追記（`SheetClient` 型変更、`relations` manifest 追加、生成物互換、新規エラー）
3. `src/core/README.md` / `src/cli/README.md` / `src/client/README.md` の更新要否を確認
4. 任意: `examples/` にリレーション付き実行例を追加
5. 必要に応じて `generated/client.ts` や example の schema を再生成し、差分が意図どおりか確認

---

## 検証コマンド

```bash
pnpm typecheck
pnpm typecheck:test
pnpm typecheck:examples
pnpm lint
pnpm format:check
pnpm check
pnpm build
pnpm test:run
pnpm pack:check
```

CI は `pnpm check` と `pnpm build` を実行しているため、これらも必須で確認する。

---

## 実装順序とマイルストーン

1. **M0: 設計確定** — メタデータ正準形、エラー型一覧、命名共通モジュール、型プロトタイプ、pull のエラー分類
2. **M1: パーサー + 解決ロジック + 単体テスト**
3. **M2: マニフェスト生成 + 型システム + 型テスト + 生成物コンパイル検証**
4. **M3: `include` ランタイム + 共通キャッシュ基盤 + テスト**
5. **M4: FK存在チェック（M3 のキャッシュ・索引を共用）+ テスト**
6. **M5: README / CHANGELOG 更新、全体検証、サンプル追加**

各マイルストーンで既存テストが緑であることを確認しながら進める。

---

## リスク・判断済みポイント

- **公開型の互換性**: `SheetClient<Row>` はデフォルト型引数で維持。既存の型テスト・エクスポートを事前に洗い出す
- **`validateQuery`**: 変更せず呼び出し側で `include` を分離（計画のファイル一覧に query.ts は原則含めない）
- **エラー**: 実装時の決定を残さず 0-2 で確定。`MultipleRowsMatchedError` は流用しない
- **自己参照・複数FK**: 定義単位で名前衝突を検証し、ペア単位禁止はしない
- **pull 時の重複検証**: v1 では行わず実行時エラー（将来の警告追加余地は残す）
- **生成物の決定性**: リレーション出力順を固定し、注釈なし出力のバイト一致をテスト
- **未解決 schema**: `generateTypeDefinition` が `resolveRelations` を冪等に呼ぶ
- **非アトミック性**: FKチェックと書き込みの間の競合は保証外としてドキュメント化
