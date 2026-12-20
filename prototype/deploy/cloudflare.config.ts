import { defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'jetverse',
    compatibilityDate: '2026-12-20',
    domains: ['jet.bernoussama.com'],
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, traces: { enabled: true } }
  }
})
