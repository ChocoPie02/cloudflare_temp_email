<script setup lang="ts">
import { computed } from 'vue'
import { useScopedI18n } from '@/i18n/app'
import {
    AlternateEmailOutlined, InboxOutlined, OutboxOutlined, SendOutlined,
    ManageAccountsOutlined, LinkOutlined, WebhookOutlined, ApiOutlined,
} from '@vicons/material'

import { useGlobalState } from '../store'
import { getApiDocsUrl } from '../utils/api-docs'
import DashboardLayout from '../components/DashboardLayout.vue'
import type { DashboardItem } from '../components/DashboardLayout.vue'

import AddressMangement from './user/AddressManagement.vue';
import UserSettingsPage from './user/UserSettings.vue';
import UserBar from './user/UserBar.vue';
import BindAddress from './user/BindAddress.vue';
import UserMailBox from './user/UserMailBox.vue';
import UserSendBox from './user/UserSendBox.vue';
import AccountWebhook from './user/AccountWebhook.vue';

const {
    userTab, userSettings, openSettings, showUserSystem
} = useGlobalState()

const { t } = useScopedI18n('views.User')
const { t: userMailT } = useScopedI18n('views.user.UserSendBox')

const dashboardItems = computed<DashboardItem[]>(() => {
    const mail = t('groupMail')
    const account = t('groupAccount')
    const items: (DashboardItem | false)[] = [
        { key: 'address_management', label: t('address_management'), icon: AlternateEmailOutlined, group: mail },
        { key: 'user_mail_box_tab', label: t('user_mail_box_tab'), icon: InboxOutlined, group: mail },
        !!openSettings.value.enableSendMail && { key: 'user_sendbox', label: userMailT('sendbox'), icon: OutboxOutlined, group: mail },
        !!openSettings.value.enableSendMail && { key: 'user_send_mail', label: t('send_mail'), icon: SendOutlined, group: mail },
        !!openSettings.value.enableWebhook && { key: 'webhook', label: t('webhook'), icon: WebhookOutlined, group: account },
        { key: 'user_settings', label: t('user_settings'), icon: ManageAccountsOutlined, group: account },
        { key: 'bind_address', label: t('bind_address'), icon: LinkOutlined, group: account },
        { key: 'apiDocs', label: t('apiDocs'), icon: ApiOutlined, group: account, href: getApiDocsUrl('user') },
    ]
    return items.filter((item): item is DashboardItem => !!item)
})

// fall back to the first section when the stored tab is hidden
const activeUserTab = computed({
    get: () => dashboardItems.value.some(item => item.key === userTab.value)
        ? userTab.value
        : 'address_management',
    set: (value: string) => { userTab.value = value },
})
</script>

<template>
    <div v-if="showUserSystem">
        <UserBar />
        <DashboardLayout v-if="userSettings.user_email" v-model="activeUserTab" :items="dashboardItems"
            :title="t('userCenter')" :sections-label="t('sections')">
            <AddressMangement v-if="activeUserTab === 'address_management'" />
            <UserMailBox v-if="activeUserTab === 'user_mail_box_tab'" />
            <UserSendBox v-if="openSettings.enableSendMail && activeUserTab === 'user_sendbox'" mode="sendbox" />
            <UserSendBox v-if="openSettings.enableSendMail && activeUserTab === 'user_send_mail'" mode="send_mail"
                @sent="userTab = 'user_sendbox'" />
            <AccountWebhook v-if="openSettings.enableWebhook && activeUserTab === 'webhook'" />
            <UserSettingsPage v-if="activeUserTab === 'user_settings'" />
            <BindAddress v-if="activeUserTab === 'bind_address'" />
        </DashboardLayout>
    </div>
</template>
