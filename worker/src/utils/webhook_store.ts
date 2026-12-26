import { Context } from "hono";

import { CONSTANTS } from "../constants";
import { AdminWebhookSettings, WebhookSettings } from "../models";
import { compileWebhookFilter } from "../common";
import { getBooleanValue } from "../utils";
import { validateOutboundUrl } from "./ssrf";
import i18n from "../i18n";

const addressKey = (address: string) => `${CONSTANTS.WEBHOOK_KV_USER_SETTINGS_KEY}:${address}`;
const accountKey = (userId: number | string) => `${CONSTANTS.WEBHOOK_KV_ACCOUNT_SETTINGS_KEY}:${userId}`;

export const isWebhookAvailable = (c: Context<HonoCustomType>): boolean =>
    !!c.env.KV && getBooleanValue(c.env.ENABLE_WEBHOOK);

/**
 * Fill missing fields with the defaults so API callers can send a partial
 * object such as `{ "enabled": true, "url": "https://..." }`.
 */
export const normalizeWebhookSettings = (settings: Partial<WebhookSettings>): WebhookSettings => ({
    ...new WebhookSettings(),
    ...settings,
});

/**
 * Validate webhook settings sent by a client.
 * Returns an error message, or null when the settings are valid.
 */
export const validateWebhookSettings = (
    c: Context<HonoCustomType>, settings: unknown
): string | null => {
    const msgs = i18n.getMessagesbyContext(c);
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        return msgs.InvalidRequestBodyMsg;
    }
    const webhook = settings as Partial<WebhookSettings>;
    // Only validate the URL on enable, so a legacy blocked URL can still be
    // saved while disabled (turned off); test/delivery always validate.
    if (webhook.enabled) {
        const urlError = validateOutboundUrl(String(webhook.url ?? ''));
        if (urlError) return urlError;
    }
    if (webhook.body !== undefined && typeof webhook.body !== 'string') {
        return msgs.InvalidRequestBodyMsg;
    }
    if (webhook.headers !== undefined && typeof webhook.headers !== 'string') {
        return msgs.InvalidRequestBodyMsg;
    }
    try {
        compileWebhookFilter(webhook.filter);
    } catch (error) {
        return `${msgs.InvalidWebhookFilterMsg}: ${(error as Error).message}`;
    }
    return null;
};

export const isAddressAllowedForWebhook = async (
    c: Context<HonoCustomType>, address: string
): Promise<boolean> => {
    const adminSettings = await c.env.KV.get<AdminWebhookSettings>(CONSTANTS.WEBHOOK_KV_SETTINGS_KEY, "json");
    return !adminSettings?.enableAllowList || adminSettings.allowList.includes(address);
};

export const getAddressWebhook = async (
    c: Context<HonoCustomType>, address: string
): Promise<WebhookSettings | null> => {
    if (!c.env.KV) return null;
    return await c.env.KV.get<WebhookSettings>(addressKey(address), "json");
};

export const saveAddressWebhook = async (
    c: Context<HonoCustomType>, address: string, settings: WebhookSettings
): Promise<void> => {
    await c.env.KV.put(addressKey(address), JSON.stringify(settings));
};

export const deleteAddressWebhook = async (
    c: Context<HonoCustomType>, address: string
): Promise<void> => {
    if (!c.env.KV) return;
    await c.env.KV.delete(addressKey(address));
};

export const getAccountWebhook = async (
    c: Context<HonoCustomType>, userId: number | string
): Promise<WebhookSettings | null> => {
    if (!c.env.KV) return null;
    return await c.env.KV.get<WebhookSettings>(accountKey(userId), "json");
};

export const saveAccountWebhook = async (
    c: Context<HonoCustomType>, userId: number | string, settings: WebhookSettings
): Promise<void> => {
    await c.env.KV.put(accountKey(userId), JSON.stringify(settings));
};

export const deleteAccountWebhook = async (
    c: Context<HonoCustomType>, userId: number | string
): Promise<void> => {
    if (!c.env.KV) return;
    await c.env.KV.delete(accountKey(userId));
};

/** The user account an address is bound to, if any. */
export const getAddressOwnerId = async (
    c: Context<HonoCustomType>, address: string
): Promise<number | null> => {
    return await c.env.DB.prepare(
        `SELECT ua.user_id AS user_id FROM users_address ua`
        + ` JOIN address a ON a.id = ua.address_id`
        + ` WHERE a.name = ? LIMIT 1`
    ).bind(address).first<number>("user_id");
};
