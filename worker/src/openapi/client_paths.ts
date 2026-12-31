/**
 * OpenAPI paths of the non-admin APIs: the mailbox API (/api/*), the user
 * account API (/user_api/*) and the public routes (/open_api/*).
 *
 * The Swagger UI page shows each group in its own tab; the security scheme
 * on each operation says which credential that route reads.
 */

import {
    type Schema, type Operation, ref, ok, body, pathParam, queryParam, paging, list, op, webhookExample,
} from './helpers';

const MAILBOX: string[] = ['AddressJwt'];
const USER: string[] = ['UserToken'];
const PUBLIC: string[] = [];
// routes that also read the optional role token (send limits, address limits)
const MAILBOX_ROLE: string[][] = [['AddressJwt'], ['AddressJwt', 'UserAccessToken']];
const USER_ROLE: string[][] = [['UserToken'], ['UserToken', 'UserAccessToken']];

const mailId = pathParam('mail_id', 'Mail id (see GET /api/mails).');
const turnstile = { cf_token: { type: 'string', description: 'Turnstile token, when Turnstile is enabled.' } };
// the frontend hashes passwords before sending them; API clients must do the same
const HASHED = 'Send the SHA-256 hex digest of the password, not the password itself '
    + '(the web app hashes it before sending). Shell: `printf %s \'my password\' | sha256sum`.';
const hashedPassword = { type: 'string', description: 'SHA-256 hex of the password.', example: '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8' };
// account sign-up routes: the Swagger UI page only lists them for admins
const ADMIN_DOCS_ONLY = { 'x-docs-admin-only': true };
// how to read the inbox of an address without knowing a mail id
const READ_INBOX = 'The address comes from the address JWT, so no address or mail id is needed. '
    + '`GET /api/parsed_mails?limit=20&offset=0` returns the newest mails first, already parsed '
    + '(sender, subject, text, html, attachments); `limit=1` gives the latest mail. '
    + 'Each item has an `id`: pass it to `GET /api/parsed_mail/{mail_id}` to read that mail again. '
    + 'For another address, authorize with its own JWT (see `POST /api/address_login` or '
    + '`GET /user_api/bind_address_jwt/{address_id}`).';
const status = ok({ type: 'object', properties: { status: { type: 'string', example: 'ok' } } });

export const clientTags = [
    { name: 'Mailbox · Address', description: 'The address behind the `Authorization: Bearer <address JWT>` header.' },
    { name: 'Mailbox · Mails', description: 'Read the inbox: start with `GET /api/parsed_mails`, no mail id needed.' },
    { name: 'Mailbox · Send' },
    { name: 'Mailbox · Webhook' },
    { name: 'Mailbox · Auto reply' },
    { name: 'Mailbox · Attachments (S3)' },
    { name: 'Mailbox · AI' },
    { name: 'Mailbox · Web push' },
    { name: 'User · Account', description: 'Log in with POST /user_api/login, then send the JWT as `x-user-token`.' },
    { name: 'User · Addresses' },
    { name: 'User · Mails' },
    { name: 'User · Send' },
    { name: 'User · Webhook' },
    { name: 'User · Passkeys' },
    { name: 'User · OAuth2' },
    { name: 'Public', description: 'Routes that need no credential (not even the site password).' },
];

export const clientSchemas: Record<string, Schema> = {
    AddressSettings: {
        type: 'object',
        properties: {
            address: { type: 'string', example: 'support@example.com' },
            new_address_token: { type: ['string', 'null'], description: 'A renewed address JWT when the current one is close to expiry.' },
            enableMailProcessing: { type: 'boolean' },
            enableCustomMailProcessing: { type: 'boolean' },
            enableMailProcessingReadFromServer: { type: 'boolean' },
        },
    },
    ParsedMail: {
        type: 'object',
        description: 'A mail row without `raw`, parsed by the server.',
        properties: {
            id: { type: 'integer' }, message_id: { type: 'string' }, source: { type: 'string' },
            address: { type: 'string' }, created_at: { type: 'string' },
            sender: { type: 'string' }, subject: { type: 'string' }, text: { type: 'string' }, html: { type: 'string' },
            attachments: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        filename: { type: 'string' }, mimeType: { type: 'string' },
                        disposition: { type: 'string' }, size: { type: 'integer' },
                    },
                },
            },
        },
    },
    AutoReply: {
        type: 'object',
        properties: {
            enabled: { type: 'boolean' },
            name: { type: 'string', description: 'Sender name of the reply.' },
            subject: { type: 'string' },
            message: { type: 'string' },
            source_prefix: { type: 'string', description: 'Only reply to senders that start with this text (empty = all).' },
        },
        example: { enabled: true, name: 'Support', subject: 'Re: your mail', message: 'Thanks, we got it.', source_prefix: '' },
    },
    SendBalance: {
        type: 'object',
        properties: {
            address: { type: 'string' },
            send_balance: { type: 'integer', description: 'Mails this address may still send.' },
            send_access_status: { type: ['string', 'null'], description: 'Review state of a send access request.' },
            can_claim_send_balance: { type: 'boolean', description: 'Only on GET /api/send_balance.' },
        },
    },
    MailboxSendMailRequest: {
        type: 'object',
        description: 'The sender is the address of the credential.',
        required: ['to_mail', 'subject', 'content'],
        properties: {
            from_name: { type: 'string' }, to_name: { type: 'string' }, to_mail: { type: 'string', format: 'email' },
            subject: { type: 'string' }, content: { type: 'string' }, is_html: { type: 'boolean', default: false },
        },
        example: { from_name: 'Support', to_mail: 'someone@example.org', subject: 'Hello', content: 'Hi there', is_html: false },
    },
    BoundAddress: {
        type: 'object',
        properties: {
            id: { type: 'integer' }, name: { type: 'string' }, created_at: { type: 'string' }, updated_at: { type: 'string' },
            mail_count: { type: 'integer' }, send_count: { type: 'integer' },
        },
    },
    CurrentUser: {
        type: 'object',
        properties: {
            user_id: { type: 'integer' }, user_email: { type: 'string' },
            exp: { type: 'integer' }, iat: { type: 'integer' },
            is_admin: { type: 'boolean', description: 'true when the role equals ADMIN_USER_ROLE.' },
            access_token: { type: ['string', 'null'], description: 'Role token for the `x-user-access-token` header (valid 1 hour).' },
            new_user_token: { type: ['string', 'null'], description: 'A renewed user JWT when the current one expires within 7 days.' },
            user_role: { oneOf: [ref('UserRole'), { type: 'null' }] },
        },
    },
    Passkey: {
        type: 'object',
        properties: {
            passkey_id: { type: 'string' }, passkey_name: { type: 'string' },
            created_at: { type: 'string' }, updated_at: { type: 'string' },
        },
    },
    Jwt: {
        type: 'object', properties: { jwt: { type: 'string' } },
    },
};

export const clientPaths: Record<string, Record<string, Operation>> = {
    // ---------------- Mailbox API (/api/*) ----------------
    '/api/new_address': {
        post: op('Mailbox · Address', 'Create an address (optionally with its webhook)', {
            description: 'No credential needed. When `x-user-token` is sent the address is bound to that user; '
                + 'add `x-user-access-token` so the role address limit applies instead of the global one.',
            requestBody: body({
                allOf: [ref('NewAddressRequest'), { type: 'object', properties: turnstile }],
            }, { name: 'support', domain: 'example.com', webhook: webhookExample }),
            responses: ok(ref('NewAddressResponse')),
        }, [[], ['UserToken', 'UserAccessToken']]),
    },
    '/api/address_login': {
        post: op('Mailbox · Address', 'Log in with address and password, returns the address JWT', {
            description: HASHED,
            requestBody: body({
                type: 'object', required: ['email', 'password'],
                properties: { email: { type: 'string' }, password: hashedPassword, ...turnstile },
            }),
            responses: ok({ type: 'object', properties: { jwt: { type: 'string' }, address: { type: 'string' } } }),
        }, PUBLIC),
    },
    '/api/settings': {
        get: op('Mailbox · Address', 'Address settings', { responses: ok(ref('AddressSettings')) }, MAILBOX_ROLE),
    },
    '/api/address_change_password': {
        post: op('Mailbox · Address', 'Change the address password', {
            requestBody: body({ type: 'object', required: ['new_password'], properties: { new_password: hashedPassword } }),
        }, MAILBOX),
    },
    '/api/delete_address': {
        delete: op('Mailbox · Address', 'Delete the address with its mails', {}, MAILBOX),
    },
    '/api/mails': {
        get: op('Mailbox · Mails', 'List mails (raw MIME)', {
            description: 'Same list as `GET /api/parsed_mails`, but each mail is the raw MIME source in `raw`. ' + READ_INBOX,
            parameters: paging, responses: ok(list('Mail')),
        }, MAILBOX),
    },
    '/api/mail/{mail_id}': {
        get: op('Mailbox · Mails', 'Get one mail (raw MIME)', {
            description: '`mail_id` is the `id` of an item of `GET /api/mails` or `GET /api/parsed_mails`. '
                + 'Returns `null` when the mail does not belong to the address of the JWT.',
            parameters: [mailId], responses: ok({ oneOf: [ref('Mail'), { type: 'null' }] }),
        }, MAILBOX),
    },
    '/api/parsed_mails': {
        get: op('Mailbox · Mails', 'Read the inbox of the address (parsed, newest first)', {
            description: READ_INBOX,
            parameters: paging, responses: ok(list('ParsedMail')),
        }, MAILBOX),
    },
    '/api/parsed_mail/{mail_id}': {
        get: op('Mailbox · Mails', 'Get one mail, parsed by the server', {
            description: '`mail_id` is the `id` of an item of `GET /api/parsed_mails`: list the inbox first. '
                + 'Returns `null` when the mail does not belong to the address of the JWT.',
            parameters: [mailId], responses: ok({ oneOf: [ref('ParsedMail'), { type: 'null' }] }),
        }, MAILBOX),
    },
    '/api/mails/{id}': {
        delete: op('Mailbox · Mails', 'Delete a mail', { parameters: [pathParam('id', 'Mail id.')] }, MAILBOX),
    },
    '/api/mails/{id}/read': {
        patch: op('Mailbox · Mails', 'Mark a mail read or unread', {
            parameters: [pathParam('id', 'Mail id.')],
            requestBody: body({ type: 'object', required: ['isUnread'], properties: { isUnread: { type: 'boolean' } } }, { isUnread: false }),
        }, MAILBOX),
    },
    '/api/clear_inbox': {
        delete: op('Mailbox · Mails', 'Delete every received mail', {}, MAILBOX),
    },
    '/api/send_balance': {
        get: op('Mailbox · Send', 'Send balance of the address', { responses: ok(ref('SendBalance')) }, MAILBOX_ROLE),
    },
    '/api/request_send_mail_access': {
        post: op('Mailbox · Send', 'Request permission to send mail', { responses: status }, MAILBOX),
    },
    '/api/send_mail': {
        post: op('Mailbox · Send', 'Send a mail from the address', {
            requestBody: body(ref('MailboxSendMailRequest')), responses: status,
        }, MAILBOX_ROLE),
    },
    '/external/api/send_mail': {
        post: op('Mailbox · Send', 'Send a mail with the address JWT in the body', {
            description: 'For clients that cannot set headers: put the address JWT in `token`.',
            requestBody: body({
                allOf: [ref('MailboxSendMailRequest'), { type: 'object', required: ['token'], properties: { token: { type: 'string', description: 'Address JWT.' } } }],
            }),
            responses: status,
        }, PUBLIC),
    },
    '/api/sendbox': {
        get: op('Mailbox · Send', 'List sent mails', { parameters: paging, responses: ok(list('SendboxItem')) }, MAILBOX),
    },
    '/api/sendbox/{id}': {
        delete: op('Mailbox · Send', 'Delete a sent mail', { parameters: [pathParam('id', 'Sent mail id.')] }, MAILBOX),
    },
    '/api/clear_sent_items': {
        delete: op('Mailbox · Send', 'Delete every sent mail', {}, MAILBOX),
    },
    '/api/webhook/settings': {
        get: op('Mailbox · Webhook', 'Get the address webhook', { responses: ok(ref('WebhookSettings')) }, MAILBOX),
        post: op('Mailbox · Webhook', 'Save the address webhook', { requestBody: body(ref('WebhookSettings'), webhookExample) }, MAILBOX),
    },
    '/api/webhook/test': {
        post: op('Mailbox · Webhook', 'Send a test call with the given settings', {
            requestBody: body({ allOf: [ref('WebhookSettings'), { type: 'object', properties: { mail_id: { type: 'integer', description: 'Use this mail as sample data.' } } }] }),
        }, MAILBOX),
    },
    '/api/webhook/check_filter': {
        post: op('Mailbox · Webhook', 'Check a filter expression against a mail', {
            requestBody: body({ type: 'object', properties: { filter: { type: 'object' }, mail_id: { type: 'integer' } } }),
            responses: ok({ type: 'object', properties: { success: { type: 'boolean' }, matched: { type: 'boolean' } } }),
        }, MAILBOX),
    },
    '/api/auto_reply': {
        get: op('Mailbox · Auto reply', 'Get the auto reply', { responses: ok(ref('AutoReply')) }, MAILBOX),
        post: op('Mailbox · Auto reply', 'Save the auto reply', {
            requestBody: body({ type: 'object', required: ['auto_reply'], properties: { auto_reply: ref('AutoReply') } }),
        }, MAILBOX),
    },
    '/api/attachment/list': {
        get: op('Mailbox · Attachments (S3)', 'List uploaded files', {
            responses: ok({ type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' } } } } } }),
        }, MAILBOX),
    },
    '/api/attachment/put_url': {
        post: op('Mailbox · Attachments (S3)', 'Get a signed upload URL', {
            requestBody: body({ type: 'object', required: ['key'], properties: { key: { type: 'string', description: 'File name.' } } }),
            responses: ok({ type: 'object', properties: { url: { type: 'string' } } }),
        }, MAILBOX),
    },
    '/api/attachment/get_url': {
        post: op('Mailbox · Attachments (S3)', 'Get a signed download URL', {
            requestBody: body({ type: 'object', required: ['key'], properties: { key: { type: 'string' } } }),
            responses: ok({ type: 'object', properties: { url: { type: 'string' } } }),
        }, MAILBOX),
    },
    '/api/attachment/delete': {
        post: op('Mailbox · Attachments (S3)', 'Delete an uploaded file', {
            requestBody: body({ type: 'object', required: ['key'], properties: { key: { type: 'string' } } }),
        }, MAILBOX),
    },
    '/api/mails/{mail_id}/summarize': {
        post: op('Mailbox · AI', 'Summarize a mail', {
            description: 'Send `subject` and `text`, unless ENABLE_MAIL_PROCESSING_READ_FROM_SERVER is on (then the stored mail is read).',
            parameters: [mailId],
            requestBody: body({ type: 'object', properties: { subject: { type: 'string' }, text: { type: 'string' }, format: { type: 'string', enum: ['text', 'html'] } } }),
            responses: ok({ type: 'object', properties: { text: { type: 'string' } } }),
        }, MAILBOX),
    },
    '/api/mails/{mail_id}/translate': {
        post: op('Mailbox · AI', 'Translate a mail', {
            parameters: [mailId],
            requestBody: body({
                type: 'object',
                properties: {
                    subject: { type: 'string' }, text: { type: 'string' }, html: { type: 'string' },
                    targetLanguage: { type: 'string', example: 'en' }, format: { type: 'string', enum: ['text', 'html'] },
                },
            }),
            responses: ok({ type: 'object', properties: { subject: { type: 'string' }, text: { type: 'string' }, html: { type: 'string' } } }),
        }, MAILBOX),
    },
    '/api/mails/custom-model': {
        get: op('Mailbox · AI', 'Check whether a custom model base URL may be used', {
            parameters: [queryParam('baseUrl', 'Base URL of an OpenAI-compatible API.', { type: 'string' }, true)],
            responses: ok({ type: 'object', properties: { allowed: { type: 'boolean' } } }),
        }, MAILBOX),
    },
    '/api/mails/{mail_id}/custom-model': {
        post: op('Mailbox · AI', 'Summarize or translate with your own model', {
            description: 'Needs ENABLE_CUSTOM_MAIL_PROCESSING and HTTPS.',
            parameters: [mailId],
            requestBody: body({
                type: 'object', required: ['action', 'baseUrl', 'model', 'subject'],
                properties: {
                    action: { type: 'string', enum: ['summarize', 'translate'] },
                    protocol: { type: 'string' }, baseUrl: { type: 'string' }, model: { type: 'string' }, apiKey: { type: 'string' },
                    subject: { type: 'string' }, text: { type: 'string' }, html: { type: 'string' },
                    targetLanguage: { type: 'string' }, summaryPrompt: { type: 'string' },
                },
            }),
            responses: ok({ type: 'object' }),
        }, MAILBOX),
    },
    '/api/web_push': {
        post: op('Mailbox · Web push', 'Register a push subscription', {
            requestBody: body({
                type: 'object', required: ['address', 'subscription'],
                properties: {
                    address: { type: 'string', description: 'Must match the credential.' },
                    subscription: { type: 'object', description: 'PushSubscription.toJSON() of the browser.' },
                    bindingId: { type: 'string', description: 'Send to renew an existing binding.' },
                },
            }),
            responses: ok({ type: ['object', 'null'], properties: { bindingId: { type: 'string' }, expiresAt: { type: 'string' }, renewAt: { type: 'string' } } }),
        }, MAILBOX),
        put: op('Mailbox · Web push', 'Renew a push subscription', {
            requestBody: body({ type: 'object', required: ['address', 'subscription', 'bindingId'], properties: { address: { type: 'string' }, subscription: { type: 'object' }, bindingId: { type: 'string' } } }),
            responses: ok({ type: ['object', 'null'] }),
        }, MAILBOX),
        delete: op('Mailbox · Web push', 'Remove a push subscription', {
            requestBody: body({ type: 'object', required: ['address', 'bindingId'], properties: { address: { type: 'string' }, bindingId: { type: 'string' }, unconfirmed: { type: 'boolean' } } }),
        }, MAILBOX),
    },
    '/api/web_push/check': {
        post: op('Mailbox · Web push', 'Check whether a push binding is active', {
            requestBody: body({ type: 'object', required: ['address', 'bindingId'], properties: { address: { type: 'string' }, bindingId: { type: 'string' } } }),
            responses: ok({ type: 'object', properties: { active: { type: 'boolean' } } }),
        }, MAILBOX),
    },

    // ---------------- User account API (/user_api/*) ----------------
    '/user_api/open_settings': {
        get: op('User · Account', 'Registration settings and OAuth2 providers', {
            responses: ok({
                type: 'object',
                properties: {
                    enable: { type: 'boolean' }, enableMailVerify: { type: 'boolean' },
                    oauth2ClientIDs: { type: 'array', items: { type: 'object', properties: { clientID: { type: 'string' }, name: { type: 'string' }, icon: { type: 'string' } } } },
                },
            }),
        }, PUBLIC),
    },
    '/user_api/verify_code': {
        post: op('User · Account', 'Mail a registration code', {
            ...ADMIN_DOCS_ONLY,
            requestBody: body({ type: 'object', required: ['email'], properties: { email: { type: 'string' }, ...turnstile } }),
            responses: ok({ type: 'object', properties: { success: { type: 'boolean' }, expirationTtl: { type: 'integer', example: 300 } } }),
        }, PUBLIC),
    },
    '/user_api/register': {
        post: op('User · Account', 'Register a user', {
            ...ADMIN_DOCS_ONLY,
            description: HASHED,
            requestBody: body({
                type: 'object', required: ['email', 'password'],
                properties: {
                    email: { type: 'string' }, password: hashedPassword,
                    code: { type: 'string', description: 'Code from /user_api/verify_code, when mail verification is on.' }, ...turnstile,
                },
            }),
        }, PUBLIC),
    },
    '/user_api/login': {
        post: op('User · Account', 'Log in, returns the user JWT for x-user-token', {
            description: HASHED,
            requestBody: body({
                type: 'object', required: ['email', 'password'],
                properties: { email: { type: 'string' }, password: hashedPassword, ...turnstile },
            }),
            responses: ok(ref('Jwt')),
        }, PUBLIC),
    },
    '/user_api/settings': {
        get: op('User · Account', 'Current user, role and role token', {
            description: '`access_token` is the value for the `x-user-access-token` header.',
            responses: ok(ref('CurrentUser')),
        }, USER),
    },
    '/user_api/bind_address': {
        get: op('User · Addresses', 'Addresses bound to the user', {
            parameters: [...paging, queryParam('query', 'Only addresses that contain this text.')],
            responses: ok(list('BoundAddress')),
        }, USER),
        post: op('User · Addresses', 'Bind the address of an address JWT to the user', {
            description: 'Send both the user token and the `Authorization: Bearer <address JWT>` of the address to bind.',
        }, [['UserToken', 'AddressJwt'], ['UserToken', 'AddressJwt', 'UserAccessToken']]),
    },
    '/user_api/bind_address_jwt/{address_id}': {
        get: op('User · Addresses', 'Get the address JWT of a bound address', {
            description: 'Use this JWT as `AddressJwt` in the Mailbox tab, then `GET /api/parsed_mails` reads the inbox of that address, parsed.',
            parameters: [pathParam('address_id', 'Address id (see GET /user_api/bind_address).')],
            responses: ok(ref('Jwt')),
        }, USER),
    },
    '/user_api/unbind_address': {
        post: op('User · Addresses', 'Unbind an address', {
            requestBody: body({ type: 'object', required: ['address_id'], properties: { address_id: { type: 'integer' } } }),
        }, USER),
    },
    '/user_api/transfer_address': {
        post: op('User · Addresses', 'Move a bound address to another user', {
            requestBody: body({ type: 'object', required: ['address_id', 'target_user_email'], properties: { address_id: { type: 'integer' }, target_user_email: { type: 'string' } } }),
        }, USER),
    },
    '/user_api/mails': {
        get: op('User · Mails', 'Mails of all bound addresses (raw MIME)', {
            description: 'Add `?address=name@example.com` for the inbox of one bound address. Mails are raw MIME (`raw`); '
                + 'for parsed mails, get the address JWT with `GET /user_api/bind_address_jwt/{address_id}` '
                + 'and call `GET /api/parsed_mails` in the Mailbox tab.',
            parameters: [...paging, queryParam('address', 'Only mails of this address, e.g. name@example.com.')],
            responses: ok(list('Mail')),
        }, USER),
    },
    '/user_api/mails/{id}': {
        delete: op('User · Mails', 'Delete a mail of a bound address', { parameters: [pathParam('id', 'Mail id.')] }, USER),
    },
    '/user_api/address/{address_id}/settings': {
        get: op('User · Send', 'Send balance of a bound address', {
            parameters: [pathParam('address_id', 'Bound address id.')], responses: ok(ref('SendBalance')),
        }, USER_ROLE),
    },
    '/user_api/address/{address_id}/request_send_mail_access': {
        post: op('User · Send', 'Request send access for a bound address', {
            parameters: [pathParam('address_id', 'Bound address id.')], responses: status,
        }, USER_ROLE),
    },
    '/user_api/address/{address_id}/send_mail': {
        post: op('User · Send', 'Send a mail from a bound address', {
            parameters: [pathParam('address_id', 'Bound address id.')],
            requestBody: body(ref('MailboxSendMailRequest')), responses: status,
        }, USER_ROLE),
    },
    '/user_api/sendbox': {
        get: op('User · Send', 'Sent mails of all bound addresses', {
            parameters: [...paging, queryParam('address', 'Only mails sent by this address.')],
            responses: ok(list('SendboxItem')),
        }, USER),
    },
    '/user_api/sendbox/{mail_id}': {
        delete: op('User · Send', 'Delete a sent mail', { parameters: [pathParam('mail_id', 'Sent mail id.')] }, USER),
    },
    '/user_api/webhook/settings': {
        get: op('User · Webhook', 'Get the account webhook', {
            description: 'One webhook for the whole account: it fires for every address bound to the user.',
            responses: ok(ref('WebhookSettings')),
        }, USER),
        post: op('User · Webhook', 'Save the account webhook', { requestBody: body(ref('WebhookSettings'), webhookExample) }, USER),
    },
    '/user_api/webhook/test': {
        post: op('User · Webhook', 'Send a test call with the given settings', {
            requestBody: body({ allOf: [ref('WebhookSettings'), { type: 'object', properties: { mail_id: { type: 'integer' } } }] }),
        }, USER),
    },
    '/user_api/webhook/check_filter': {
        post: op('User · Webhook', 'Check a filter expression against a mail of the user', {
            requestBody: body({ type: 'object', properties: { filter: { type: 'object' }, mail_id: { type: 'integer' } } }),
            responses: ok({ type: 'object', properties: { success: { type: 'boolean' }, matched: { type: 'boolean' } } }),
        }, USER),
    },
    '/user_api/passkey': {
        get: op('User · Passkeys', 'List passkeys', { responses: ok({ type: 'array', items: ref('Passkey') }) }, USER),
    },
    '/user_api/passkey/rename': {
        post: op('User · Passkeys', 'Rename a passkey', {
            requestBody: body({ type: 'object', required: ['passkey_id', 'passkey_name'], properties: { passkey_id: { type: 'string' }, passkey_name: { type: 'string' } } }),
        }, USER),
    },
    '/user_api/passkey/{passkey_id}': {
        delete: op('User · Passkeys', 'Delete a passkey', { parameters: [pathParam('passkey_id', 'Passkey id.', 'string')] }, USER),
    },
    '/user_api/passkey/register_request': {
        post: op('User · Passkeys', 'Start a passkey registration (WebAuthn options)', {
            requestBody: body({ type: 'object', required: ['domain'], properties: { domain: { type: 'string', description: 'Relying party id, e.g. mail.example.com.' } } }),
            responses: ok({ type: 'object' }),
        }, USER),
    },
    '/user_api/passkey/register_response': {
        post: op('User · Passkeys', 'Finish a passkey registration', {
            requestBody: body({ type: 'object', required: ['credential', 'origin'], properties: { credential: { type: 'object' }, origin: { type: 'string' }, passkey_name: { type: 'string' } } }),
        }, USER),
    },
    '/user_api/passkey/authenticate_request': {
        post: op('User · Passkeys', 'Start a passkey login (WebAuthn options)', {
            requestBody: body({ type: 'object', required: ['domain'], properties: { domain: { type: 'string' } } }),
            responses: ok({ type: 'object' }),
        }, PUBLIC),
    },
    '/user_api/passkey/authenticate_response': {
        post: op('User · Passkeys', 'Finish a passkey login, returns the user JWT', {
            requestBody: body({ type: 'object', required: ['domain', 'credential', 'origin'], properties: { domain: { type: 'string' }, credential: { type: 'object' }, origin: { type: 'string' } } }),
            responses: ok(ref('Jwt')),
        }, PUBLIC),
    },
    '/user_api/oauth2/login_url': {
        get: op('User · OAuth2', 'Authorization URL of an OAuth2 provider', {
            parameters: [
                queryParam('clientID', 'clientID from /user_api/open_settings.', { type: 'string' }, true),
                queryParam('state', 'Random state echoed back to the callback.', { type: 'string' }, true),
            ],
            responses: ok({ type: 'object', properties: { url: { type: 'string' } } }),
        }, PUBLIC),
    },
    '/user_api/oauth2/callback': {
        post: op('User · OAuth2', 'Exchange the OAuth2 code for a user JWT', {
            requestBody: body({ type: 'object', required: ['clientID', 'code'], properties: { clientID: { type: 'string' }, code: { type: 'string' } } }),
            responses: ok(ref('Jwt')),
        }, PUBLIC),
    },

    // ---------------- Public (/open_api/*) ----------------
    '/open_api/settings': {
        get: op('Public', 'Site settings for the frontend', { responses: ok({ type: 'object' }) }, PUBLIC),
    },
    '/open_api/site_login': {
        post: op('Public', 'Check the global site password (PASSWORDS)', {
            requestBody: body({ type: 'object', required: ['password'], properties: { password: hashedPassword, ...turnstile } }),
        }, PUBLIC),
    },
    '/open_api/admin_login': {
        post: op('Public', 'Check an admin password', {
            requestBody: body({ type: 'object', required: ['password'], properties: { password: hashedPassword, ...turnstile } }),
        }, PUBLIC),
    },
    '/open_api/credential_login': {
        post: op('Public', 'Check an address JWT', {
            requestBody: body({ type: 'object', required: ['credential'], properties: { credential: { type: 'string', description: 'Address JWT.' }, ...turnstile } }),
        }, PUBLIC),
    },
    '/open_api/a/{mail_id}/{index}/{expires}/{signature}': {
        get: op('Public', 'Download a webhook attachment link', {
            description: 'Signed links used by the `${attachmentLinks}` webhook placeholder.',
            parameters: [
                pathParam('mail_id', 'Mail id.'), pathParam('index', 'Attachment index.'),
                pathParam('expires', 'Expiry (unix seconds).'), pathParam('signature', 'Link signature.', 'string'),
            ],
            responses: { 200: { description: 'The attachment', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } } },
        }, PUBLIC),
    },
    '/open_api/openapi.json': {
        get: op('Public', 'This OpenAPI document', { responses: ok({ type: 'object' }) }, PUBLIC),
    },
};
