# API администратора (OpenAPI / Swagger)

Всё, что делает консоль администратора, идёт через HTTP API воркера, поэтому это можно автоматизировать из скриптов, CI или других сервисов. Воркер публикует документ **OpenAPI 3.1**, а во фронтенде есть страница **Swagger UI** для просмотра и тестовых запросов.

## Аутентификация

Передавайте пароль администратора в заголовке `x-admin-auth` в каждом запросе `/admin/*`. Если у сайта есть общий пароль (`PASSWORDS`), передавайте также `x-custom-auth`. Ошибки возвращаются простым текстом со статусом 4xx/5xx; с `x-lang: en` — на английском.

| Путь | Заголовок |
| --- | --- |
| `/admin/*` | `x-admin-auth: <пароль администратора>` |
| `/api/*` | `Authorization: Bearer <JWT адреса>` |
| `/user_api/*` | `x-user-token: <JWT пользователя>` |
| `/admin/*`, лимиты роли | `x-user-access-token: <access_token из GET /user_api/settings>` |
| (любой) | `x-custom-auth: <пароль сайта>`, если задан |

## Swagger UI

Откройте `https://<ваш-фронтенд>/api-docs/` (или **Консоль администратора → Система → Документация API** или **Центр пользователя → Документация API**). Страница загружает `/open_api/openapi.json` с воркера. Она использует тот же воркер, что и фронтенд (`VITE_API_BASE` или `API_BASE` в конфигурации времени выполнения), поэтому работает и когда фронтенд и воркер на разных доменах. Чтобы загрузить другой воркер, введите его URL в поле сверху или откройте `/api-docs/?api=https://<ваш-воркер>`.

На странице по вкладке на каждый API: **Mailbox API** (`/api/*`), **User API** (`/user_api/*`), **Admin API** (`/admin/*`) и **Public API** (`/open_api/*`). Диалог **Authorize** каждой вкладки показывает только те учётные данные, которые читают её маршруты, и заполняет их из вашей сессии на сайте (текущий адрес, вход пользователя, пароль администратора), поэтому **Try it out** работает сразу. Вкладки Admin и Public видны только после входа как администратор (пароль администратора или пользователь с ролью `ADMIN_USER_ROLE`). Они лишь скрыты на странице: сам документ OpenAPI остаётся публичным. Маршруты регистрации (`/user_api/verify_code`, `/user_api/register`) тоже видны только администраторам.

## Чтение ящика

Знать id письма заранее не нужно. Выберите вызов по вашим учётным данным:

| Учётные данные | Вызов | Результат |
| --- | --- | --- |
| JWT адреса (Mailbox) | `GET /api/parsed_mails?limit=20&offset=0` | ящик этого адреса, разобранный, новые сверху; `limit=1` — последнее письмо |
| токен пользователя | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | ящик одного привязанного адреса (сырой MIME). Для разобранных писем получите его JWT через `GET /user_api/bind_address_jwt/{address_id}` и используйте первую строку |
| пароль администратора | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | ящик любого адреса (сырой MIME) |

`id` каждого элемента — это `mail_id` для `GET /api/parsed_mail/{mail_id}`.

## Скачать документ OpenAPI

Документ публичный и не требует учётных данных. Импортируйте его в Postman, Insomnia или генератор клиентов. Копия лежит в `docs/openapi/openapi.json` (пересоздать: `node scripts/gen-openapi.mjs` в `worker/`).

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## Примеры

Сначала задайте две переменные оболочки:

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### Создать адрес вместе с вебхуком одним вызовом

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

`webhook` необязателен и проверяется до создания адреса: при неверном URL вернётся 400, и ничего не создаётся. Нужны `ENABLE_WEBHOOK = true` и привязка `KV`. `/api/new_address` принимает то же поле.

### Список, просмотр и удаление

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### Управление вебхуком любого адреса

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

### Пользователи и вебхуки аккаунта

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

### Настройки, роли, очистка и отправка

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

### Вебхук аккаунта через пользовательский API

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Уровни вебхуков

Для одного письма могут сработать три вебхука, у каждого свой фильтр: **глобальный вебхук администратора** (`/admin/mail_webhook/settings`), **вебхук адреса** (`/api/webhook/settings` или `/admin/address/{id}/webhook`) и **вебхук аккаунта** пользователя, к которому привязан адрес (`/user_api/webhook/settings` или `/admin/users/{user_id}/webhook`). См. [Настройка вебхука](./webhook).
