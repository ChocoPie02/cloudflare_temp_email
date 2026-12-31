# Admin-API (OpenAPI / Swagger)

Alles, was die Admin-Konsole tut, läuft über die HTTP-API des Workers – du kannst es also per Skript, CI oder aus anderen Diensten automatisieren. Der Worker veröffentlicht ein **OpenAPI-3.1**-Dokument, und das Frontend liefert eine **Swagger-UI**-Seite zum Durchsuchen und Testen.

## Authentifizierung

Sende das Admin-Passwort bei jeder `/admin/*`-Anfrage im Header `x-admin-auth`. Hat die Seite ein globales Zugangspasswort (`PASSWORDS`), sende zusätzlich `x-custom-auth`. Fehler kommen als Klartext mit 4xx/5xx; mit `x-lang: en` auf Englisch.

| Pfad | Header |
| --- | --- |
| `/admin/*` | `x-admin-auth: <Admin-Passwort>` |
| `/api/*` | `Authorization: Bearer <Adress-JWT>` |
| `/user_api/*` | `x-user-token: <Benutzer-JWT>` |
| `/admin/*`, Rollenlimits | `x-user-access-token: <access_token aus GET /user_api/settings>` |
| (alle) | `x-custom-auth: <Seitenpasswort>`, falls gesetzt |

## Swagger UI

Öffne `https://<dein-frontend>/api-docs/` (oder **Admin-Konsole → System → API-Dokumentation** oder **Benutzerzentrum → API-Dokumentation**). Die Seite lädt `/open_api/openapi.json` vom Worker. Sie nutzt denselben Worker wie das Frontend (`VITE_API_BASE` oder `API_BASE` in der Laufzeitkonfiguration) und funktioniert daher auch, wenn Frontend und Worker auf verschiedenen Domains liegen. Für einen anderen Worker trage oben dessen URL ein oder öffne `/api-docs/?api=https://<dein-worker>`.

Die Seite hat einen Tab pro API: **Mailbox API** (`/api/*`), **User API** (`/user_api/*`), **Admin API** (`/admin/*`) und **Public API** (`/open_api/*`). Der **Authorize**-Dialog jedes Tabs zeigt nur die Zugangsdaten, die seine Routen lesen, und füllt sie aus deiner Sitzung auf der Seite aus (aktuelle Adresse, Benutzer-Login, Admin-Passwort), sodass **Try it out** sofort funktioniert. Die Tabs Admin und Public erscheinen nur, wenn du als Admin angemeldet bist (Admin-Passwort oder ein Benutzer mit der Rolle `ADMIN_USER_ROLE`). Sie werden nur auf der Seite ausgeblendet: Das OpenAPI-Dokument selbst bleibt öffentlich. Die Registrierungsrouten (`/user_api/verify_code`, `/user_api/register`) sehen ebenfalls nur Admins.

## Ein Postfach lesen

Eine Mail-ID musst du vorher nie kennen. Wähle den Aufruf passend zu deinem Zugang:

| Zugang | Aufruf | Ergebnis |
| --- | --- | --- |
| Adress-JWT (Mailbox) | `GET /api/parsed_mails?limit=20&offset=0` | das Postfach dieser Adresse, geparst, neueste zuerst; `limit=1` ist die neueste Mail |
| Benutzer-Token | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | das Postfach einer verknüpften Adresse (rohes MIME). Für geparste Mails hol dir ihr JWT mit `GET /user_api/bind_address_jwt/{address_id}` und nutze die erste Zeile |
| Admin-Passwort | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | das Postfach jeder Adresse (rohes MIME) |

Die `id` jedes Eintrags ist die `mail_id` für `GET /api/parsed_mail/{mail_id}`.

## OpenAPI-Dokument herunterladen

Das Dokument ist öffentlich und braucht keine Zugangsdaten. Importiere es in Postman, Insomnia oder einen Client-Generator. Eine Kopie liegt unter `docs/openapi/openapi.json` (neu erzeugen mit `node scripts/gen-openapi.mjs` in `worker/`).

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## Beispiele

Setze zuerst zwei Shell-Variablen:

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### Adresse samt Webhook in einem Aufruf anlegen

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

`webhook` ist optional und wird vor dem Anlegen geprüft: Eine ungültige URL ergibt 400, und es wird nichts angelegt. Erfordert `ENABLE_WEBHOOK = true` und die `KV`-Bindung. `/api/new_address` akzeptiert dasselbe Feld.

### Auflisten, ansehen und löschen

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### Webhook beliebiger Adressen verwalten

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

### Benutzer und Konto-Webhooks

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

### Einstellungen, Rollen, Bereinigung und Versand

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

### Konto-Webhook über die Benutzer-API

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Webhook-Ebenen

Für eine E-Mail können drei Webhooks auslösen, jeder mit eigenem Filter: der **globale Admin-Webhook** (`/admin/mail_webhook/settings`), der **Adress-Webhook** (`/api/webhook/settings` oder `/admin/address/{id}/webhook`) und der **Konto-Webhook** des verknüpften Benutzers (`/user_api/webhook/settings` oder `/admin/users/{user_id}/webhook`). Siehe [Webhooks einrichten](./webhook).
