import { bindings, defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'jetverse',
    compatibilityDate: '2026-12-20',
    entrypoint: './worker.js',
    assets: { runWorkerFirst: ['/race/*'] },
    env: {
      PLAY: bindings.d1({ id: 'dec15d4c-e334-4bc7-ad77-0078a622eabc', name: 'jetverse-race' }),
      RACE_LIMIT: bindings.rateLimit({ namespace: '5173', simple: { limit: 6, period: 60 } })
    },
    domains: ['jet.bernoussama.com'],
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, traces: { enabled: true } }
  }
})
