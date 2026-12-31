# 管理員 API（OpenAPI / Swagger）

管理後台的所有操作都透過 Worker HTTP API 完成，因此可在腳本、CI 或其他服務中自動化。Worker 提供 **OpenAPI 3.1** 文件，前端內建 **Swagger UI** 頁面，可瀏覽介面並直接送出測試請求。

## 驗證

每個 `/admin/*` 請求都要在 `x-admin-auth` 標頭中帶上管理員密碼。若站點設定了全域存取密碼（`PASSWORDS`），也需帶上 `x-custom-auth`。錯誤以純文字回傳，狀態碼為 4xx/5xx；帶上 `x-lang: en` 可取得英文錯誤訊息。

| 路徑 | 標頭 |
| --- | --- |
| `/admin/*` | `x-admin-auth: <管理員密碼>` |
| `/api/*` | `Authorization: Bearer <信箱 JWT>` |
| `/user_api/*` | `x-user-token: <使用者 JWT>` |
| `/admin/*`、角色限制 | `x-user-access-token: <GET /user_api/settings 回傳的 access_token>` |
| （任意） | 設定站點密碼時：`x-custom-auth: <站點密碼>` |

## Swagger UI

開啟 `https://<你的前端>/api-docs/`（或 **管理控制台 → 系統 → API 文件**，或 **使用者中心 → API 文件**）。頁面會從 Worker 載入 `/open_api/openapi.json`。它使用與前端相同的 Worker（`VITE_API_BASE`，或執行時設定中的 `API_BASE`），因此前端與 Worker 不在同一網域時也能直接使用。若要載入其他 Worker，請在上方輸入框填入其位址，或開啟 `/api-docs/?api=https://<你的 worker>`。

頁面依 API 分為多個分頁：**Mailbox API**（`/api/*`）、**User API**（`/user_api/*`）、**Admin API**（`/admin/*`）與 **Public API**（`/open_api/*`）。每個分頁的 **Authorize** 對話框只列出其介面需要的憑證，並會自動填入你在網站上的工作階段（目前地址、使用者登入、管理員密碼），因此可以直接使用 **Try it out**。只有以管理員身分登入時（管理員密碼，或角色為 `ADMIN_USER_ROLE` 的使用者）才會顯示 Admin 與 Public 分頁。這只是在頁面中隱藏，OpenAPI 文件本身仍然公開。註冊相關介面（`/user_api/verify_code`、`/user_api/register`）同樣只對管理員顯示。

## 讀取收件匣

不需要事先知道郵件 id，依你持有的憑證選擇介面：

| 憑證 | 介面 | 結果 |
| --- | --- | --- |
| 地址 JWT（Mailbox） | `GET /api/parsed_mails?limit=20&offset=0` | 該地址的收件匣，已解析，最新在前；`limit=1` 即最新一封 |
| 使用者權杖 | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | 某個已綁定地址的收件匣（原始 MIME）。如需解析後的郵件，先用 `GET /user_api/bind_address_jwt/{address_id}` 取得其 JWT，再用第一列的介面 |
| 管理員密碼 | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | 任意地址的收件匣（原始 MIME） |

每筆結果的 `id` 即 `GET /api/parsed_mail/{mail_id}` 的 `mail_id`。

## 下載 OpenAPI 文件

此文件公開，不需憑證，可匯入 Postman、Insomnia 或程式碼產生器。儲存庫中也保存一份 `docs/openapi/openapi.json`（在 `worker/` 執行 `node scripts/gen-openapi.mjs` 重新產生）。

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## 範例

先設定兩個 shell 變數：

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### 一次呼叫建立信箱並設定 Webhook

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

`webhook` 為選填，會在建立信箱前驗證：URL 無效時回傳 400，且不會建立信箱。需要 `ENABLE_WEBHOOK = true` 並綁定 `KV`。`/api/new_address` 也支援此欄位。

### 查詢、檢視與刪除

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### 管理任一信箱的 Webhook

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

### 使用者與帳戶 Webhook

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

### 設定、角色、清理與寄信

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

### 透過使用者 API 設定帳戶 Webhook

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Webhook 層級

一封郵件最多會觸發三種 Webhook，各自獨立篩選：**管理員全域 Webhook**（`/admin/mail_webhook/settings`）、**信箱 Webhook**（`/api/webhook/settings` 或 `/admin/address/{id}/webhook`），以及信箱所綁定使用者的 **帳戶 Webhook**（`/user_api/webhook/settings` 或 `/admin/users/{user_id}/webhook`）。詳見 [設定 Webhook](./webhook)。
