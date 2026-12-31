# API d’administration (OpenAPI / Swagger)

Tout ce que fait la console d’administration passe par l’API HTTP du worker : vous pouvez donc l’automatiser depuis des scripts, une CI ou d’autres services. Le worker publie un document **OpenAPI 3.1** et le frontend fournit une page **Swagger UI** pour le parcourir et envoyer des requêtes de test.

## Authentification

Envoyez le mot de passe administrateur dans l’en-tête `x-admin-auth` pour chaque requête `/admin/*`. Si le site a un mot de passe global (`PASSWORDS`), envoyez aussi `x-custom-auth`. Les erreurs sont du texte brut avec un statut 4xx/5xx ; `x-lang: en` les renvoie en anglais.

| Chemin | En-tête |
| --- | --- |
| `/admin/*` | `x-admin-auth: <mot de passe admin>` |
| `/api/*` | `Authorization: Bearer <JWT de l’adresse>` |
| `/user_api/*` | `x-user-token: <JWT utilisateur>` |
| `/admin/*`, limites du rôle | `x-user-access-token: <access_token de GET /user_api/settings>` |
| (tous) | `x-custom-auth: <mot de passe du site>` si défini |

## Swagger UI

Ouvrez `https://<votre-frontend>/api-docs/` (ou **Console d’administration → Système → Documentation API** ou **Espace utilisateur → Documentation API**). La page charge `/open_api/openapi.json` depuis le worker. Elle utilise le même worker que le frontend (`VITE_API_BASE` ou `API_BASE` dans la configuration d’exécution), elle fonctionne donc aussi si le frontend et le worker sont sur des domaines différents. Pour charger un autre worker, saisissez son URL en haut ou ouvrez `/api-docs/?api=https://<votre-worker>`.

La page a un onglet par API : **Mailbox API** (`/api/*`), **User API** (`/user_api/*`), **Admin API** (`/admin/*`) et **Public API** (`/open_api/*`). La boîte **Authorize** de chaque onglet ne liste que les identifiants lus par ses routes, et ils sont remplis depuis votre session sur le site (adresse actuelle, connexion utilisateur, mot de passe admin), donc **Try it out** fonctionne tout de suite. Les onglets Admin et Public ne s’affichent que si vous êtes connecté en admin (mot de passe admin, ou un utilisateur dont le rôle est `ADMIN_USER_ROLE`). Ils sont seulement masqués dans la page : le document OpenAPI reste public. Les routes d’inscription (`/user_api/verify_code`, `/user_api/register`) ne sont aussi listées que pour les admins.

## Lire une boîte de réception

Vous n’avez jamais besoin de connaître un id de mail à l’avance. Choisissez l’appel selon votre identifiant :

| Identifiant | Appel | Résultat |
| --- | --- | --- |
| JWT de l’adresse (Mailbox) | `GET /api/parsed_mails?limit=20&offset=0` | la boîte de cette adresse, analysée, la plus récente d’abord ; `limit=1` donne le dernier mail |
| jeton utilisateur | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | la boîte d’une adresse liée (MIME brut). Pour des mails analysés, obtenez son JWT avec `GET /user_api/bind_address_jwt/{address_id}` puis utilisez la première ligne |
| mot de passe admin | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | la boîte de n’importe quelle adresse (MIME brut) |

L’`id` de chaque élément est le `mail_id` de `GET /api/parsed_mail/{mail_id}`.

## Télécharger le document OpenAPI

Le document est public et ne nécessite aucun identifiant. Importez-le dans Postman, Insomnia ou un générateur de client. Une copie est versionnée dans `docs/openapi/openapi.json` (régénérez-la avec `node scripts/gen-openapi.mjs` dans `worker/`).

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## Exemples

Définissez d’abord deux variables shell :

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### Créer une adresse et son webhook en un seul appel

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

`webhook` est facultatif et validé avant la création : une URL invalide renvoie 400 et rien n’est créé. Nécessite `ENABLE_WEBHOOK = true` et la liaison `KV`. `/api/new_address` accepte le même champ.

### Lister, consulter et supprimer

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### Gérer le webhook de n’importe quelle adresse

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

### Utilisateurs et webhooks de compte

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

### Paramètres, rôles, nettoyage et envoi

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

### Webhook de compte via l’API utilisateur

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Niveaux de webhook

Trois webhooks peuvent se déclencher pour un e-mail, chacun avec son filtre : le **webhook admin global** (`/admin/mail_webhook/settings`), le **webhook de l’adresse** (`/api/webhook/settings` ou `/admin/address/{id}/webhook`) et le **webhook de compte** de l’utilisateur lié (`/user_api/webhook/settings` ou `/admin/users/{user_id}/webhook`). Voir [Configurer un webhook](./webhook).
