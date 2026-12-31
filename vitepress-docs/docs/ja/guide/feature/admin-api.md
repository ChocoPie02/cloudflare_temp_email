# 管理者 API（OpenAPI / Swagger）

管理コンソールの操作はすべて Worker の HTTP API を経由するため、スクリプトや CI、他のサービスから自動化できます。Worker は **OpenAPI 3.1** ドキュメントを公開し、フロントエンドには閲覧とテスト送信ができる **Swagger UI** ページが含まれます。

## 認証

すべての `/admin/*` リクエストで、管理者パスワードを `x-admin-auth` ヘッダーに付けて送信します。サイト全体のパスワード（`PASSWORDS`）がある場合は `x-custom-auth` も送ります。エラーは 4xx/5xx のプレーンテキストで返り、`x-lang: en` で英語になります。

| パス | ヘッダー |
| --- | --- |
| `/admin/*` | `x-admin-auth: <管理者パスワード>` |
| `/api/*` | `Authorization: Bearer <アドレス JWT>` |
| `/user_api/*` | `x-user-token: <ユーザー JWT>` |
| `/admin/*`、ロールの上限 | `x-user-access-token: <GET /user_api/settings の access_token>` |
| （すべて） | 設定時は `x-custom-auth: <サイトパスワード>` |

## Swagger UI

`https://<フロントエンド>/api-docs/`（または **管理コンソール → システム → API ドキュメント**、または **ユーザーセンター → API ドキュメント**）を開きます。ページは Worker から `/open_api/openapi.json` を読み込みます。フロントエンドと同じ Worker（`VITE_API_BASE`、またはランタイム設定の `API_BASE`）を使うため、ドメインが異なっていてもそのまま動作します。別の Worker を読み込むには、上部の入力欄に URL を入れるか、`/api-docs/?api=https://<worker>` を開いてください。

ページは API ごとのタブに分かれています：**Mailbox API**（`/api/*`）、**User API**（`/user_api/*`）、**Admin API**（`/admin/*`）、**Public API**（`/open_api/*`）。各タブの **Authorize** ダイアログにはそのルートが使う認証情報だけが表示され、サイトのセッション（現在のアドレス、ユーザーログイン、管理者パスワード）から自動入力されるので、すぐに **Try it out** を使えます。Admin と Public のタブは管理者としてログインしているとき（管理者パスワード、またはロールが `ADMIN_USER_ROLE` のユーザー）だけ表示されます。ページ上で隠すだけで、OpenAPI ドキュメント自体は公開のままです。登録用のルート（`/user_api/verify_code`、`/user_api/register`）も管理者にのみ表示されます。

## 受信箱を読む

メール id を先に知る必要はありません。持っている認証情報に合わせて選びます：

| 認証情報 | 呼び出し | 結果 |
| --- | --- | --- |
| アドレス JWT（Mailbox） | `GET /api/parsed_mails?limit=20&offset=0` | そのアドレスの受信箱（解析済み、新しい順）。`limit=1` で最新の 1 通 |
| ユーザートークン | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | 紐付けたアドレス 1 つの受信箱（生の MIME）。解析済みが必要なら `GET /user_api/bind_address_jwt/{address_id}` で JWT を取得し、1 行目を使います |
| 管理者パスワード | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | 任意のアドレスの受信箱（生の MIME） |

各項目の `id` が `GET /api/parsed_mail/{mail_id}` の `mail_id` です。

## OpenAPI ドキュメントのダウンロード

ドキュメントは公開されており認証は不要です。Postman、Insomnia、クライアント生成ツールに取り込めます。`docs/openapi/openapi.json` にもコピーがあります（`worker/` で `node scripts/gen-openapi.mjs` を実行して再生成）。

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## 例

まずシェル変数を 2 つ設定します：

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### アドレスと Webhook を 1 回の呼び出しで作成

```bash
curl -s -X POST "$API/admin/new_address" \
  -H "x-admin-auth: $ADMIN" -H "Content-Type: application/json" \
  -d '{
    "name": "support",
    "domain": "example.com",
    "enablePrefix": false,
    "webhook": {
      "enabled": true,
      "url": "https://hooks.example.com/mail",
      "body": "{\"to\":\"${to}\",\"subject\":\"${subject}\",\"text\":\"${parsedText}\"}"
    }
  }'
# => {"jwt":"...","address":"support@example.com","password":null,"address_id":12}
```

`webhook` は任意で、アドレス作成前に検証されます。URL が不正なら 400 を返し、何も作成されません。`ENABLE_WEBHOOK = true` と `KV` バインドが必要です。`/api/new_address` も同じフィールドを受け付けます。

### 一覧・参照・削除

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### 任意のアドレスの Webhook を管理

```bash
# read (configured=false means nothing is stored yet)
curl -s "$API/admin/address/12/webhook" -H "x-admin-auth: $ADMIN"
# create or replace; missing fields take the defaults
curl -s -X POST "$API/admin/address/12/webhook" \
  -H "x-admin-auth: $ADMIN" -H "Content-Type: application/json" \
  -d '{"enabled": true, "url": "https://hooks.example.com/mail"}'
# remove
curl -s -X DELETE "$API/admin/address/12/webhook" -H "x-admin-auth: $ADMIN"
```

### ユーザーとアカウント Webhook

```bash
# create a user together with its account webhook
curl -s -X POST "$API/admin/users" \
  -H "x-admin-auth: $ADMIN" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex of the password>",
       "webhook": {"enabled": true, "url": "https://hooks.example.com/alice"}}'
# bind an address to the user
curl -s -X POST "$API/admin/users/bind_address" \
  -H "x-admin-auth: $ADMIN" -H "Content-Type: application/json" \
  -d '{"user_email": "alice@example.com", "address": "support@example.com"}'
# read / replace / remove the account webhook of user 3
curl -s "$API/admin/users/3/webhook" -H "x-admin-auth: $ADMIN"
curl -s -X POST "$API/admin/users/3/webhook" -H "x-admin-auth: $ADMIN" \
  -H "Content-Type: application/json" -d '{"enabled": false}'
curl -s -X DELETE "$API/admin/users/3/webhook" -H "x-admin-auth: $ADMIN"
```

### 設定・ロール・クリーンアップ・送信

```bash
curl -s "$API/admin/account_settings" -H "x-admin-auth: $ADMIN"
curl -s -X POST "$API/admin/user_roles" -H "x-admin-auth: $ADMIN" \
  -H "Content-Type: application/json" -d '{"user_id": 3, "role_text": "vip"}'
curl -s -X POST "$API/admin/cleanup" -H "x-admin-auth: $ADMIN" \
  -H "Content-Type: application/json" -d '{"cleanType": "mails", "cleanDays": 30}'
curl -s -X POST "$API/admin/send_mail" -H "x-admin-auth: $ADMIN" \
  -H "Content-Type: application/json" \
  -d '{"from_mail": "support@example.com", "to_mail": "someone@gmail.com",
       "subject": "Hello", "content": "Hi", "is_html": false}'
```

### ユーザー API からアカウント Webhook を設定

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Webhook の階層

1 通のメールで最大 3 つの Webhook が、それぞれのフィルターで動作します：**管理者のグローバル Webhook**（`/admin/mail_webhook/settings`）、**アドレス Webhook**（`/api/webhook/settings` または `/admin/address/{id}/webhook`）、アドレスが紐付くユーザーの **アカウント Webhook**（`/user_api/webhook/settings` または `/admin/users/{user_id}/webhook`）。[Webhook の設定](./webhook) を参照してください。
