import { Context } from "hono";

import { RawMailRow, WebhookSettings } from "../models";
import { compileWebhookFilter } from "../common";
import { commonParseMail } from "../utils/mail_parser";
import { resolveRawEmail } from "../gzip";
import {
    getAccountWebhook, normalizeWebhookSettings, saveAccountWebhook, validateWebhookSettings
} from "../utils/webhook_store";
import { sendTestWebhook } from "../mails_api/webhook_settings";
import i18n from "../i18n";

/**
 * Pick a mail from any address bound to the user: the requested one when
 * mail_id is given, else the newest one.
 */
const getUserMailRow = async (
    c: Context<HonoCustomType>, userId: number, mailId: number | undefined
): Promise<RawMailRow | null> => {
    const boundAddresses = `SELECT a.name FROM address a`
        + ` JOIN users_address ua ON ua.address_id = a.id`
        + ` WHERE ua.user_id = ?`;
    if (mailId !== undefined) {
        return await c.env.DB.prepare(
            `SELECT * FROM raw_mails WHERE id = ? AND address IN (${boundAddresses})`
        ).bind(mailId, userId).first<RawMailRow>();
    }
    return await c.env.DB.prepare(
        `SELECT * FROM raw_mails WHERE address IN (${boundAddresses})`
        + ` ORDER BY id DESC LIMIT 1`
    ).bind(userId).first<RawMailRow>();
};

const parseMailId = (value: unknown): number | undefined | null => {
    if (value === undefined) return undefined;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null;
    return value;
};

async function getWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const { user_id } = c.get("userPayload");
    const settings = await getAccountWebhook(c, user_id) || new WebhookSettings();
    return c.json(settings);
}

async function saveWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const { user_id } = c.get("userPayload");
    const settings = await c.req.json<WebhookSettings>();
    const validationError = validateWebhookSettings(c, settings);
    if (validationError) return c.text(validationError, 400);
    await saveAccountWebhook(c, user_id, normalizeWebhookSettings(settings));
    return c.json({ success: true });
}

async function testWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const msgs = i18n.getMessagesbyContext(c);
    const { user_id, user_email } = c.get("userPayload");
    const settings = await c.req.json<WebhookSettings & { mail_id?: number }>();
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
        return c.text(msgs.InvalidRequestBodyMsg, 400);
    }
    const mailId = parseMailId(settings.mail_id);
    if (mailId === null) return c.text(msgs.InvalidMailIdMsg, 400);
    const mailRow = await getUserMailRow(c, user_id, mailId);
    if (mailId !== undefined && !mailRow) {
        return c.text(msgs.MailNotFoundMsg, 404);
    }
    const res = await sendTestWebhook(c, normalizeWebhookSettings(settings), mailRow, user_email || "test@test.com");
    if (!res.success) {
        return c.text(res.message || "send webhook error", 400);
    }
    return c.json({ success: true });
}

async function checkWebhookFilter(c: Context<HonoCustomType>): Promise<Response> {
    const msgs = i18n.getMessagesbyContext(c);
    const { user_id } = c.get("userPayload");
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
    const mailId = parseMailId(settings.mail_id);
    if (mailId === null) return c.text(msgs.InvalidMailIdMsg, 400);
    const mailRow = await getUserMailRow(c, user_id, mailId);
    if (!mailRow) return c.text(msgs.MailNotFoundMsg, 404);
    const raw = await resolveRawEmail(c.env.DB, mailRow);
    const parsedEmail = await commonParseMail({ rawEmail: raw });
    try {
        return c.json({ success: true, matched: match(parsedEmail, mailRow.address || "") });
    } catch {
        return c.text(msgs.WebhookFilterEvaluationFailedMsg, 400);
    }
}

export default {
    getWebhookSettings,
    saveWebhookSettings,
    testWebhookSettings,
    checkWebhookFilter,
};
