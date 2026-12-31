# Admin API (OpenAPI / Swagger)

Everything the admin console does goes through the worker HTTP API, so you can automate it from scripts, CI jobs or other services. The worker publishes an **OpenAPI 3.1** document of the API, and the frontend ships a **Swagger UI** page to browse it and send test requests.

## Authentication

Send the admin password in the `x-admin-auth` header on every `/admin/*` request. If the site has a global access password (`PASSWORDS`), also send `x-custom-auth`. Errors are plain text with a 4xx/5xx status; send `x-lang: en` to get them in English.

| Path | Header |
| --- | --- |
| `/admin/*` | `x-admin-auth: <admin password>` |
| `/api/*` | `Authorization: Bearer <address JWT>` |
| `/user_api/*` | `x-user-token: <user JWT>` |
| `/admin/*`, role limits | `x-user-access-token: <access_token from GET /user_api/settings>` |
| (any) | `x-custom-auth: <site password>` if set |

## Swagger UI

Open `https://<your-frontend>/api-docs/` (or **Admin console → System → API docs** or **User center → API docs**). The page loads `/open_api/openapi.json` from the worker. It uses the same worker as the frontend (`VITE_API_BASE`, or `API_BASE` in the runtime config), so it also works when the frontend and worker are on different domains. To load another worker, enter its URL in the box at the top, or open `/api-docs/?api=https://<your-worker>`.

The page has one tab per API: **Mailbox API** (`/api/*`), **User API** (`/user_api/*`), **Admin API** (`/admin/*`) and **Public API** (`/open_api/*`). The **Authorize** dialog of each tab only lists the credentials its routes read, and they are filled in from your session on the site (current address, user login, admin password), so **Try it out** works right away. The Admin and Public tabs are only shown when you are logged in as admin (admin password, or a user whose role is `ADMIN_USER_ROLE`). They are only hidden in the page: the OpenAPI document itself stays public. The sign-up routes (`/user_api/verify_code`, `/user_api/register`) are also only listed for admins.

## Read an inbox

You never need to know a mail id first. Pick the call for the credential you have:

| Credential | Call | Result |
| --- | --- | --- |
| the address JWT (Mailbox) | `GET /api/parsed_mails?limit=20&offset=0` | the inbox of that address, parsed, newest first; `limit=1` is the latest mail |
| user token | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | the inbox of one bound address (raw MIME). For parsed mails, get its JWT with `GET /user_api/bind_address_jwt/{address_id}`, then use the first row |
| admin password | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | the inbox of any address (raw MIME) |

The `id` of each item is the `mail_id` for `GET /api/parsed_mail/{mail_id}`.

## Download the OpenAPI document

The document is public and needs no credential. Import it into Postman, Insomnia, or a client generator. A copy is also committed at `docs/openapi/openapi.json` (regenerate with `node scripts/gen-openapi.mjs` in `worker/`).

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## Examples

Set two shell variables first:

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### Create an address with its webhook in one call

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

`webhook` is optional. It is validated before the address is created, so an invalid URL returns 400 and nothing is created. Needs `ENABLE_WEBHOOK = true` and the `KV` binding. `/api/new_address` accepts the same field.

### List, inspect and delete

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### Manage the webhook of any address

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

### Users and account webhooks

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

### Settings, roles, cleanup and sending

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

### Account webhook from the user API

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Webhook levels

Three webhooks can fire for one email, each with its own filter: the **global admin webhook** (`/admin/mail_webhook/settings`), the **address webhook** (`/api/webhook/settings` or `/admin/address/{id}/webhook`), and the **account webhook** of the user the address is bound to (`/user_api/webhook/settings` or `/admin/users/{user_id}/webhook`). See [Configure Webhook](./webhook).
