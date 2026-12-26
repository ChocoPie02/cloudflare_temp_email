import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, transformWithEsbuild, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { NaiveUiResolver } from 'unplugin-vue-components/resolvers'
import wasm from 'vite-plugin-wasm'

// Swagger UI assets served at /api-docs/ (copied from swagger-ui-dist, no CDN)
const SWAGGER_UI_FILES = ['swagger-ui.css', 'swagger-ui-bundle.js', 'swagger-ui-standalone-preset.js']
const swaggerUiDir = () => dirname(createRequire(import.meta.url).resolve('swagger-ui-dist/package.json'))

// https://vitejs.dev/config/
export default defineConfig({
  build: {
    outDir: './dist',
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('/echarts/') || id.includes('/zrender/')) return 'vendor-echarts'
          if (id.includes('/@wangeditor/')) return 'vendor-editor'
        },
      },
    },
  },
  plugins: [
    vue(),
    tailwindcss(),
    wasm(),
    {
      name: 'inline-asset-retry',
      async transformIndexHtml() {
        const file = fileURLToPath(new URL('./src/asset-retry.ts', import.meta.url))
        const { code } = await transformWithEsbuild(await readFile(file, 'utf8'), file, {
          format: 'iife', minify: true, sourcemap: false,
        })
        return [{ tag: 'script', children: code, injectTo: 'head-prepend' }]
      },
    },
    ((): Plugin => {
      // API docs page: the build's API_BASE is written to api-docs/config.json so
      // /api-docs/ finds the worker without ?api= when it runs on another domain.
      let apiDocsConfig = '{}'
      return {
        name: 'swagger-ui-assets',
        configResolved(config) {
          apiDocsConfig = JSON.stringify({ API_BASE: config.env.VITE_API_BASE || '' })
        },
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            const path = req.url?.split('?')[0]
            // the SPA fallback would otherwise answer /api-docs/ with the app's index.html
            if (path === '/api-docs' || path === '/api-docs/') {
              res.setHeader('Content-Type', 'text/html')
              res.end(await readFile(fileURLToPath(new URL('./public/api-docs/index.html', import.meta.url))))
              return
            }
            if (path === '/api-docs/config.json') {
              res.setHeader('Content-Type', 'application/json')
              res.end(apiDocsConfig)
              return
            }
            const file = SWAGGER_UI_FILES.find(name => path === `/api-docs/${name}`)
            if (!file) return next()
            res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : 'text/javascript')
            res.end(await readFile(join(swaggerUiDir(), file)))
          })
        },
        async generateBundle() {
          for (const file of SWAGGER_UI_FILES) {
            this.emitFile({ type: 'asset', fileName: `api-docs/${file}`, source: await readFile(join(swaggerUiDir(), file)) })
          }
          this.emitFile({ type: 'asset', fileName: 'api-docs/config.json', source: apiDocsConfig })
        },
      }
    })(),
    {
      name: 'web-push',
      apply: 'build',
      buildStart() {
        this.emitFile({ type: 'chunk', id: './src/web-push.ts', fileName: 'web-push.js' })
      }
    },
    AutoImport({
      dts: false,
      imports: [
        'vue',
        {
          'naive-ui': [
            'useMessage',
            'useNotification',
            'NButton',
            'NPopconfirm',
            'NIcon',
          ]
        }
      ]
    }),
    Components({
      dts: false,
      resolvers: [NaiveUiResolver()]
    }),
    VitePWA({
      registerType: null as unknown as undefined,
      devOptions: {
        enabled: false
      },
      workbox: {
        importScripts: ['/web-push.js'],
        disableDevLogs: true,
        globPatterns: [],
        runtimeCaching: [],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: 'Temp Email',
        short_name: 'Temp Email',
        description: 'Temp Email - Temporary Email',
        theme_color: '#4f46e5',
        background_color: '#f9fafb',
        icons: [
          {
            src: '/logo.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: '/logo.svg',
            sizes: 'any',
            type: 'image/svg+xml'
          }
        ]
      }
    })
  ],
  resolve: {
    alias: [
      {
        find: '@',
        replacement: fileURLToPath(new URL('./src', import.meta.url))
      }
    ]
  },
  define: {
    'import.meta.env.PACKAGE_VERSION': JSON.stringify(process.env.npm_package_version),
  }
})
