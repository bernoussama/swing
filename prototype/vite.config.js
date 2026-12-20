import { defineConfig } from 'vite'

// Only the local dev server gets the suit viewer and tuning tools.
export default defineConfig(({command})=>({
  root: import.meta.dirname,
  define: {__JET_DEV__:command==='serve',__CAPTURE__:false},
  publicDir: '../data',
  worker: {format: 'es'},
  build: {outDir: '../out/propulsion', emptyOutDir: true, target: 'es2022',
    rollupOptions: {input: import.meta.dirname+'/flight.html'}}
}))
