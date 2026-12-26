<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMessage } from 'naive-ui'
import { useScopedI18n } from '@/i18n/app'
import { api } from '../api'
import { getErrorMessage } from '../utils'
import WebhookComponent from './WebhookComponent.vue'

/**
 * Admin editor for the webhook of one address or one user account.
 * Uses /admin/address/:id/webhook and /admin/users/:user_id/webhook.
 */
const props = defineProps<{
  kind: 'address' | 'user'
  id: number | null
  name: string
}>()
const show = defineModel<boolean>('show', { default: false })

const { t } = useScopedI18n('components.EntityWebhookModal')
const message = useMessage()
const configured = ref(true)
// bump to remount the editor after a delete so it shows the defaults again
const editorKey = ref(0)
const deleting = ref(false)

const basePath = computed(() => props.kind === 'address'
  ? `/admin/address/${props.id}/webhook`
  : `/admin/users/${props.id}/webhook`)

const title = computed(() => props.kind === 'address'
  ? t('addressTitle', { name: props.name })
  : t('userTitle', { name: props.name }))

const fetchData = async () => {
  const res = await api.fetch(basePath.value) as { configured: boolean, settings: Record<string, unknown> }
  configured.value = res.configured
  return res.settings
}

const saveSettings = async (settings: unknown) => {
  await api.fetch(basePath.value, { method: 'POST', body: JSON.stringify(settings) })
  configured.value = true
}

// test and filter check run with the admin scope against any stored mail
const testSettings = async (settings: unknown) => {
  await api.fetch('/admin/mail_webhook/test', { method: 'POST', body: JSON.stringify(settings) })
}

const checkFilter = async (filter: unknown) => {
  return await api.fetch('/admin/mail_webhook/check_filter', { method: 'POST', body: JSON.stringify(filter) })
}

const removeWebhook = async () => {
  deleting.value = true
  try {
    await api.fetch(basePath.value, { method: 'DELETE' })
    message.success(t('deleteSuccess'))
    editorKey.value++
  } catch (error) {
    message.error(getErrorMessage(error))
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <n-modal v-model:show="show" preset="card" :title="title" style="width: 860px; max-width: 96vw;">
    <n-space vertical>
      <n-alert type="info" :show-icon="false">
        {{ kind === 'address' ? t('addressHint') : t('userHint') }}
        <template v-if="!configured"><br>{{ t('notConfigured') }}</template>
      </n-alert>
      <WebhookComponent v-if="show && id" :key="`${kind}-${id}-${editorKey}`" :fetchData="fetchData"
        :saveSettings="saveSettings" :testSettings="testSettings" :checkFilter="checkFilter" />
      <n-flex v-if="configured" justify="end">
        <n-popconfirm @positive-click="removeWebhook">
          <template #trigger>
            <n-button tertiary type="error" :loading="deleting">{{ t('delete') }}</n-button>
          </template>
          {{ t('deleteConfirm') }}
        </n-popconfirm>
      </n-flex>
    </n-space>
  </n-modal>
</template>
