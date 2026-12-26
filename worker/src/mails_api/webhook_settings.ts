import { Context } from "hono";
import { WebhookSettings, RawMailRow } from "../models";
import { sendWebhook, compileWebhookFilter } from "../common";
import { commonParseMail } from "../utils/mail_parser";
import { resolveRawEmail } from "../gzip";
import { getWebhookAttachments } from '../utils/webhook';
import {
    getAddressWebhook, isAddressAllowedForWebhook, saveAddressWebhook, validateWebhookSettings
} from '../utils/webhook_store';
import i18n from "../i18n";

async function getWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const msgs = i18n.getMessagesbyContext(c);
    const { address } = c.get("jwtPayload")
    if (!await isAddressAllowedForWebhook(c, address)) {
        return c.text(msgs.WebhookNotAllowedForUserMsg, 403);
    }
    const settings = await getAddressWebhook(c, address) || new WebhookSettings();
    return c.json(settings);
}


async function saveWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const msgs = i18n.getMessagesbyContext(c);
    const settings = await c.req.json<WebhookSettings>();
    const validationError = validateWebhookSettings(c, settings);
    if (validationError) return c.text(validationError, 400);
    const { address } = c.get("jwtPayload")
    if (!await isAddressAllowedForWebhook(c, address)) {
        return c.text(msgs.WebhookNotAllowedForUserMsg, 403);
    }
    await saveAddressWebhook(c, address, settings);
    return c.json({ success: true })
}

async function checkWebhookFilter(c: Context<HonoCustomType>): Promise<Response> {
    const msgs = i18n.getMessagesbyContext(c);
    const { address } = c.get("jwtPayload");
    if (!address) return c.text(msgs.InvalidAddressCredentialMsg, 401);
    const settings = await c.req.json<Pick<WebhookSettings, 'filter'> & { mail_id?: number }>();
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        return c.text(msgs.InvalidRequestBodyMsg, 400);
    }
    let match: ReturnType<typeof compileWebhookFilter>;
    try {
        match = compileWebhookFilter(settings.filter);
    } catch (error) {
        return c.text(`${msgs.InvalidWebhookFilterMsg}: ${(error as Error).message}`, 400);
    }
    const requestedMailId = settings.mail_id;
    if (requestedMailId !== undefined && (!Number.isSafeInteger(requestedMailId) || requestedMailId <= 0)) {
        return c.text(msgs.InvalidMailIdMsg, 400);
    }
    const mailRow = requestedMailId !== undefined ? await c.env.DB.prepare(
        `SELECT * FROM raw_mails WHERE id = ? AND address = ?`
    ).bind(requestedMailId, address).first<RawMailRow>() : await c.env.DB.prepare(
        `SELECT * FROM raw_mails WHERE address = ? ORDER BY RANDOM() LIMIT 1`
    ).bind(address).first<RawMailRow>();
    if (!mailRow) return c.text(msgs.MailNotFoundMsg, 404);
    const raw = await resolveRawEmail(c.env.DB, mailRow);
    const parsedEmail = await commonParseMail({ rawEmail: raw });
    try {
        return c.json({ success: true, matched: match(parsedEmail, address) });
    } catch {
        return c.text(msgs.WebhookFilterEvaluationFailedMsg, 400);
    }
}

/**
 * Send settings to the webhook URL using a stored mail, or placeholder
 * values when there is no mail yet. Shared by the address and account APIs.
 */
export async function sendTestWebhook(
    c: Context<HonoCustomType>,
    settings: WebhookSettings,
    mailRow: RawMailRow | null,
    fallbackTo: string,
): Promise<{ success: boolean, message?: string }> {
    const mailId = mailRow?.id;
    const raw = mailRow ? await resolveRawEmail(c.env.DB, mailRow) : "";
    const parsedEmailContext: ParsedEmailContext = { rawEmail: raw };
    const parsedEmail = await commonParseMail(parsedEmailContext);
    return await sendWebhook(settings, {
        attachments: await getWebhookAttachments(c.env, mailRow, parsedEmail?.attachments),
        id: mailId ? String(mailId) : "0",
        url: c.env.FRONTEND_URL ? `${c.env.FRONTEND_URL}?mail_id=${mailId}` : "",
        from: parsedEmail?.sender || "test@test.com",
        to: mailRow?.address || fallbackTo,
        subject: parsedEmail?.subject || "test subject",
        raw: raw || "test raw email",
        parsedText: parsedEmail?.text || "test parsed text",
        parsedHtml: parsedEmail?.html || "test parsed html",
        aiExtract: null,
        aiExtractType: "",
        aiExtractResult: "",
        aiExtractResultText: ""
    });
}

async function testWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const msgs = i18n.getMessagesbyContext(c);
    const settings = await c.req.json<WebhookSettings & { mail_id?: number }>();
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
        return c.text(msgs.InvalidRequestBodyMsg, 400);
    }
    const requestedMailId = settings.mail_id;
    if (requestedMailId !== undefined && (!Number.isSafeInteger(requestedMailId) || requestedMailId <= 0)) {
        return c.text(msgs.InvalidMailIdMsg, 400);
    }
    const { address } = c.get("jwtPayload");
    const mailRow = requestedMailId !== undefined ? await c.env.DB.prepare(
        `SELECT * FROM raw_mails WHERE id = ? AND address = ?`
    ).bind(requestedMailId, address).first<RawMailRow>() : await c.env.DB.prepare(
        `SELECT * FROM raw_mails WHERE address = ? ORDER BY RANDOM() LIMIT 1`
    ).bind(address).first<RawMailRow>();
    if (requestedMailId !== undefined && !mailRow) {
        return c.text(msgs.MailNotFoundMsg, 404);
    }
    const res = await sendTestWebhook(c, settings, mailRow, address);
    if (!res.success) {
        return c.text(res.message || "send webhook error", 400);
    }
    return c.json({ success: true });
}

export default {
    getWebhookSettings,
    saveWebhookSettings,
    testWebhookSettings,
    checkWebhookFilter,
}
