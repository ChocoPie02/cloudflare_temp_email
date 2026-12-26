<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue';
import { useScopedI18n } from '@/i18n/app'
import { useRouter } from 'vue-router'

import { useGlobalState } from '../store'
import { api } from '../api'
import { getErrorMessage, getRouterPathWithLang, hashPassword } from '../utils'
import Turnstile from '../components/Turnstile.vue'
import DashboardLayout from '../components/DashboardLayout.vue'
import type { DashboardItem } from '../components/DashboardLayout.vue'
import {
  RocketLaunchOutlined, AlternateEmailOutlined, PeopleAltOutlined, MailOutlined,
  InsightsOutlined, RedeemOutlined, BuildOutlined, PaletteOutlined,
  AdminPanelSettingsOutlined, InfoOutlined, ApiOutlined,
} from '@vicons/material'
import { Telegram as TelegramIcon } from '@vicons/fa'
import { APP_CONFIG } from '../config'

import SenderAccess from './admin/SenderAccess.vue'
import Statistics from "./admin/Statistics.vue"
import SendBox from './admin/SendBox.vue';
import Account from './admin/Account.vue';
import CreateAccount from './admin/CreateAccount.vue';
import AccountSettings from './admin/AccountSettings.vue';
import UserManagement from './admin/UserManagement.vue';
import UserSettings from './admin/UserSettings.vue';
import UserOauth2Settings from './admin/UserOauth2Settings.vue';
import RoleAddressConfig from './admin/RoleAddressConfig.vue';
import Mails from './admin/Mails.vue';
import MailsUnknow from './admin/MailsUnknow.vue';
import About from './common/About.vue';
import Maintenance from './admin/Maintenance.vue';
import DatabaseManager from './admin/DatabaseManager.vue';
import Appearance from './common/Appearance.vue';
import Telegram from './admin/Telegram.vue';
import Webhook from './admin/Webhook.vue';
import MailWebhook from './admin/MailWebhook.vue';
import WorkerConfig from './admin/WorkerConfig.vue';
import IpBlacklistSettings from './admin/IpBlacklistSettings.vue';
import AiExtractSettings from './admin/AiExtractSettings.vue';
import RedeemCodes from './admin/RedeemCodes.vue';

const {
  adminAuth, showAdminAuth, adminTab, loading,
  showAdminPage, userSettings,
  openSettings, showUserSystem
} = useGlobalState()
const message = useMessage()
const notification = useNotification()
const router = useRouter()

const SendMail = defineAsyncComponent(() => {
  loading.value = true;
  return import('./admin/SendMail.vue')
    .finally(() => loading.value = false);
});

const cfToken = ref('')
const turnstileRef = ref<InstanceType<typeof Turnstile> | null>(null)

const authFunc = async () => {
  try {
    await api.fetch('/open_api/admin_login', {
      method: 'POST',
      body: JSON.stringify({
        password: await hashPassword(tmpAdminAuth.value),
        cf_token: cfToken.value
      })
    });
    adminAuth.value = tmpAdminAuth.value;
    location.reload()
  } catch (error) {
    message.error(getErrorMessage(error));
    turnstileRef.value?.refresh?.();
  }
}

const showLogoutModal = ref(false)

const handleLogout = async () => {
  // 清空管理员认证
  adminAuth.value = '';
  // 重置管理员相关状态
  showAdminAuth.value = false;
  adminTab.value = 'account';
  // 显示成功提示并跳转
  message.success(t('logoutSuccess'));
  await router.push(getRouterPathWithLang('/', locale.value));
}

const { t, locale } = useScopedI18n('views.Admin')

const showAdminPasswordModal = computed(() => !showAdminPage.value || showAdminAuth.value)

// Swagger UI is served by the frontend at /api-docs/ and reads the worker's OpenAPI document
const apiDocsUrl = computed(() => {
  const apiBase = APP_CONFIG.API_BASE.replace(/\/$/, '')
  return apiBase ? `/api-docs/?api=${encodeURIComponent(apiBase)}` : '/api-docs/'
})

const dashboardItems = computed<DashboardItem[]>(() => {
  const setup = t('groupSetup')
  const manage = t('groupManage')
  const system = t('groupSystem')
  const items: (DashboardItem | false)[] = [
    { key: 'qucickSetup', label: t('qucickSetup'), icon: RocketLaunchOutlined, group: setup },
    { key: 'statistics', label: t('statistics'), icon: InsightsOutlined, group: setup },
    { key: 'account', label: t('mailbox_management'), icon: AlternateEmailOutlined, group: manage },
    showUserSystem.value && { key: 'user', label: t('user'), icon: PeopleAltOutlined, group: manage },
    { key: 'mails', label: t('mails'), icon: MailOutlined, group: manage },
    { key: 'telegram', label: t('telegram'), icon: TelegramIcon, group: manage },
    !!openSettings.value.enableRedeemCode && { key: 'redeemCodes', label: t('redeemCodes'), icon: RedeemOutlined, group: manage },
    { key: 'maintenance', label: t('maintenance'), icon: BuildOutlined, group: system },
    { key: 'appearance', label: t('appearance'), icon: PaletteOutlined, group: system },
    { key: 'adminAccount', label: t('adminAccount'), icon: AdminPanelSettingsOutlined, group: system },
    { key: 'about', label: t('about'), icon: InfoOutlined, group: system },
    { key: 'apiDocs', label: t('apiDocs'), icon: ApiOutlined, group: system, href: apiDocsUrl.value },
  ]
  return items.filter((item): item is DashboardItem => !!item)
})

// fall back to the first section when the stored tab is hidden (e.g. user system disabled)
const activeAdminTab = computed({
  get: () => dashboardItems.value.some(item => item.key === adminTab.value && !item.href)
    ? adminTab.value
    : 'account',
  set: (value: string) => { adminTab.value = value },
})
const tmpAdminAuth = ref('')
// 判断是否通过 admin password 登录（而非用户管理员权限）
const isAdminPasswordLogin = computed(() => !!adminAuth.value)

// 获取当前登录方式
const currentLoginMethod = computed(() => {
  if (adminAuth.value) {
    return t('loginViaPassword');
  } else if (userSettings.value.is_admin) {
    return t('loginViaUserAdmin');
  } else if (openSettings.value.disableAdminPasswordCheck) {
    return t('loginViaDisabledCheck');
  }
  return '';
})

onMounted(async () => {
  // make sure openSettings is fetched for turnstile check
  if (!openSettings.value.fetched) await api.getOpenSettings(message, notification);
  // make sure user_id is fetched
  if (!userSettings.value.user_id) await api.getUserSettings(message);
})
</script>

<template>
  <div v-if="openSettings.fetched && userSettings.fetched">
    <n-modal v-model:show="showAdminPasswordModal" :closable="false" :closeOnEsc="false" :maskClosable="false"
      preset="dialog" :title="t('accessHeader')">
      <p>{{ t('accessTip') }}</p>
      <n-input v-model:value="tmpAdminAuth" type="password" show-password-on="click" @keyup.enter="authFunc" />
      <Turnstile ref="turnstileRef" v-if="openSettings.enableGlobalTurnstileCheck" v-model:value="cfToken" />
      <template #action>
        <n-button @click="authFunc" type="primary" :loading="loading">
          {{ t('ok') }}
        </n-button>
      </template>
    </n-modal>
    <DashboardLayout v-if="showAdminPage" v-model="activeAdminTab" :items="dashboardItems"
      :title="t('adminConsole')" :subtitle="openSettings.title" :sections-label="t('sections')">
      <template v-if="activeAdminTab === 'qucickSetup'">
        <n-tabs key="quick-setup-tabs" type="line" animated>
          <n-tab-pane name="database" :tab="t('database')">
            <DatabaseManager />
          </n-tab-pane>
          <n-tab-pane name="account_settings" :tab="t('mailbox_settings')">
            <AccountSettings />
          </n-tab-pane>
          <n-tab-pane v-if="showUserSystem" name="user_settings" :tab="t('user_settings')">
            <UserSettings />
          </n-tab-pane>
          <n-tab-pane name="workerconfig" :tab="t('workerconfig')">
            <WorkerConfig />
          </n-tab-pane>
        </n-tabs>
      </template>
      <template v-if="activeAdminTab === 'account'">
        <n-tabs key="account-tabs" type="line" animated>
          <n-tab-pane name="account" :tab="t('mailbox_list')">
            <Account />
          </n-tab-pane>
          <n-tab-pane name="account_create" :tab="t('mailbox_create')">
            <CreateAccount />
          </n-tab-pane>
          <n-tab-pane name="account_settings" :tab="t('mailbox_settings')">
            <AccountSettings />
          </n-tab-pane>
          <n-tab-pane name="senderAccess" :tab="t('senderAccess')">
            <SenderAccess />
          </n-tab-pane>
          <n-tab-pane name="ipBlacklistSettings" :tab="t('ipBlacklistSettings')">
            <IpBlacklistSettings />
          </n-tab-pane>
          <n-tab-pane name="aiExtractSettings" :tab="t('aiExtractSettings')">
            <AiExtractSettings />
          </n-tab-pane>
          <n-tab-pane name="webhook" :tab="t('webhookSettings')">
            <Webhook />
          </n-tab-pane>
        </n-tabs>
      </template>
      <template v-if="showUserSystem && activeAdminTab === 'user'">
        <n-tabs key="user-tabs" type="line" animated>
          <n-tab-pane name="user_management" :tab="t('user_management')">
            <UserManagement />
          </n-tab-pane>
          <n-tab-pane name="user_settings" :tab="t('user_settings')">
            <UserSettings />
          </n-tab-pane>
          <n-tab-pane name="userOauth2Settings" :tab="t('userOauth2Settings')">
            <UserOauth2Settings />
          </n-tab-pane>
          <n-tab-pane name="roleAddressConfig" :tab="t('roleAddressConfig')">
            <RoleAddressConfig />
          </n-tab-pane>
        </n-tabs>
      </template>
      <template v-if="activeAdminTab === 'mails'">
        <n-tabs key="mails-tabs" type="line" animated>
          <n-tab-pane name="mails" :tab="t('mails')">
            <Mails />
          </n-tab-pane>
          <n-tab-pane name="unknow" :tab="t('unknow')">
            <MailsUnknow />
          </n-tab-pane>
          <n-tab-pane name="sendBox" :tab="t('sendBox')">
            <SendBox />
          </n-tab-pane>
          <n-tab-pane name="sendMail" :tab="t('sendMail')">
            <SendMail />
          </n-tab-pane>
          <n-tab-pane name="mailWebhook" :tab="t('mailWebhook')">
            <MailWebhook />
          </n-tab-pane>
        </n-tabs>
      </template>
      <template v-if="activeAdminTab === 'telegram'">
        <Telegram />
      </template>
      <template v-if="activeAdminTab === 'statistics'">
        <Statistics />
      </template>
      <template v-if="openSettings.enableRedeemCode && activeAdminTab === 'redeemCodes'">
        <RedeemCodes />
      </template>
      <template v-if="activeAdminTab === 'maintenance'">
        <n-tabs key="maintenance-tabs" type="line" animated>
          <n-tab-pane name="database" :tab="t('database')">
            <DatabaseManager />
          </n-tab-pane>
          <n-tab-pane name="workerconfig" :tab="t('workerconfig')">
            <WorkerConfig />
          </n-tab-pane>
          <n-tab-pane name="maintenance" :tab="t('maintenance')">
            <Maintenance />
          </n-tab-pane>
        </n-tabs>
      </template>
      <template v-if="activeAdminTab === 'appearance'">
        <Appearance />
      </template>
      <template v-if="activeAdminTab === 'adminAccount'">
        <div style="display: flex; justify-content: center; padding: 20px;">
          <n-card style="width: 600px;">
            <n-space vertical>
              <n-text strong>{{ t('loginMethod') }}</n-text>
              <n-text>{{ currentLoginMethod }}</n-text>
              <n-divider v-if="isAdminPasswordLogin" />
              <n-button v-if="isAdminPasswordLogin" type="warning" @click="showLogoutModal = true" block>
                {{ t('logout') }}
              </n-button>
            </n-space>
          </n-card>
        </div>
      </template>
      <template v-if="activeAdminTab === 'about'">
        <About />
      </template>
    </DashboardLayout>
    <n-modal v-model:show="showLogoutModal" preset="dialog" :title="t('logoutConfirmTitle')">
      <p>{{ t('logoutConfirmContent') }}</p>
      <template #action>
        <n-button :loading="loading" @click="handleLogout" size="small" tertiary type="warning">
          {{ t('confirm') }}
        </n-button>
      </template>
    </n-modal>
  </div>
</template>

<style scoped>
.n-pagination {
  margin-top: 10px;
  margin-bottom: 10px;
}
</style>
