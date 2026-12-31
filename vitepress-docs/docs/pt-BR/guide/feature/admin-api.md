# API de administração (OpenAPI / Swagger)

Tudo o que o console de administração faz passa pela API HTTP do worker, então você pode automatizar com scripts, CI ou outros serviços. O worker publica um documento **OpenAPI 3.1** e o frontend inclui uma página **Swagger UI** para navegar e enviar requisições de teste.

## Autenticação

Envie a senha de administrador no cabeçalho `x-admin-auth` em toda requisição `/admin/*`. Se o site tiver senha global (`PASSWORDS`), envie também `x-custom-auth`. Os erros vêm como texto simples com status 4xx/5xx; use `x-lang: en` para recebê-los em inglês.

| Caminho | Cabeçalho |
| --- | --- |
| `/admin/*` | `x-admin-auth: <senha de admin>` |
| `/api/*` | `Authorization: Bearer <JWT do endereço>` |
| `/user_api/*` | `x-user-token: <JWT do usuário>` |
| `/admin/*`, limites do papel | `x-user-access-token: <access_token de GET /user_api/settings>` |
| (qualquer) | `x-custom-auth: <senha do site>` se definida |

## Swagger UI

Abra `https://<seu-frontend>/api-docs/` (ou **Console de administração → Sistema → Documentação da API** ou **Central do usuário → Documentação da API**). A página carrega `/open_api/openapi.json` do worker. Ela usa o mesmo worker do frontend (`VITE_API_BASE` ou `API_BASE` na configuração de runtime), então também funciona com frontend e worker em domínios diferentes. Para carregar outro worker, informe a URL no topo ou abra `/api-docs/?api=https://<seu-worker>`.

A página tem uma aba por API: **Mailbox API** (`/api/*`), **User API** (`/user_api/*`), **Admin API** (`/admin/*`) e **Public API** (`/open_api/*`). O diálogo **Authorize** de cada aba mostra só as credenciais que suas rotas leem, e elas são preenchidas com a sua sessão no site (endereço atual, login de usuário, senha de administrador), então **Try it out** funciona na hora. As abas Admin e Public só aparecem quando você está logado como administrador (senha de administrador ou um usuário com o papel `ADMIN_USER_ROLE`). Elas só ficam ocultas na página: o documento OpenAPI continua público. As rotas de cadastro (`/user_api/verify_code`, `/user_api/register`) também só aparecem para administradores.

## Ler uma caixa de entrada

Você nunca precisa saber um id de e-mail antes. Escolha a chamada conforme a sua credencial:

| Credencial | Chamada | Resultado |
| --- | --- | --- |
| JWT do endereço (Mailbox) | `GET /api/parsed_mails?limit=20&offset=0` | a caixa de entrada desse endereço, processada, mais recente primeiro; `limit=1` é o último e-mail |
| token de usuário | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | a caixa de um endereço vinculado (MIME bruto). Para e-mails processados, obtenha o JWT com `GET /user_api/bind_address_jwt/{address_id}` e use a primeira linha |
| senha de administrador | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | a caixa de qualquer endereço (MIME bruto) |

O `id` de cada item é o `mail_id` de `GET /api/parsed_mail/{mail_id}`.

## Baixar o documento OpenAPI

O documento é público e não exige credenciais. Importe no Postman, Insomnia ou em um gerador de clientes. Há uma cópia em `docs/openapi/openapi.json` (gere novamente com `node scripts/gen-openapi.mjs` em `worker/`).

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## Exemplos

Defina primeiro duas variáveis de shell:

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### Criar um endereço com seu webhook em uma chamada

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

`webhook` é opcional e validado antes da criação: uma URL inválida retorna 400 e nada é criado. Requer `ENABLE_WEBHOOK = true` e o binding `KV`. `/api/new_address` aceita o mesmo campo.

### Listar, consultar e excluir

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### Gerenciar o webhook de qualquer endereço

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

### Usuários e webhooks de conta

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

### Configurações, papéis, limpeza e envio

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

### Webhook de conta pela API de usuário

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## Níveis de webhook

Até três webhooks podem disparar para um e-mail, cada um com seu filtro: o **webhook global do admin** (`/admin/mail_webhook/settings`), o **webhook do endereço** (`/api/webhook/settings` ou `/admin/address/{id}/webhook`) e o **webhook de conta** do usuário vinculado (`/user_api/webhook/settings` ou `/admin/users/{user_id}/webhook`). Veja [Configurar webhooks](./webhook).
