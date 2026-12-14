# サポ旅 公開版MVP

Jリーグのアウェイ遠征情報サービス「サポ旅」の公開用MVP。
実際に観戦に行ったサポーターがニックネームだけで匿名投稿でき、誰でも自由に読めます。

## 構成

- **Node.js 標準ライブラリのみ**（依存パッケージなし、ビルド不要）
  - HTTPサーバー: `node:http`
  - 投稿DB: 環境変数で自動切替
    - `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` あり → **Turso**（libSQL HTTP API、無料クラウドDB。投稿が永続化される）
    - なし → ローカルの `node:sqlite`（Node 22.5+ で利用可。設定ゼロで動く）
  - スタジアムデータ: `data/stadiums.json` をメモリに読み込み（両モード共通）
- フロントエンド: 素のHTML/CSS/JS（ハッシュルーティングSPA、スマホファースト）

```
server.js            サーバー本体（API + 静的配信）
public/              フロントエンド（index.html / style.css / app.js）
data/stadiums.json   スタジアム初期データ（26行・25会場、試作品から移行）
data/sample-posts.json サンプル投稿（35件。UIでは「サンプル投稿」ラベル付きで表示）
data/app.db          実行時に自動生成されるSQLite DB（初回起動時にシード投入）
render.yaml          Render用デプロイ設定
PLAN.md              公開までの残りステップ
```

## ローカルで動かす

Node.js 22.5以上が必要です（24推奨）。

```bash
cd sapotabi-public
ADMIN_TOKEN=好きな管理用パスワード node server.js
# → http://localhost:3000
```

環境変数:

| 変数 | 既定値 | 説明 |
|---|---|---|
| `PORT` | 3000 | 待ち受けポート |
| `ADMIN_TOKEN` | （空） | 管理者削除・通報一覧APIのトークン。未設定だと管理APIは無効 |
| `TURSO_DATABASE_URL` | （空） | TursoのDB URL（`libsql://...turso.io`）。`TURSO_AUTH_TOKEN` と両方あるとTursoモード |
| `TURSO_AUTH_TOKEN` | （空） | Tursoの認証トークン。**秘密情報。コードやGitHubに書かず、環境変数にだけ設定** |
| `DB_PATH` | `data/app.db` | ローカルモード時のSQLiteファイルの場所 |

## 機能

- スタジアム一覧・検索（スタジアム名／クラブ名／地域／旧名称・略称。例:「ヨドコウ」「味スタ」）
- スタジアム詳細（アクセス、アウェイ入場ゲート、ビジター席、ユニフォーム着用可否、再入場、帰りの情報、公式情報の確認日）
- 投稿一覧（全体フィード＋スタジアム別）
- 匿名投稿（ニックネーム、スタジアム、カテゴリ、タイトル、本文、評価、訪問日）
- いいね、通報
- 管理者: 通報一覧取得・投稿削除（`x-admin-token` ヘッダー）
- 安全対策: NGワードフィルタ、IPごとのレート制限（投稿5件/時）、文字数制限、HTMLエスケープ（XSS対策）

## API

| メソッド | パス | 説明 |
|---|---|---|
| GET | `/api/stadiums?q=検索語` | スタジアム一覧・検索 |
| GET | `/api/stadiums/:id` | スタジアム詳細＋投稿 |
| GET | `/api/posts?stadium_id=` | 投稿一覧 |
| POST | `/api/posts` | 投稿作成 |
| POST | `/api/posts/:id/like` | いいね |
| POST | `/api/posts/:id/report` | 通報 |
| GET | `/api/admin/reports` | 通報された投稿一覧（要トークン） |
| DELETE | `/api/posts/:id` | 投稿削除（要トークン） |

管理操作の例:

```bash
curl -H "x-admin-token: $ADMIN_TOKEN" https://<公開URL>/api/admin/reports
curl -X DELETE -H "x-admin-token: $ADMIN_TOKEN" https://<公開URL>/api/posts/123
```

## 無料で公開する手順（Turso + GitHub + Render）

投稿データは **Turso**（無料クラウドDB）に保存するので、Render無料枠でも投稿は消えません。
**アカウント作成はH.S本人が行う必要があります**（マルは代行できません）。

### スマホとPC、どっちでやる？

- アカウント作成（GitHub / Turso / Render）は**スマホのブラウザでも可能**
- ただし後半で「長いトークンをコピーして別の画面に貼る」作業が何回かあるので、**PCがあるとかなり楽**。スマホでやる場合は、コピーした文字列をメモアプリに一時保存してから貼ると失敗しにくい（作業が終わったらメモは消す）
- コードのpushはマルが手伝える。H.Sの作業は基本「アカウント作成」と「トークンのコピペ」だけ

### 手順1: Turso（投稿DB）

1. https://turso.tech を開き、「Sign up」→ GitHubアカウントで登録（先にGitHubを作ると楽。下記手順2）
2. ダッシュボードで「Create Database」→ 名前は `sapotabi`、リージョンは Tokyo（`nrt`）があればそれを選ぶ
3. 作成したDBの画面で **Database URL**（`libsql://sapotabi-xxxx.turso.io` のような文字列）をコピー → これが `TURSO_DATABASE_URL`
4. 同じDB画面の「Tokens」または「Create Token」からトークンを発行してコピー → これが `TURSO_AUTH_TOKEN`
   - ⚠️ トークンはパスワードと同じ秘密情報。**GitHubやコード、チャットに貼らない**。設定先はRenderの環境変数だけ

### 手順2: GitHub（コード置き場）

1. https://github.com でアカウント作成（メールアドレスとパスワード。スマホでも可）
2. リポジトリを作成（名前は `sapotabi`、PublicでOK。トークン類はコードに含まれていないので公開しても安全）
3. このフォルダの中身をpushする（マルに頼めば手順を案内・代行できる部分もある）

### 手順3: Render（サーバー）

1. https://render.com でアカウント作成（GitHub連携が簡単）
2. 「New +」→「Blueprint」で手順2のリポジトリを選ぶ（`render.yaml` が読まれる）
3. デプロイ時に環境変数の入力を求められるので、手順1でコピーした2つを貼る:
   - `TURSO_DATABASE_URL` = `libsql://...`
   - `TURSO_AUTH_TOKEN` = 発行したトークン
   - `ADMIN_TOKEN` は自動生成される。RenderのEnvironment画面で確認できるので、メモしておく（通報チェック・投稿削除に必要）
4. デプロイ完了後、`https://sapotabi-xxxx.onrender.com` のようなURLが発行される。スマホで開いて投稿テストをする
   - 初回起動時にテーブル作成とサンプル投稿35件の投入が自動で行われる（投稿が空のときだけ。再起動で重複投入はされない）

### 無料枠の注意

- Render無料枠は15分アクセスがないとスリープし、次のアクセスで起動に30秒ほどかかる（投稿データ自体はTursoにあるので消えない）
- Turso無料枠は個人利用には十分な容量・リクエスト数がある

### ローカルでTursoモードを試す場合

```bash
TURSO_DATABASE_URL=libsql://sapotabi-xxxx.turso.io \
TURSO_AUTH_TOKEN=<トークン> \
ADMIN_TOKEN=好きな管理用パスワード node server.js
# 起動ログに (db: turso) と出ればTursoモード
```

## サンプル投稿について

`data/sample-posts.json` の35件は試作品時代のダミーデータです。UIでは「サンプル投稿」ラベルを付けて表示しています。正式公開前に削除するか、実在の体験談に差し替えるか決めてください（PLAN.md参照）。
