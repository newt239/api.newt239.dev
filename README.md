# api.newt239.dev

## develop

```bash
pnpm dev
```

## deploy

```bash
npx wrangler deploy
```

## 環境変数

ローカル開発では `.dev.vars` に記述する。Workers 本番環境へはコマンド経由で登録する。

### 登録

```bash
npx wrangler secret put SOMETHING_API_TOKEN
```

テーマ生成で使う secret は次のとおり。

- `GEMINI_API_KEY`: [Google AI Studio](https://aistudio.google.com/api-keys) で発行する Gemini API のキー

管理 API で使う secret は次のとおり。

- `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`: GitHub OAuth App（callback は `https://api.newt239.dev/auth/github/callback`）
- `GITHUB_DISPATCH_TOKEN`: newt239/newt239.dev の Actions に read/write 権限を持つ fine-grained PAT

### 一覧・削除

```bash
npx wrangler secret list
npx wrangler secret delete SOMETHING_API_TOKEN
```

## d1 migration

### local

```bash
npx wrangler d1 execute newt239.dev --local --file=./db/schema.sql
```

```bash
npx wrangler d1 execute newt239.dev --local --command='SELECT * FROM themes'
```

### remote

```bash
npx wrangler d1 execute newt239.dev --remote --file=./db/schema.sql
npx wrangler d1 execute newt239.dev --remote --file=./db/0001_works_timeline_sessions.sql
npx wrangler d1 execute newt239.dev --remote --file=./db/0002_articles.sql
npx wrangler d1 execute newt239.dev --remote --file=./db/0003_slides.sql
```

## r2

```bash
npx wrangler r2 bucket create newt239-dev-images
```
