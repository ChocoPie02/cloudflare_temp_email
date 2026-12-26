<script setup lang="ts">
import { computed, h, ref } from 'vue'
import type { Component } from 'vue'
import type { MenuOption } from 'naive-ui'
import { NIcon } from 'naive-ui'
import { useLocalStorage } from '@vueuse/core'
import { MenuOpenOutlined, MenuOutlined, OpenInNewOutlined } from '@vicons/material'
import { useIsMobile } from '../utils/composables'

export interface DashboardItem {
  key: string
  label: string
  icon?: Component
  /** Items with the same group label are shown under one heading. */
  group?: string
  /** External link: opened in a new tab instead of being selected. */
  href?: string
}

const props = defineProps<{
  items: DashboardItem[]
  modelValue: string
  /** Heading above the menu, e.g. "Admin console". */
  title?: string
  subtitle?: string
  sectionsLabel?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const isMobile = useIsMobile()
const collapsed = useLocalStorage('dashboardSiderCollapsed', false)
const showDrawer = ref(false)

const renderIcon = (icon?: Component) => icon ? () => h(NIcon, null, { default: () => h(icon) }) : undefined

const toOption = (item: DashboardItem): MenuOption => ({
  key: item.href ? `link:${item.key}` : item.key,
  label: item.href
    ? () => h('a', { href: item.href, target: '_blank', rel: 'noopener noreferrer', class: 'dashboard-menu-link' }, [
      item.label,
      h(NIcon, { size: 14, class: 'dashboard-menu-link__icon' }, { default: () => h(OpenInNewOutlined) }),
    ])
    : item.label,
  icon: renderIcon(item.icon),
})

const menuOptions = computed<MenuOption[]>(() => {
  const options: MenuOption[] = []
  const groups = new Map<string, MenuOption[]>()
  for (const item of props.items) {
    if (!item.group) {
      options.push(toOption(item))
      continue
    }
    let children = groups.get(item.group)
    if (!children) {
      children = []
      groups.set(item.group, children)
      options.push({ type: 'group', key: `group:${item.group}`, label: item.group, children })
    }
    children.push(toOption(item))
  }
  return options
})

const activeItem = computed(() => props.items.find(item => item.key === props.modelValue && !item.href))

const select = (key: string) => {
  if (key.startsWith('link:')) return
  emit('update:modelValue', key)
  showDrawer.value = false
}
</script>

<template>
  <div class="dashboard-layout"
    :class="{ 'dashboard-layout--mobile': isMobile, 'dashboard-layout--collapsed': collapsed && !isMobile }">
    <aside v-if="!isMobile" class="dashboard-sider" aria-label="Sections">
      <div class="dashboard-sider__head">
        <div v-if="!collapsed" class="dashboard-sider__titles">
          <div class="dashboard-sider__title">{{ title }}</div>
          <div v-if="subtitle" class="dashboard-sider__subtitle">{{ subtitle }}</div>
        </div>
        <n-button quaternary circle size="small" class="dashboard-sider__toggle"
          :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'" @click="collapsed = !collapsed">
          <template #icon>
            <n-icon :component="collapsed ? MenuOutlined : MenuOpenOutlined" />
          </template>
        </n-button>
      </div>
      <n-menu
        :value="modelValue"
        :options="menuOptions"
        :collapsed="collapsed"
        :collapsed-width="64"
        :collapsed-icon-size="20"
        :icon-size="18"
        :indent="14"
        @update:value="select"
      />
      <div v-if="$slots['sidebar-footer'] && !collapsed" class="dashboard-sider__footer">
        <slot name="sidebar-footer" />
      </div>
    </aside>

    <section class="dashboard-main">
      <header class="dashboard-main__head">
        <n-button v-if="isMobile" secondary size="small" class="dashboard-main__sections" @click="showDrawer = true">
          <template #icon>
            <n-icon :component="MenuOutlined" />
          </template>
          {{ sectionsLabel || title }}
        </n-button>
        <div class="dashboard-main__titles">
          <h2 class="dashboard-main__title">{{ activeItem?.label }}</h2>
          <div v-if="activeItem?.group" class="dashboard-main__crumb">{{ activeItem.group }}</div>
        </div>
        <div class="dashboard-main__actions">
          <slot name="actions" />
        </div>
      </header>
      <div class="dashboard-main__body">
        <slot />
      </div>
    </section>

    <n-drawer v-if="isMobile" v-model:show="showDrawer" placement="left" :width="280">
      <n-drawer-content :title="title" closable :native-scrollbar="false">
        <n-menu :value="modelValue" :options="menuOptions" :indent="14" @update:value="select" />
        <div v-if="$slots['sidebar-footer']" class="dashboard-sider__footer">
          <slot name="sidebar-footer" />
        </div>
      </n-drawer-content>
    </n-drawer>
  </div>
</template>

<style scoped>
.dashboard-layout {
  display: grid;
  grid-template-columns: var(--dashboard-sidebar-width, 248px) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
  padding: 16px 20px 32px;
  text-align: start;
}

.dashboard-layout--collapsed {
  grid-template-columns: 72px minmax(0, 1fr);
}

.dashboard-layout--mobile {
  grid-template-columns: minmax(0, 1fr);
  padding: 8px 0 24px;
  gap: 12px;
}

.dashboard-sider {
  position: sticky;
  top: calc(var(--dashboard-header-height, 60px) + 12px);
  max-height: calc(100vh - var(--dashboard-header-height, 60px) - 24px);
  overflow-y: auto;
  padding: 12px 8px;
  border: 1px solid var(--sidebar-border);
  border-radius: 14px;
  background: var(--card);
  box-shadow: var(--shadow-card);
}

.dashboard-sider__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px 10px;
  margin-bottom: 6px;
  border-bottom: 1px solid var(--border);
}

.dashboard-layout--collapsed .dashboard-sider__head {
  justify-content: center;
}

.dashboard-sider__titles {
  min-width: 0;
}

.dashboard-sider__title {
  font-size: 14px;
  font-weight: 650;
  color: var(--foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dashboard-sider__subtitle {
  font-size: 12px;
  color: var(--muted-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dashboard-sider__footer {
  margin-top: 8px;
  padding: 10px 8px 2px;
  border-top: 1px solid var(--border);
}

.dashboard-sider :deep(.n-menu-item-group-title) {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.dashboard-main {
  min-width: 0;
}

.dashboard-main__head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  margin-bottom: 12px;
}

.dashboard-main__titles {
  min-width: 0;
  flex: 1 1 auto;
}

.dashboard-main__title {
  margin: 0;
  font-size: 20px;
  font-weight: 650;
  line-height: 1.25;
  letter-spacing: -0.01em;
  color: var(--foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dashboard-main__crumb {
  font-size: 12px;
  color: var(--muted-foreground);
}

.dashboard-main__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}

.dashboard-main__body {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--card);
  box-shadow: var(--shadow-card);
}

.dashboard-layout--mobile .dashboard-main__head {
  flex-wrap: wrap;
}

.dashboard-layout--mobile .dashboard-main__title {
  font-size: 17px;
}

/* on narrow screens each section brings its own cards, so drop the frame */
.dashboard-layout--mobile .dashboard-main__body {
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

:deep(.dashboard-menu-link) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: inherit;
  text-decoration: none;
}

:deep(.dashboard-menu-link__icon) {
  opacity: 0.6;
}
</style>
