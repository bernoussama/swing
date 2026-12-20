import { defineConfig } from 'vite'

// Two pages: the suit viewer (index.html) and the flight playground (flight.html).
export default defineConfig({
  root: import.meta.dirname,
  publicDir: '../data',
  worker: {format: 'es'},
  build: {outDir: '../out/propulsion', emptyOutDir: true, target: 'es2022',
    rollupOptions: {input: {index: import.meta.dirname+'/index.html', flight: import.meta.dirname+'/flight.html'}}}
})
