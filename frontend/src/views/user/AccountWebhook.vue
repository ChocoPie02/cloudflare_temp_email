<script setup lang="ts">
import { useScopedI18n } from '@/i18n/app'
import { api } from '../../api'
import WebhookComponent from '../../components/WebhookComponent.vue'

/** Account webhook: one setting for every address bound to the logged-in user. */
const { t } = useScopedI18n('views.user.AccountWebhook')

const fetchData = async () => await api.fetch('/user_api/webhook/settings')

const saveSettings = async (webhookSettings: unknown) => {
    await api.fetch('/user_api/webhook/settings', {
        method: 'POST',
        body: JSON.stringify(webhookSettings),
    })
}

const testSettings = async (webhookSettings: unknown) => {
    await api.fetch('/user_api/webhook/test', {
        method: 'POST',
        body: JSON.stringify(webhookSettings),
    })
}

const checkFilter = async (filter: unknown) => await api.fetch('/user_api/webhook/check_filter', {
    method: 'POST',
    body: JSON.stringify(filter),
})
</script>

<template>
    <n-space vertical>
        <n-alert type="info" :title="t('title')" :show-icon="false" style="text-align: start;">
            {{ t('description') }}
        </n-alert>
        <WebhookComponent :fetchData="fetchData" :saveSettings="saveSettings" :testSettings="testSettings"
            :checkFilter="checkFilter" />
    </n-space>
</template>
