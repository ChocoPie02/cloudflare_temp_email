import { Context } from "hono";

import { WebhookSettings } from "../models";
import {
    deleteAccountWebhook, deleteAddressWebhook, getAccountWebhook, getAddressWebhook,
    normalizeWebhookSettings, saveAccountWebhook, saveAddressWebhook, validateWebhookSettings
} from "../utils/webhook_store";
import i18n from "../i18n";

const getAddressName = async (c: Context<HonoCustomType>): Promise<string | null> => {
    const { id } = c.req.param();
    return await c.env.DB.prepare(
        `SELECT name FROM address WHERE id = ?`
    ).bind(id).first<string>("name");
};

const getUserId = async (c: Context<HonoCustomType>): Promise<number | null> => {
    const { user_id } = c.req.param();
    return await c.env.DB.prepare(
        `SELECT id FROM users WHERE id = ?`
    ).bind(user_id).first<number>("id");
};

// Address (mailbox) webhook, managed by the admin without the address JWT

async function getAddressWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const address = await getAddressName(c);
    if (!address) return c.text(i18n.getMessagesbyContext(c).AddressNotFoundMsg, 404);
    const settings = await getAddressWebhook(c, address);
    return c.json({ address, configured: !!settings, settings: settings || new WebhookSettings() });
}

async function saveAddressWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const settings = await c.req.json<WebhookSettings>();
    const address = await getAddressName(c);
    if (!address) return c.text(i18n.getMessagesbyContext(c).AddressNotFoundMsg, 404);
    const validationError = validateWebhookSettings(c, settings);
    if (validationError) return c.text(validationError, 400);
    await saveAddressWebhook(c, address, normalizeWebhookSettings(settings));
    return c.json({ success: true });
}

async function deleteAddressWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const address = await getAddressName(c);
    if (!address) return c.text(i18n.getMessagesbyContext(c).AddressNotFoundMsg, 404);
    await deleteAddressWebhook(c, address);
    return c.json({ success: true });
}

// User account webhook: applies to every address bound to the user

async function getUserWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const userId = await getUserId(c);
    if (!userId) return c.text(i18n.getMessagesbyContext(c).UserNotFoundMsg, 404);
    const settings = await getAccountWebhook(c, userId);
    return c.json({ user_id: userId, configured: !!settings, settings: settings || new WebhookSettings() });
}

async function saveUserWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const settings = await c.req.json<WebhookSettings>();
    const userId = await getUserId(c);
    if (!userId) return c.text(i18n.getMessagesbyContext(c).UserNotFoundMsg, 404);
    const validationError = validateWebhookSettings(c, settings);
    if (validationError) return c.text(validationError, 400);
    await saveAccountWebhook(c, userId, normalizeWebhookSettings(settings));
    return c.json({ success: true });
}

async function deleteUserWebhookSettings(c: Context<HonoCustomType>): Promise<Response> {
    const userId = await getUserId(c);
    if (!userId) return c.text(i18n.getMessagesbyContext(c).UserNotFoundMsg, 404);
    await deleteAccountWebhook(c, userId);
    return c.json({ success: true });
}

export default {
    getAddressWebhookSettings,
    saveAddressWebhookSettings,
    deleteAddressWebhookSettings,
    getUserWebhookSettings,
    saveUserWebhookSettings,
    deleteUserWebhookSettings,
};
