// Jetverse's Worker: the leaderboard. Everything else is a static file.
import {race} from '../../worker/race.js'

export default {
  fetch(request,env){
    return new URL(request.url).pathname.startsWith('/race/')?race(request,env):new Response('Not found',{status:404})
  }
}
