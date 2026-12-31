# واجهة API للإدارة (OpenAPI / Swagger)

كل ما تفعله لوحة الإدارة يمر عبر واجهة HTTP الخاصة بالـ Worker، لذا يمكنك أتمتته من السكربتات أو CI أو خدمات أخرى. ينشر الـ Worker مستند **OpenAPI 3.1**، وتتضمن الواجهة الأمامية صفحة **Swagger UI** لتصفحه وإرسال طلبات تجريبية.

## المصادقة

أرسل كلمة مرور المسؤول في الترويسة `x-admin-auth` مع كل طلب `/admin/*`. إذا كان للموقع كلمة مرور عامة (`PASSWORDS`) فأرسل أيضًا `x-custom-auth`. تُعاد الأخطاء نصًا عاديًا بحالة 4xx/5xx، واستخدم `x-lang: en` لتلقيها بالإنجليزية.

| المسار | الترويسة |
| --- | --- |
| `/admin/*` | `x-admin-auth: <كلمة مرور المسؤول>` |
| `/api/*` | `Authorization: Bearer <JWT العنوان>` |
| `/user_api/*` | `x-user-token: <JWT المستخدم>` |
| `/admin/*`، حدود الدور | `x-user-access-token: <access_token من GET /user_api/settings>` |
| (أي مسار) | `x-custom-auth: <كلمة مرور الموقع>` إن وُجدت |

## Swagger UI

افتح `https://<واجهتك>/api-docs/` (أو **لوحة الإدارة ← النظام ← توثيق API** أو **مركز المستخدم ← توثيق API**). تحمّل الصفحة `/open_api/openapi.json` من الـ Worker. تستخدم الصفحة نفس الـ Worker الذي تستخدمه الواجهة (`VITE_API_BASE` أو `API_BASE` في إعدادات وقت التشغيل)، لذا تعمل أيضًا عندما تكون الواجهة والـ Worker على نطاقين مختلفين. لتحميل Worker آخر أدخل عنوانه في الحقل أعلى الصفحة أو افتح `/api-docs/?api=https://<worker>`.

في الصفحة تبويب لكل واجهة: **Mailbox API** (`/api/*`) و**User API** (`/user_api/*`) و**Admin API** (`/admin/*`) و**Public API** (`/open_api/*`). نافذة **Authorize** في كل تبويب تعرض فقط بيانات الاعتماد التي تقرؤها مساراته، وتُملأ تلقائيًا من جلستك على الموقع (العنوان الحالي، تسجيل دخول المستخدم، كلمة مرور المسؤول)، لذا يعمل **Try it out** مباشرة. لا يظهر تبويبا Admin وPublic إلا عند تسجيل الدخول كمسؤول (كلمة مرور المسؤول أو مستخدم دوره `ADMIN_USER_ROLE`). الإخفاء في الصفحة فقط: يبقى مستند OpenAPI نفسه عامًا. ولا تظهر مسارات التسجيل (`/user_api/verify_code` و`/user_api/register`) إلا للمسؤولين أيضًا.

## قراءة صندوق الوارد

لا تحتاج أبدًا إلى معرفة معرّف الرسالة مسبقًا. اختر الطلب حسب بيانات الاعتماد التي لديك:

| بيانات الاعتماد | الطلب | النتيجة |
| --- | --- | --- |
| JWT العنوان (Mailbox) | `GET /api/parsed_mails?limit=20&offset=0` | صندوق وارد هذا العنوان، محلَّلًا، الأحدث أولًا؛ `limit=1` هو آخر رسالة |
| رمز المستخدم | `GET /user_api/mails?address=name@example.com&limit=20&offset=0` | صندوق وارد عنوان مرتبط (MIME خام). للرسائل المحلَّلة احصل على JWT الخاص به عبر `GET /user_api/bind_address_jwt/{address_id}` ثم استخدم الصف الأول |
| كلمة مرور المسؤول | `GET /admin/mails?address=name@example.com&limit=20&offset=0` | صندوق وارد أي عنوان (MIME خام) |

`id` كل عنصر هو `mail_id` لـ `GET /api/parsed_mail/{mail_id}`.

## تنزيل مستند OpenAPI

المستند عام ولا يحتاج إلى بيانات اعتماد. استورده في Postman أو Insomnia أو مولّد عملاء. توجد نسخة في `docs/openapi/openapi.json` (أعد توليدها بـ `node scripts/gen-openapi.mjs` داخل `worker/`).

```bash
curl -s "$API/open_api/openapi.json" -o openapi.json
```

## أمثلة

عيّن أولًا متغيّرَي shell:

```bash
export API=https://temp-email-api.example.com   # your worker URL
export ADMIN=your-admin-password                 # one of ADMIN_PASSWORDS
```

### إنشاء عنوان مع Webhook في طلب واحد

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

الحقل `webhook` اختياري ويُتحقق منه قبل إنشاء العنوان: يعيد عنوان URL غير صالح الحالة 400 ولا يُنشأ شيء. يتطلب `ENABLE_WEBHOOK = true` وربط `KV`. يقبل `/api/new_address` الحقل نفسه.

### السرد والعرض والحذف

```bash
curl -s "$API/admin/address?limit=20&offset=0&query=support" -H "x-admin-auth: $ADMIN"
curl -s "$API/admin/mails?limit=20&offset=0&address=support@example.com" -H "x-admin-auth: $ADMIN"
curl -s -X DELETE "$API/admin/delete_address/12" -H "x-admin-auth: $ADMIN"
```

### إدارة Webhook أي عنوان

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

### المستخدمون وWebhook الحساب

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

### الإعدادات والأدوار والتنظيف والإرسال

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

### Webhook الحساب من واجهة المستخدم

```bash
TOKEN=$(curl -s -X POST "$API/user_api/login" -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "<sha256 hex>"}' | jq -r .jwt)
curl -s -X POST "$API/user_api/webhook/settings" -H "x-user-token: $TOKEN" \
  -H "Content-Type: application/json" -d '{"enabled": true, "url": "https://hooks.example.com/alice"}'
```

## مستويات Webhook

قد تعمل ثلاثة Webhooks لرسالة واحدة، لكلٍّ منها مرشّحه: **Webhook المسؤول العام** (`/admin/mail_webhook/settings`) و**Webhook العنوان** (`/api/webhook/settings` أو `/admin/address/{id}/webhook`) و**Webhook الحساب** للمستخدم المرتبط بالعنوان (`/user_api/webhook/settings` أو `/admin/users/{user_id}/webhook`). راجع [إعداد Webhook](./webhook).
