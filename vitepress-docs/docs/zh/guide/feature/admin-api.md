# 管理员 API（OpenAPI / Swagger）

管理后台的所有操作都通过 Worker HTTP API 完成，因此可以在脚本、CI 或其他服务中自动化。Worker 提供 **OpenAPI 3.1** 文档，前端自带 **Swagger UI** 页面，可浏览接口并直接发送测试请求。

## 认证

每个 `/admin/*` 请求都要在 `x-admin-auth` 请求头中携带管理员密码。若站点设置了全局访问密码（`PASSWORDS`），还需携带 `x-custom-auth`。错误以纯文本返回，状态码为 4xx/5xx；携带 `x-lang: en` 可返回英文错误信息。

| 路径 | 请求头 |
| --- | --- |
| `/admin/*` | `x-admin-auth: <管理员密码>` |
| `/api/*` | `Authorization: Bearer <邮箱 JWT>` |
| `/user_api/*` | `x-user-token: <用户 JWT>` |
| `/admin/*`、角色限制 | `x-user-access-token: <GET /user_api/settings 返回的 access_token>` |
| （任意） | 设置了站点密码时：`x-custom-auth: <站点密码>` |

## Swagger UI

打开 `https://<你的前端>/api-docs/`（或 **管理控制台 → 系统 → API 文档**，或 **用户中心 → API 文档**）。页面会从 Worker 加载 `/open_api/openapi.json`。它使用与前端相同的 Worker（`VITE_API_BASE`，或运行时配置中的 `API_BASE`），因此前端与 Worker 不在同一域名时也能直接使用。若要加载其他 Worker，在顶部输入框填写其地址，或打开 `/api-docs/?api=https://<你的 worker>`。

页面按 API 分为多个标签页：**Mailbox API**（`/api/*`）、**User API**（`/user_api/*`）、**Admin API**（`/admin/*`）和 **Public API**（`/open_api/*`）。每个标签页的 **Authorize** 对话框只列出其接口需要的凭证，并会自动填入你在站点上的会话（当前地址、用户登录、管理员密码），因此可以直接使用 **Try it out**。只有以管理员身份登录时（管理员密码，或角色为 `ADMIN_USER_ROLE` 的用户）才会显示 Admin 和 Public 标签页。这只是在页面中隐藏，OpenAPI 文档本身仍然公开。注册相关接口（`/user_api/verify_code`、`/user_api/register`）同样只对管理员显示。

## 读取收件箱

无需事先知道邮件 id，按你持有的凭证选择接口：

| 凭证 | 接口 | 结果 |
| --- | --- | --- |
| 地址 JWT（Mailbox） | `GET /api/parsed_mails?limit=20&offset=0` | 该地址的收件箱，已解析，最新在前；`limit=1` 即最新一封 |
| 用户令牌 | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | 某个已绑定地址的收件箱（原始 MIME）。如需解析后的邮件，先用 `GET /user_api/bind_address_jwt/{address_id}` 获取其 JWT，再用第一行的接口 |
| 管理员密码 | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | 任意地址的收件箱（原始 MIME） |

每条结果的 `id` 即 `GET /api/parsed_mail/{mail_id}` 的 `mail_id`。

## 下载 OpenAPI 文档

该文档公开，无需凭据，可导入 Postman、Insomnia 或代码生成器。仓库中也保存了一份 `docs/openapi/openapi.json`（在 `worker/` 中运行 `node scripts/gen-openapi.mjs` 重新生成）。

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## 示例

先设置两个 shell 变量：

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### 一次调用创建邮箱并配置 Webhook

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

`webhook` 为可选字段，会在创建邮箱前校验：URL 无效时返回 400，且不会创建邮箱。需要 `ENABLE_WEBHOOK = true` 并绑定 `KV`。`/api/new_address` 同样支持该字段。

### 查询、查看与删除

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### 管理任意邮箱的 Webhook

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

### 用户与账户 Webhook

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

### 设置、角色、清理与发信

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

### 通过用户 API 设置账户 Webhook

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Webhook 层级

一封邮件最多会触发三种 Webhook，各自独立过滤：**管理员全局 Webhook**（`/admin/mail_webhook/settings`）、**邮箱 Webhook**（`/api/webhook/settings` 或 `/admin/address/{id}/webhook`），以及邮箱所绑定用户的 **账户 Webhook**（`/user_api/webhook/settings` 或 `/admin/users/{user_id}/webhook`）。详见 [配置 webhook](./webhook)。
