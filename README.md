# Jリーグ遠征掲示板 公開版MVP

Jリーグのアウェイ遠征情報サービス「Jリーグ遠征掲示板」（2026-12-17改名）の公開用MVP。
実際に観戦に行ったサポーターがニックネームだけで匿名投稿でき、誰でも自由に読めます。

## 構成

- **Node.js 標準ライブラリのみ**（依存パッケージなし、ビルド不要）
  - HTTPサーバー: `node:http`
  - 投稿DB: 環境変数で自動切替
    - `DATABASE_URL` あり → **Neon**（無料PostgresクラウドDB、serverless HTTP query API。投稿が永続化される）
    - `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` あり → Turso（libSQL HTTP API。予備の選択肢として残置）
    - どちらもなし → ローカルの `node:sqlite`（Node 22.5+ で利用可。設定ゼロで動く）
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
| `DATABASE_URL` | （空） | Neonの接続文字列（`postgresql://...neon.tech/...`）。あるとNeonモード。**秘密情報。コードやGitHub、チャットに書かず、環境変数にだけ設定** |
| `TURSO_DATABASE_URL` | （空） | （予備）TursoのDB URL。`DATABASE_URL` がなく `TURSO_AUTH_TOKEN` と両方あるとTursoモード |
| `TURSO_AUTH_TOKEN` | （空） | （予備）Tursoの認証トークン。**秘密情報** |
| `DB_PATH` | `data/app.db` | ローカルモード時のSQLiteファイルの場所 |

## 機能

- スタジアム一覧・検索（スタジアム名／クラブ名／地域／旧名称・略称。例:「ヨドコウ」「味スタ」）
- スタジアム詳細（アクセス、アウェイ入場ゲート、ビジター席、ユニフォーム着用可否、再入場、帰りの情報、公式情報の確認日）
- 投稿一覧（全体フィード＋スタジアム別）
- 匿名投稿（ニックネーム、スタジアム、カテゴリ、タイトル、本文、評価、訪問日）
- いいね、通報
- 管理者: 管理画面（`#/admin`）から通報一覧の確認・投稿の個別削除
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

### 管理画面の使い方（運営者向け）

ブラウザで公開URLの末尾に `#/admin` を付けたページ（フッターの「管理」リンクからも行けます）を開きます。

1. RenderのEnvironment画面で確認した `ADMIN_TOKEN` の値を入力する
2. 「通報された投稿を表示」で通報のある投稿を確認する。「最近の投稿を表示」では新着投稿の一覧も見られます
3. 消したい投稿の「この投稿を削除」を押し、確認ダイアログでOKすると削除されます（1件ずつの削除のみ。一括削除はありません）

トークンはブラウザのタブ内（sessionStorage）にだけ保存され、タブを閉じると消えます。URLやコード、チャットには貼らないでください。使い終わったら「トークンを消去」もできます。

APIで直接操作する場合の例:

```bash
curl -H "x-admin-token: $ADMIN_TOKEN" https://<公開URL>/api/admin/reports
curl -X DELETE -H "x-admin-token: $ADMIN_TOKEN" https://<公開URL>/api/posts/123
```

## 無料で公開する手順（Neon + GitHub + Render）

投稿データは **Neon**（無料PostgresクラウドDB）に保存するので、Render無料枠でも投稿は消えません。
**アカウント作成はH.S本人が行う必要があります**（マルは代行できません）。

> 当初Tursoを使う予定でしたが、アカウントでデータベース／グループ作成がエラーになったため、
> 2026-12-14にNeonへ切り替えました。Tursoのコードは予備として残しています。

### スマホとPC、どっちでやる？

- アカウント作成（GitHub / Neon / Render）は**スマホのブラウザでも可能**
- ただし後半で「長い接続文字列をコピーして別の画面に貼る」作業があるので、**PCがあるとかなり楽**。スマホでやる場合は、コピーした文字列をメモアプリに一時保存してから貼ると失敗しにくい（作業が終わったらメモは消す）
- H.Sの作業は基本「アカウント作成」と「接続文字列のコピペ」だけ

### 手順1: GitHub（コード置き場）

1. https://github.com でアカウント作成（個人のメールアドレス推奨。大学メールは卒業後に使えなくなる可能性がある）
2. リポジトリを作成（名前は `sapotabi`、PublicでOK。秘密情報はコードに含まれていないので公開しても安全）
3. このフォルダの中身をアップロードする（リポジトリ画面の「Add file」→「Upload files」に中身をドラッグ＆ドロップ）

### 手順2: Neon（投稿DB）

1. https://neon.tech を開き、「Sign up」→ GitHubアカウントで登録（手順1のGitHubで連携ログイン）
2. 「Create project」でプロジェクトを作成: 名前は `sapotabi`、リージョンは Singapore（`ap-southeast-1`）か Tokyo が選べたらそれ
3. プロジェクト画面の「Connect」／接続文字列（Connection string）を表示し、`postgresql://...neon.tech/...` で始まる文字列をコピー → これが `DATABASE_URL`
   - ⚠️ 接続文字列にはパスワードが含まれる秘密情報。**GitHubやコード、チャットに貼らない**。設定先はRenderの環境変数だけ
   - `-pooler` 付きのホスト名でもそのままでOK（アプリ側でHTTPクエリ用に自動変換する）

### 手順3: Render（サーバー）

1. https://render.com でアカウント作成（GitHub連携が簡単）
2. 「New +」→「Blueprint」で手順1のリポジトリを選ぶ（`render.yaml` が読まれる）
3. デプロイ時に環境変数の入力を求められるので、手順2でコピーした接続文字列を貼る:
   - `DATABASE_URL` = `postgresql://...`
   - `ADMIN_TOKEN` は自動生成される。RenderのEnvironment画面で確認できるので、メモしておく（通報チェック・投稿削除に必要）
4. デプロイ完了後、`https://sapotabi-xxxx.onrender.com` のようなURLが発行される。スマホで開いて投稿テストをする
   - 初回起動時にテーブル作成とサンプル投稿35件の投入が自動で行われる（投稿が空のときだけ。再起動で重複投入はされない）

### 無料枠の注意

- Render無料枠は15分アクセスがないとスリープし、次のアクセスで起動に30秒ほどかかる（投稿データ自体はNeonにあるので消えない）
- Neon無料枠は個人利用には十分な容量がある。しばらく使わないとDBも自動でスリープするが、次のクエリで自動復帰する

### ローカルでNeonモードを試す場合

```bash
DATABASE_URL='postgresql://...neon.tech/...' \
ADMIN_TOKEN=好きな管理用パスワード node server.js
# 起動ログに (db: neon) と出ればNeonモード
```

## サンプル投稿について

`data/sample-posts.json` の35件は試作品時代のダミーデータです。UIでは「サンプル投稿」ラベルを付けて表示しています。正式公開前に削除するか、実在の体験談に差し替えるか決めてください（PLAN.md参照）。
