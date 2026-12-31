# API de administración (OpenAPI / Swagger)

Todo lo que hace la consola de administración pasa por la API HTTP del worker, así que puedes automatizarlo desde scripts, CI u otros servicios. El worker publica un documento **OpenAPI 3.1** y el frontend incluye una página **Swagger UI** para explorarlo y enviar pruebas.

## Autenticación

Envía la contraseña de administrador en la cabecera `x-admin-auth` en cada petición `/admin/*`. Si el sitio tiene contraseña global (`PASSWORDS`), envía también `x-custom-auth`. Los errores llegan como texto plano con estado 4xx/5xx; usa `x-lang: en` para recibirlos en inglés.

| Ruta | Cabecera |
| --- | --- |
| `/admin/*` | `x-admin-auth: <contraseña de admin>` |
| `/api/*` | `Authorization: Bearer <JWT de la dirección>` |
| `/user_api/*` | `x-user-token: <JWT del usuario>` |
| `/admin/*`, límites del rol | `x-user-access-token: <access_token de GET /user_api/settings>` |
| (cualquiera) | `x-custom-auth: <contraseña del sitio>` si existe |

## Swagger UI

Abre `https://<tu-frontend>/api-docs/` (o **Consola de administración → Sistema → Documentación de la API** o **Centro de usuario → Documentación de la API**). La página carga `/open_api/openapi.json` desde el worker. Usa el mismo worker que el frontend (`VITE_API_BASE` o `API_BASE` en la configuración en tiempo de ejecución), así que también funciona si frontend y worker están en dominios distintos. Para cargar otro worker, escribe su URL arriba o abre `/api-docs/?api=https://<tu-worker>`.

La página tiene una pestaña por API: **Mailbox API** (`/api/*`), **User API** (`/user_api/*`), **Admin API** (`/admin/*`) y **Public API** (`/open_api/*`). El diálogo **Authorize** de cada pestaña solo muestra las credenciales que leen sus rutas, y se rellenan con tu sesión del sitio (dirección actual, inicio de sesión de usuario, contraseña de administrador), así que **Try it out** funciona al instante. Las pestañas Admin y Public solo aparecen si has iniciado sesión como administrador (contraseña de administrador o un usuario con el rol `ADMIN_USER_ROLE`). Solo se ocultan en la página: el documento OpenAPI sigue siendo público. Las rutas de registro (`/user_api/verify_code`, `/user_api/register`) también solo se muestran a administradores.

## Leer un buzón

Nunca necesitas conocer antes un id de correo. Elige la llamada según tu credencial:

| Credencial | Llamada | Resultado |
| --- | --- | --- |
| JWT de la dirección (Mailbox) | `GET /api/parsed_mails?limit=20&offset=0` | el buzón de esa dirección, analizado, más reciente primero; `limit=1` es el último correo |
| token de usuario | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | el buzón de una dirección vinculada (MIME en bruto). Para correos analizados, obtén su JWT con `GET /user_api/bind_address_jwt/{address_id}` y usa la primera fila |
| contraseña de administrador | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | el buzón de cualquier dirección (MIME en bruto) |

El `id` de cada elemento es el `mail_id` de `GET /api/parsed_mail/{mail_id}`.

## Descargar el documento OpenAPI

El documento es público y no requiere credenciales. Impórtalo en Postman, Insomnia o un generador de clientes. Hay una copia en `docs/openapi/openapi.json` (regenérala con `node scripts/gen-openapi.mjs` en `worker/`).

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## Ejemplos

Define primero dos variables de shell:

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### Crear una dirección con su webhook en una sola llamada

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

`webhook` es opcional y se valida antes de crear la dirección: una URL no válida devuelve 400 y no se crea nada. Requiere `ENABLE_WEBHOOK = true` y el binding `KV`. `/api/new_address` acepta el mismo campo.

### Listar, consultar y eliminar

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### Gestionar el webhook de cualquier dirección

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

### Usuarios y webhooks de cuenta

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

### Ajustes, roles, limpieza y envío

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

### Webhook de cuenta desde la API de usuario

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Niveles de webhook

Un correo puede disparar tres webhooks, cada uno con su filtro: el **webhook global de admin** (`/admin/mail_webhook/settings`), el **webhook de la dirección** (`/api/webhook/settings` o `/admin/address/{id}/webhook`) y el **webhook de cuenta** del usuario vinculado (`/user_api/webhook/settings` o `/admin/users/{user_id}/webhook`). Consulta [Configurar webhooks](./webhook).
