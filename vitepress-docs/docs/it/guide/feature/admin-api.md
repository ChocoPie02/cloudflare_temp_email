# API di amministrazione (OpenAPI / Swagger)

Tutto ciò che fa la console di amministrazione passa per l’API HTTP del worker, quindi puoi automatizzarlo da script, CI o altri servizi. Il worker pubblica un documento **OpenAPI 3.1** e il frontend include una pagina **Swagger UI** per consultarlo e inviare richieste di prova.

## Autenticazione

Invia la password di amministrazione nell’header `x-admin-auth` in ogni richiesta `/admin/*`. Se il sito ha una password globale (`PASSWORDS`), invia anche `x-custom-auth`. Gli errori sono testo semplice con stato 4xx/5xx; con `x-lang: en` arrivano in inglese.

| Percorso | Header |
| --- | --- |
| `/admin/*` | `x-admin-auth: <password admin>` |
| `/api/*` | `Authorization: Bearer <JWT dell’indirizzo>` |
| `/user_api/*` | `x-user-token: <JWT utente>` |
| `/admin/*`, limiti del ruolo | `x-user-access-token: <access_token di GET /user_api/settings>` |
| (tutti) | `x-custom-auth: <password del sito>` se impostata |

## Swagger UI

Apri `https://<tuo-frontend>/api-docs/` (oppure **Console di amministrazione → Sistema → Documentazione API** oppure **Centro utente → Documentazione API**). La pagina carica `/open_api/openapi.json` dal worker. Usa lo stesso worker del frontend (`VITE_API_BASE` o `API_BASE` nella configurazione runtime), quindi funziona anche se frontend e worker sono su domini diversi. Per caricare un altro worker, inserisci il suo URL in alto o apri `/api-docs/?api=https://<tuo-worker>`.

La pagina ha una scheda per API: **Mailbox API** (`/api/*`), **User API** (`/user_api/*`), **Admin API** (`/admin/*`) e **Public API** (`/open_api/*`). La finestra **Authorize** di ogni scheda elenca solo le credenziali lette dalle sue route, e le compila dalla tua sessione sul sito (indirizzo corrente, accesso utente, password admin), quindi **Try it out** funziona subito. Le schede Admin e Public compaiono solo se hai effettuato l’accesso come admin (password admin o un utente con ruolo `ADMIN_USER_ROLE`). Sono solo nascoste nella pagina: il documento OpenAPI resta pubblico. Anche le route di registrazione (`/user_api/verify_code`, `/user_api/register`) sono elencate solo per gli admin.

## Leggere una casella

Non serve mai conoscere prima un id di mail. Scegli la chiamata in base alla tua credenziale:

| Credenziale | Chiamata | Risultato |
| --- | --- | --- |
| JWT dell’indirizzo (Mailbox) | `GET /api/parsed_mails?limit=20&offset=0` | la casella di quell’indirizzo, analizzata, dalla più recente; `limit=1` è l’ultima mail |
| token utente | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | la casella di un indirizzo collegato (MIME grezzo). Per mail analizzate, ottieni il suo JWT con `GET /user_api/bind_address_jwt/{address_id}` e usa la prima riga |
| password admin | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | la casella di qualsiasi indirizzo (MIME grezzo) |

L’`id` di ogni elemento è il `mail_id` di `GET /api/parsed_mail/{mail_id}`.

## Scaricare il documento OpenAPI

Il documento è pubblico e non richiede credenziali. Importalo in Postman, Insomnia o in un generatore di client. Una copia è in `docs/openapi/openapi.json` (rigenerala con `node scripts/gen-openapi.mjs` in `worker/`).

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## Esempi

Imposta prima due variabili di shell:

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### Creare un indirizzo con il suo webhook in una sola chiamata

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

`webhook` è facoltativo e viene validato prima della creazione: un URL non valido restituisce 400 e non viene creato nulla. Richiede `ENABLE_WEBHOOK = true` e il binding `KV`. `/api/new_address` accetta lo stesso campo.

### Elencare, consultare ed eliminare

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### Gestire il webhook di qualsiasi indirizzo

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

### Utenti e webhook dell’account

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

### Impostazioni, ruoli, pulizia e invio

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

### Webhook dell’account dall’API utente

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Livelli di webhook

Per una email possono attivarsi tre webhook, ciascuno con il proprio filtro: il **webhook admin globale** (`/admin/mail_webhook/settings`), il **webhook dell’indirizzo** (`/api/webhook/settings` o `/admin/address/{id}/webhook`) e il **webhook dell’account** dell’utente collegato (`/user_api/webhook/settings` o `/admin/users/{user_id}/webhook`). Vedi [Configurare un webhook](./webhook).
