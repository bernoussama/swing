import {defineConfig} from 'vite'
import {cloudflare} from '@cloudflare/vite-plugin'

// Ships the site npm run build:jetverse already made, beside the Worker.
export default defineConfig({
  publicDir:'../../out/propulsion',
  plugins:[{
    name:'jetverse-courses',enforce:'pre',
    resolveId(id,from){
      if(id==='./courses.js'&&from?.split('?')[0].endsWith('/worker/race.js')) return import.meta.dirname+'/courses.js'
    }
  },cloudflare()]
})
