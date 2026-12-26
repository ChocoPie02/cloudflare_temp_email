/**
 * OpenAPI 3.1 description of the worker HTTP API.
 *
 * Served at GET /open_api/openapi.json and rendered by Swagger UI at
 * `/api-docs/` on the frontend. Keep it in sync with the route files:
 * e2e/api/tests/openapi.spec.ts fails when an /admin route is missing here.
 */

type Schema = Record<string, unknown>;
type Operation = Record<string, unknown>;

const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });

const json = (schema: Schema, example?: unknown): Schema => ({
    'application/json': example === undefined ? { schema } : { schema, example },
});

const ok = (schema: Schema = ref('Success'), example?: unknown): Schema => ({
    200: { description: 'OK', content: json(schema, example) },
});

const errors: Schema = {
    400: { $ref: '#/components/responses/BadRequest' },
    401: { $ref: '#/components/responses/Unauthorized' },
    403: { $ref: '#/components/responses/Forbidden' },
};

const body = (schema: Schema, example?: unknown, required = true): Schema => ({
    required, content: json(schema, example),
});

const pathParam = (name: string, description: string, type: 'integer' | 'string' = 'integer'): Schema => ({
    name, in: 'path', required: true, description, schema: { type },
});

const queryParam = (name: string, description: string, schema: Schema = { type: 'string' }, required = false): Schema => ({
    name, in: 'query', required, description, schema,
});

const paging = [
    queryParam('limit', 'Page size (1-100).', { type: 'integer', default: 20, minimum: 1, maximum: 100 }, true),
    queryParam('offset', 'Rows to skip.', { type: 'integer', default: 0, minimum: 0 }, true),
];

const list = (item: string): Schema => ({
    type: 'object',
    properties: {
        results: { type: 'array', items: ref(item) },
        count: { type: 'integer', description: 'Total rows (only on the first page).' },
    },
});

const op = (
    tag: string, summary: string, extra: Operation = {}, security: string[] = ['AdminAuth'],
): Operation => ({
    tags: [tag],
    summary,
    security: security.length ? [Object.fromEntries(security.map(s => [s, []]))] : [],
    responses: { ...ok(), ...errors },
    ...extra,
    ...(extra.responses ? { responses: { ...(extra.responses as Schema), ...errors } } : {}),
});

const webhookExample = {
    enabled: true,
    url: 'https://example.com/hooks/mail',
    method: 'POST',
    headers: '{\n  "Content-Type": "application/json"\n}',
    body: '{\n  "from": "${from}",\n  "to": "${to}",\n  "subject": "${subject}",\n  "text": "${parsedText}"\n}',
};

const schemas: Record<string, Schema> = {
    Success: {
        type: 'object', properties: { success: { type: 'boolean', example: true } },
    },
    Error: {
        type: 'string', description: 'Plain-text error message (localised by the x-lang header).',
        example: 'Invalid input',
    },
    WebhookSettings: {
        type: 'object',
        description: 'A webhook. Missing fields take the default value when saved through the admin, '
            + 'account or create APIs. Placeholders in `body`: ${id}, ${url}, ${from}, ${to}, ${subject}, '
            + '${raw}, ${parsedText}, ${parsedHtml}, ${attachments}, ${attachmentLinks}, '
            + '${attachmentMarkdownLinks}, ${aiExtractType}, ${aiExtractResult}, ${aiExtractResultText}.',
        properties: {
            enabled: { type: 'boolean', default: false },
            url: { type: 'string', format: 'uri', description: 'Public http(s) URL. Private and loopback hosts are refused.' },
            method: { type: 'string', default: 'POST', enum: ['POST', 'PUT', 'PATCH', 'GET'] },
            headers: { type: 'string', description: 'JSON object, encoded as a string.' },
            body: { type: 'string', description: 'Body template, placeholders are replaced per mail.' },
            filter: {
                description: 'Optional filter expression; the webhook only fires for mails that match.',
                oneOf: [{ type: 'object' }, { type: 'null' }],
            },
        },
        example: webhookExample,
    },
    EntityWebhook: {
        type: 'object',
        properties: {
            address: { type: 'string', description: 'Only on address webhooks.' },
            user_id: { type: 'integer', description: 'Only on user webhooks.' },
            configured: { type: 'boolean', description: 'false when nothing is stored yet (settings then holds the defaults).' },
            settings: ref('WebhookSettings'),
        },
    },
    AdminWebhookSettings: {
        type: 'object',
        properties: {
            enableAllowList: { type: 'boolean' },
            allowList: { type: 'array', items: { type: 'string' }, description: 'Addresses allowed to use address webhooks.' },
        },
    },
    NewAddressRequest: {
        type: 'object',
        required: ['name'],
        properties: {
            name: { type: 'string', example: 'support' },
            domain: { type: 'string', example: 'example.com' },
            enablePrefix: { type: 'boolean', default: true },
            enableRandomSubdomain: { type: 'boolean', default: false },
            expiresAt: { type: ['string', 'integer', 'null'], description: 'ISO time or unix ms; needs ENABLE_ADDRESS_EXPIRY.' },
            webhook: { ...ref('WebhookSettings'), description: 'Optional. Saved as the webhook of the new address in the same call.' },
        },
    },
    NewAddressResponse: {
        type: 'object',
        properties: {
            jwt: { type: 'string', description: 'Address credential, use as `Authorization: Bearer <jwt>`.' },
            address: { type: 'string', example: 'support@example.com' },
            password: { type: ['string', 'null'] },
            address_id: { type: 'integer' },
        },
    },
    Address: {
        type: 'object',
        properties: {
            id: { type: 'integer' }, name: { type: 'string' },
            created_at: { type: 'string' }, updated_at: { type: 'string' },
            expires_at: { type: ['string', 'null'] }, source_meta: { type: ['string', 'null'] },
            mail_count: { type: 'integer' }, send_count: { type: 'integer' },
        },
    },
    Mail: {
        type: 'object',
        properties: {
            id: { type: 'integer' }, message_id: { type: 'string' }, source: { type: 'string' },
            address: { type: 'string' }, raw: { type: 'string' }, created_at: { type: 'string' },
        },
    },
    SendboxItem: {
        type: 'object',
        properties: { id: { type: 'integer' }, address: { type: 'string' }, raw: { type: 'string' }, created_at: { type: 'string' } },
    },
    AddressSender: {
        type: 'object',
        properties: {
            id: { type: 'integer' }, address: { type: 'string' }, balance: { type: 'integer' },
            enabled: { type: 'integer' }, created_at: { type: 'string' },
        },
    },
    User: {
        type: 'object',
        properties: {
            id: { type: 'integer' }, user_email: { type: 'string' }, role_text: { type: ['string', 'null'] },
            address_count: { type: 'integer' }, created_at: { type: 'string' }, updated_at: { type: 'string' },
        },
    },
    UserSettings: {
        type: 'object',
        properties: {
            enable: { type: 'boolean' }, enableMailVerify: { type: 'boolean' },
            verifyMailSender: { type: 'string' }, fallbackEmailSenders: { type: 'array', items: { type: 'string' } },
            enableMailAllowList: { type: 'boolean' }, mailAllowList: { type: 'array', items: { type: 'string' } },
            maxAddressCount: { type: 'integer' }, enableEmailCheckRegex: { type: 'boolean' },
            emailCheckRegex: { type: 'string' },
        },
    },
    UserRole: {
        type: 'object',
        properties: {
            role: { type: 'string' }, domains: { type: 'array', items: { type: 'string' } }, prefix: { type: 'string' },
        },
    },
    RoleAddressConfig: {
        type: 'object', additionalProperties: { type: 'object', properties: { maxAddressCount: { type: 'integer' } } },
        example: { vip: { maxAddressCount: 50 } },
    },
    OAuth2Provider: {
        type: 'object',
        properties: {
            name: { type: 'string' }, icon: { type: 'string' }, clientID: { type: 'string' }, clientSecret: { type: 'string' },
            authorizationURL: { type: 'string' }, accessTokenURL: { type: 'string' }, accessTokenFormat: { type: 'string' },
            userInfoURL: { type: 'string' }, redirectURL: { type: 'string' }, logoutURL: { type: 'string' },
            userEmailKey: { type: 'string' }, scope: { type: 'string' }, enableMailAllowList: { type: 'boolean' },
            mailAllowList: { type: 'array', items: { type: 'string' } },
        },
    },
    AccountSettings: {
        type: 'object',
        required: ['blockList', 'sendBlockList', 'verifiedAddressList'],
        properties: {
            blockList: { type: 'array', items: { type: 'string' }, description: 'Blocked keywords for new address names.' },
            sendBlockList: { type: 'array', items: { type: 'string' } },
            noLimitSendAddressList: { type: 'array', items: { type: 'string' } },
            verifiedAddressList: { type: 'array', items: { type: 'string' } },
            fromBlockList: { type: 'array', items: { type: 'string' }, description: 'Needs KV.' },
            emailRuleSettings: { type: 'object' },
            addressCreationSettings: { type: 'object' },
            sendMailLimitConfig: { type: 'object' },
        },
    },
    CleanupSettings: {
        type: 'object',
        properties: {
            enableMailsAutoCleanup: { type: 'boolean' }, cleanMailsDays: { type: 'integer' },
            enableUnknowMailsAutoCleanup: { type: 'boolean' }, cleanUnknowMailsDays: { type: 'integer' },
            enableSendBoxAutoCleanup: { type: 'boolean' }, cleanSendBoxDays: { type: 'integer' },
            enableAddressAutoCleanup: { type: 'boolean' }, cleanAddressDays: { type: 'integer' },
            enableInactiveAddressAutoCleanup: { type: 'boolean' }, cleanInactiveAddressDays: { type: 'integer' },
            enableUnboundAddressAutoCleanup: { type: 'boolean' }, cleanUnboundAddressDays: { type: 'integer' },
            enableEmptyAddressAutoCleanup: { type: 'boolean' }, cleanEmptyAddressDays: { type: 'integer' },
            customSqlCleanupList: {
                type: 'array',
                items: { type: 'object', properties: { name: { type: 'string' }, sql: { type: 'string' }, enabled: { type: 'boolean' } } },
            },
        },
    },
    IpBlacklistSettings: {
        type: 'object',
        properties: {
            enabled: { type: 'boolean' }, blacklist: { type: 'array', items: { type: 'string' } },
            asnBlacklist: { type: 'array', items: { type: 'string' } },
            fingerprintBlacklist: { type: 'array', items: { type: 'string' } },
            enableWhitelist: { type: 'boolean' }, whitelist: { type: 'array', items: { type: 'string' } },
            enableDailyLimit: { type: 'boolean' }, dailyRequestLimit: { type: 'integer' },
        },
    },
    AllowListSettings: {
        type: 'object',
        properties: { enableAllowList: { type: 'boolean' }, allowList: { type: 'array', items: { type: 'string' } } },
    },
    SendMailRequest: {
        type: 'object',
        required: ['from_mail', 'to_mail', 'subject', 'content'],
        properties: {
            from_name: { type: 'string' }, from_mail: { type: 'string' },
            to_name: { type: 'string' }, to_mail: { type: 'string' },
            subject: { type: 'string' }, content: { type: 'string' }, is_html: { type: 'boolean' },
        },
    },
    SendMailByBindingRequest: {
        type: 'object',
        required: ['from', 'to', 'subject'],
        properties: {
            from: { oneOf: [{ type: 'string' }, { type: 'object', properties: { email: { type: 'string' }, name: { type: 'string' } } }] },
            to: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
            subject: { type: 'string' }, html: { type: 'string' }, text: { type: 'string' },
            cc: { type: 'array', items: { type: 'string' } }, bcc: { type: 'array', items: { type: 'string' } },
            replyTo: { type: 'string' }, attachments: { type: 'array', items: { type: 'object' } },
            headers: { type: 'object', additionalProperties: { type: 'string' } },
        },
    },
    RedeemCode: {
        type: 'object',
        properties: {
            id: { type: 'integer' }, code: { type: 'string' }, redeem_type: { type: 'string', enum: ['address', 'role', 'balance'] },
            value: { type: 'string' }, enabled: { type: 'integer' }, expires_at: { type: ['string', 'null'] },
            redeemed_at: { type: ['string', 'null'] }, created_at: { type: 'string' },
        },
    },
    RedeemCodeInput: {
        type: 'object',
        required: ['redeem_type', 'value', 'enabled'],
        properties: {
            redeem_type: { type: 'string', enum: ['address', 'role', 'balance'] },
            value: { description: 'Type specific value (string or object).' },
            enabled: { type: 'boolean' },
            expires_at: { type: ['string', 'null'] },
        },
    },
};

const addressId = pathParam('id', 'Address id (see GET /admin/address).');
const userId = pathParam('user_id', 'User id (see GET /admin/users).');

const paths: Record<string, Record<string, Operation>> = {
    // ---------------- Admin: addresses ----------------
    '/admin/address': {
        get: op('Admin · Addresses', 'List addresses', {
            parameters: [...paging,
                queryParam('query', 'Search by address name.'),
                queryParam('sort_by', 'Sort column.', { type: 'string', enum: ['id', 'name', 'created_at', 'updated_at', 'source_meta', 'mail_count', 'send_count'] }),
                queryParam('sort_order', 'Sort direction.', { type: 'string', enum: ['ascend', 'descend'] }),
            ],
            responses: ok(list('Address')),
        }),
    },
    '/admin/new_address': {
        post: op('Admin · Addresses', 'Create an address (optionally with its webhook)', {
            description: 'Admin creation skips the length, domain and regex checks. '
                + 'Pass `webhook` to configure the address webhook in the same call (needs ENABLE_WEBHOOK and KV).',
            requestBody: body(ref('NewAddressRequest'), {
                name: 'support', domain: 'example.com', enablePrefix: false, webhook: webhookExample,
            }),
            responses: ok(ref('NewAddressResponse')),
        }),
    },
    '/admin/delete_address/{id}': {
        delete: op('Admin · Addresses', 'Delete an address with its mails, sendbox and webhook', { parameters: [addressId] }),
    },
    '/admin/clear_inbox/{id}': {
        delete: op('Admin · Addresses', 'Delete every received mail of an address', { parameters: [addressId] }),
    },
    '/admin/clear_sent_items/{id}': {
        delete: op('Admin · Addresses', 'Delete every sent mail of an address', { parameters: [addressId] }),
    },
    '/admin/show_password/{id}': {
        get: op('Admin · Addresses', 'Get the address credential (JWT)', {
            parameters: [addressId],
            responses: ok({ type: 'object', properties: { jwt: { type: 'string' } } }),
        }),
    },
    '/admin/address/{id}/reset_password': {
        post: op('Admin · Addresses', 'Set a new address password', {
            parameters: [addressId],
            requestBody: body({ type: 'object', required: ['password'], properties: { password: { type: 'string', description: 'SHA-256 hex of the password.' } } }),
        }),
    },
    '/admin/address/{id}/webhook': {
        get: op('Admin · Webhooks', 'Get the webhook of an address', {
            parameters: [addressId], responses: ok(ref('EntityWebhook')),
        }),
        post: op('Admin · Webhooks', 'Create or replace the webhook of an address', {
            parameters: [addressId], requestBody: body(ref('WebhookSettings'), webhookExample),
        }),
        delete: op('Admin · Webhooks', 'Remove the webhook of an address', { parameters: [addressId] }),
    },

    // ---------------- Admin: mails ----------------
    '/admin/mails': {
        get: op('Admin · Mails', 'List received mails', {
            parameters: [...paging, queryParam('address', 'Only mails of this address.')],
            responses: ok(list('Mail')),
        }),
    },
    '/admin/mails_unknow': {
        get: op('Admin · Mails', 'List mails sent to addresses that do not exist', {
            parameters: paging, responses: ok(list('Mail')),
        }),
    },
    '/admin/mails/{id}': {
        get: op('Admin · Mails', 'Get one mail', { parameters: [pathParam('id', 'Mail id.')], responses: ok(ref('Mail')) }),
        delete: op('Admin · Mails', 'Delete one mail', { parameters: [pathParam('id', 'Mail id.')] }),
    },
    '/admin/sendbox': {
        get: op('Admin · Mails', 'List sent mails', {
            parameters: [...paging, queryParam('address', 'Only mails sent by this address.')],
            responses: ok(list('SendboxItem')),
        }),
    },
    '/admin/sendbox/{id}': {
        delete: op('Admin · Mails', 'Delete a sent mail', { parameters: [pathParam('id', 'Sendbox id.')] }),
    },
    '/admin/send_mail': {
        post: op('Admin · Mails', 'Send a mail from any address', {
            requestBody: body(ref('SendMailRequest'), {
                from_name: 'Support', from_mail: 'support@example.com', to_mail: 'someone@gmail.com',
                to_name: 'Someone', subject: 'Hello', content: '<b>Hi</b>', is_html: true,
            }),
            responses: ok({ type: 'object', properties: { status: { type: 'string', example: 'ok' } } }),
        }),
    },
    '/admin/send_mail_by_binding': {
        post: op('Admin · Mails', 'Send a mail through the Cloudflare send_email binding', {
            requestBody: body(ref('SendMailByBindingRequest'), {
                from: 'support@example.com', to: 'someone@gmail.com', subject: 'Hello', text: 'Hi',
            }),
        }),
    },

    // ---------------- Admin: sender access ----------------
    '/admin/address_sender': {
        get: op('Admin · Sender access', 'List send-mail access requests and balances', {
            parameters: [...paging, queryParam('address', 'Filter by address.')],
            responses: ok(list('AddressSender')),
        }),
        post: op('Admin · Sender access', 'Set the send balance of an address', {
            requestBody: body({
                type: 'object', required: ['address_id'],
                properties: { address_id: { type: 'integer' }, balance: { type: 'integer' }, enabled: { type: 'boolean' } },
            }, { address_id: 1, balance: 10, enabled: true }),
        }),
    },
    '/admin/address_sender/{id}': {
        delete: op('Admin · Sender access', 'Revoke send access', { parameters: [pathParam('id', 'Sender row id.')] }),
    },

    // ---------------- Admin: statistics & config ----------------
    '/admin/statistics': {
        get: op('Admin · System', 'Usage statistics', {
            parameters: [
                queryParam('from', 'Start date (YYYY-MM-DD).'), queryParam('to', 'End date (YYYY-MM-DD).'),
                queryParam('granularity', 'Trend bucket.', { type: 'string', enum: ['day', 'week', 'month'] }),
                queryParam('includeTotals', 'Include totals.', { type: 'boolean' }),
            ],
            responses: ok({ type: 'object' }),
        }),
    },
    '/admin/worker/configs': {
        get: op('Admin · System', 'Effective worker configuration (secrets hidden)', { responses: ok({ type: 'object' }) }),
    },
    '/admin/db_version': {
        get: op('Admin · System', 'Database schema version', { responses: ok({ type: ['string', 'null'] }) }),
    },
    '/admin/db_initialize': {
        post: op('Admin · System', 'Create the database schema'),
    },
    '/admin/db_migration': {
        post: op('Admin · System', 'Migrate the database schema to the latest version'),
    },
    '/admin/config/{key}': {
        get: op('Admin · System', 'Read a generic admin config value', {
            parameters: [pathParam('key', 'Config key.', 'string')], responses: ok({}),
        }),
    },
    '/admin/config': {
        post: op('Admin · System', 'Save a generic admin config value', {
            requestBody: body({ type: 'object', required: ['key', 'value'], properties: { key: { type: 'string' }, value: {} } }),
        }),
    },
    '/admin/account_settings': {
        get: op('Admin · Settings', 'Mailbox settings (block lists, creation rules, send limits)', { responses: ok(ref('AccountSettings')) }),
        post: op('Admin · Settings', 'Save mailbox settings', {
            requestBody: body(ref('AccountSettings'), {
                blockList: ['admin'], sendBlockList: [], verifiedAddressList: [], addressCreationSettings: {},
            }),
        }),
    },
    '/admin/cleanup': {
        post: op('Admin · Settings', 'Run a cleanup now', {
            requestBody: body({
                type: 'object', required: ['cleanType', 'cleanDays'],
                properties: {
                    cleanType: { type: 'string', enum: ['mails', 'mails_unknow', 'sendbox', 'addressCreated', 'inactiveAddress', 'unboundAddress', 'emptyAddress', 'expiredAddress'] },
                    cleanDays: { type: 'integer', minimum: 0 },
                },
            }, { cleanType: 'mails', cleanDays: 30 }),
        }),
    },
    '/admin/auto_cleanup': {
        get: op('Admin · Settings', 'Scheduled cleanup settings', { responses: ok(ref('CleanupSettings')) }),
        post: op('Admin · Settings', 'Save scheduled cleanup settings', {
            requestBody: body(ref('CleanupSettings'), { enableMailsAutoCleanup: true, cleanMailsDays: 7 }),
        }),
    },
    '/admin/ip_blacklist/settings': {
        get: op('Admin · Settings', 'IP blacklist / whitelist / rate limit settings', { responses: ok(ref('IpBlacklistSettings')) }),
        post: op('Admin · Settings', 'Save IP blacklist settings', { requestBody: body(ref('IpBlacklistSettings')) }),
    },
    '/admin/ai_extract/settings': {
        get: op('Admin · Settings', 'AI extraction allow list', { responses: ok(ref('AllowListSettings')) }),
        post: op('Admin · Settings', 'Save AI extraction allow list', { requestBody: body(ref('AllowListSettings')) }),
    },

    // ---------------- Admin: users ----------------
    '/admin/users': {
        get: op('Admin · Users', 'List users', {
            parameters: [...paging, queryParam('query', 'Search by email.')],
            responses: ok(list('User')),
        }),
        post: op('Admin · Users', 'Create a user (optionally with an account webhook)', {
            requestBody: body({
                type: 'object', required: ['email', 'password'],
                properties: {
                    email: { type: 'string' },
                    password: { type: 'string', description: 'SHA-256 hex of the password.' },
                    webhook: { ...ref('WebhookSettings'), description: 'Optional account webhook for all addresses of this user.' },
                },
            }, { email: 'alice@example.com', password: '<sha256 hex>', webhook: webhookExample }),
        }),
    },
    '/admin/users/{user_id}': {
        delete: op('Admin · Users', 'Delete a user (and its account webhook)', { parameters: [userId] }),
    },
    '/admin/users/{user_id}/reset_password': {
        post: op('Admin · Users', 'Set a new user password', {
            parameters: [userId],
            requestBody: body({ type: 'object', required: ['password'], properties: { password: { type: 'string' } } }),
        }),
    },
    '/admin/users/{user_id}/webhook': {
        get: op('Admin · Webhooks', 'Get the account webhook of a user', {
            parameters: [userId], responses: ok(ref('EntityWebhook')),
        }),
        post: op('Admin · Webhooks', 'Create or replace the account webhook of a user', {
            description: 'The account webhook fires for every address bound to the user, in addition to any address webhook.',
            parameters: [userId], requestBody: body(ref('WebhookSettings'), webhookExample),
        }),
        delete: op('Admin · Webhooks', 'Remove the account webhook of a user', { parameters: [userId] }),
    },
    '/admin/users/bind_address/{user_id}': {
        get: op('Admin · Users', 'Addresses bound to a user', { parameters: [userId], responses: ok({ type: 'object' }) }),
    },
    '/admin/users/bind_address': {
        post: op('Admin · Users', 'Bind an address to a user', {
            requestBody: body({
                type: 'object',
                properties: {
                    user_id: { type: 'integer' }, user_email: { type: 'string' },
                    address_id: { type: 'integer' }, address: { type: 'string' },
                },
                description: 'Give user_id or user_email, and address_id or address.',
            }, { user_email: 'alice@example.com', address: 'support@example.com' }),
        }),
    },
    '/admin/user_settings': {
        get: op('Admin · Users', 'User registration settings', { responses: ok(ref('UserSettings')) }),
        post: op('Admin · Users', 'Save user registration settings', { requestBody: body(ref('UserSettings')) }),
    },
    '/admin/user_roles': {
        get: op('Admin · Users', 'Configured user roles (USER_ROLES)', { responses: ok({ type: 'array', items: ref('UserRole') }) }),
        post: op('Admin · Users', 'Set the role of a user', {
            requestBody: body({
                type: 'object', required: ['user_id'],
                properties: { user_id: { type: 'integer' }, role_text: { type: 'string', description: 'Empty to remove the role.' } },
            }, { user_id: 1, role_text: 'vip' }),
        }),
    },
    '/admin/role_address_config': {
        get: op('Admin · Users', 'Per-role address limits', { responses: ok({ type: 'object', properties: { configs: ref('RoleAddressConfig') } }) }),
        post: op('Admin · Users', 'Save per-role address limits', {
            requestBody: body({ type: 'object', properties: { configs: ref('RoleAddressConfig') } }, { configs: { vip: { maxAddressCount: 50 } } }),
        }),
    },
    '/admin/user_oauth2_settings': {
        get: op('Admin · Users', 'OAuth2 login providers', { responses: ok({ type: 'array', items: ref('OAuth2Provider') }) }),
        post: op('Admin · Users', 'Save OAuth2 login providers', { requestBody: body({ type: 'array', items: ref('OAuth2Provider') }) }),
    },

    // ---------------- Admin: webhooks ----------------
    '/admin/webhook/settings': {
        get: op('Admin · Webhooks', 'Address webhook allow list', { responses: ok(ref('AdminWebhookSettings')) }),
        post: op('Admin · Webhooks', 'Save address webhook allow list', {
            requestBody: body(ref('AdminWebhookSettings'), { enableAllowList: false, allowList: [] }),
        }),
    },
    '/admin/mail_webhook/settings': {
        get: op('Admin · Webhooks', 'Global admin webhook (fires for every mail)', { responses: ok(ref('WebhookSettings')) }),
        post: op('Admin · Webhooks', 'Save the global admin webhook', { requestBody: body(ref('WebhookSettings'), webhookExample) }),
    },
    '/admin/mail_webhook/test': {
        post: op('Admin · Webhooks', 'Send a test call with the given settings', {
            requestBody: body({ allOf: [ref('WebhookSettings'), { type: 'object', properties: { mail_id: { type: 'integer' } } }] }),
        }),
    },
    '/admin/mail_webhook/check_filter': {
        post: op('Admin · Webhooks', 'Check a filter expression against a stored mail', {
            requestBody: body({ type: 'object', properties: { filter: { type: 'object' }, mail_id: { type: 'integer' } } }),
            responses: ok({ type: 'object', properties: { success: { type: 'boolean' }, matched: { type: 'boolean' } } }),
        }),
    },

    // ---------------- Admin: redeem codes ----------------
    '/admin/redeem_codes': {
        get: op('Admin · Redeem codes', 'List redemption codes', {
            parameters: [...paging, queryParam('query', 'Search.'), queryParam('redeem_type', 'Filter by type.')],
            responses: ok(list('RedeemCode')),
        }),
    },
    '/admin/redeem_codes/export': {
        get: op('Admin · Redeem codes', 'Export unused codes', {
            parameters: [queryParam('redeem_type', 'Filter by type.'), queryParam('limit', 'Max rows.', { type: 'integer' })],
            responses: ok({ type: 'object' }),
        }),
    },
    '/admin/redeem_codes/batch': {
        post: op('Admin · Redeem codes', 'Create codes in bulk', {
            requestBody: body({ allOf: [ref('RedeemCodeInput'), { type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 1 } } }] },
                { count: 10, redeem_type: 'balance', value: 5, enabled: true, expires_at: null }),
            responses: ok({ type: 'object', properties: { success: { type: 'boolean' }, created: { type: 'integer' }, codes: { type: 'array', items: { type: 'string' } } } }),
        }),
    },
    '/admin/redeem_codes/{id}': {
        put: op('Admin · Redeem codes', 'Update a code', { parameters: [pathParam('id', 'Code id.')], requestBody: body(ref('RedeemCodeInput')) }),
        delete: op('Admin · Redeem codes', 'Delete a code', { parameters: [pathParam('id', 'Code id.')] }),
    },

    // ---------------- Public ----------------
    '/open_api/settings': {
        get: op('Public', 'Site settings for the frontend', { responses: ok({ type: 'object' }) }, []),
    },
    '/open_api/admin_login': {
        post: op('Public', 'Check an admin password', {
            requestBody: body({ type: 'object', properties: { password: { type: 'string', description: 'SHA-256 hex.' }, cf_token: { type: 'string' } } }),
        }, []),
    },
    '/open_api/openapi.json': {
        get: op('Public', 'This OpenAPI document', { responses: ok({ type: 'object' }) }, []),
    },

    // ---------------- Address (mailbox) API ----------------
    '/api/new_address': {
        post: op('Mailbox', 'Create an address (optionally with its webhook)', {
            requestBody: body({
                allOf: [ref('NewAddressRequest'), { type: 'object', properties: { cf_token: { type: 'string', description: 'Turnstile token when enabled.' } } }],
            }, { name: 'support', domain: 'example.com', webhook: webhookExample }),
            responses: ok(ref('NewAddressResponse')),
        }, ['CustomAuth']),
    },
    '/api/settings': {
        get: op('Mailbox', 'Address settings', { responses: ok({ type: 'object' }) }, ['AddressJwt']),
    },
    '/api/mails': {
        get: op('Mailbox', 'List mails of the address', { parameters: paging, responses: ok(list('Mail')) }, ['AddressJwt']),
    },
    '/api/parsed_mails': {
        get: op('Mailbox', 'List mails, parsed by the server', { parameters: paging, responses: ok({ type: 'object' }) }, ['AddressJwt']),
    },
    '/api/webhook/settings': {
        get: op('Mailbox', 'Get the address webhook', { responses: ok(ref('WebhookSettings')) }, ['AddressJwt']),
        post: op('Mailbox', 'Save the address webhook', { requestBody: body(ref('WebhookSettings'), webhookExample) }, ['AddressJwt']),
    },

    // ---------------- User account API ----------------
    '/user_api/login': {
        post: op('User', 'Log in, returns the user JWT for x-user-token', {
            requestBody: body({ type: 'object', properties: { email: { type: 'string' }, password: { type: 'string', description: 'SHA-256 hex.' } } }),
            responses: ok({ type: 'object', properties: { jwt: { type: 'string' } } }),
        }, []),
    },
    '/user_api/bind_address': {
        get: op('User', 'Addresses bound to the user', { responses: ok({ type: 'object' }) }, ['UserToken']),
    },
    '/user_api/webhook/settings': {
        get: op('User', 'Get the account webhook', {
            description: 'One webhook for the whole account: it fires for every address bound to the user.',
            responses: ok(ref('WebhookSettings')),
        }, ['UserToken']),
        post: op('User', 'Save the account webhook', { requestBody: body(ref('WebhookSettings'), webhookExample) }, ['UserToken']),
    },
    '/user_api/webhook/test': {
        post: op('User', 'Send a test call with the given settings', {
            requestBody: body({ allOf: [ref('WebhookSettings'), { type: 'object', properties: { mail_id: { type: 'integer' } } }] }),
        }, ['UserToken']),
    },
    '/user_api/webhook/check_filter': {
        post: op('User', 'Check a filter expression against a mail of the user', {
            requestBody: body({ type: 'object', properties: { filter: { type: 'object' }, mail_id: { type: 'integer' } } }),
            responses: ok({ type: 'object', properties: { success: { type: 'boolean' }, matched: { type: 'boolean' } } }),
        }, ['UserToken']),
    },
};

export const buildOpenApiSpec = (serverUrl: string, version: string) => ({
    openapi: '3.1.0',
    info: {
        title: 'Temp Mail API',
        version,
        description: [
            'HTTP API of the temp mail worker.',
            '',
            '**Authentication**',
            '- Admin routes (`/admin/*`): header `x-admin-auth: <admin password>`.',
            '- Mailbox routes (`/api/*`): header `Authorization: Bearer <address JWT>`.',
            '- User routes (`/user_api/*`): header `x-user-token: <user JWT>`.',
            '- If the site has a global password, also send `x-custom-auth: <password>`.',
            '- `x-lang: en` selects the language of error messages.',
            '',
            'Errors are returned as plain text with a 4xx/5xx status.',
        ].join('\n'),
    },
    servers: [{ url: serverUrl }],
    tags: [
        { name: 'Admin · Addresses' }, { name: 'Admin · Mails' }, { name: 'Admin · Webhooks' },
        { name: 'Admin · Users' }, { name: 'Admin · Settings' }, { name: 'Admin · Sender access' },
        { name: 'Admin · Redeem codes' }, { name: 'Admin · System' },
        { name: 'Public' }, { name: 'Mailbox' }, { name: 'User' },
    ],
    components: {
        securitySchemes: {
            AdminAuth: { type: 'apiKey', in: 'header', name: 'x-admin-auth', description: 'Admin password (one of ADMIN_PASSWORDS).' },
            AddressJwt: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Address credential.' },
            UserToken: { type: 'apiKey', in: 'header', name: 'x-user-token', description: 'User JWT from /user_api/login.' },
            CustomAuth: { type: 'apiKey', in: 'header', name: 'x-custom-auth', description: 'Global site password, when PASSWORDS is set.' },
        },
        responses: {
            BadRequest: { description: 'Invalid input', content: { 'text/plain': { schema: ref('Error') } } },
            Unauthorized: { description: 'Missing or wrong credential', content: { 'text/plain': { schema: ref('Error') } } },
            Forbidden: { description: 'Feature disabled or not allowed', content: { 'text/plain': { schema: ref('Error') } } },
        },
        schemas,
    },
    paths,
});
