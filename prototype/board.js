import {leaderboard} from '../src/game/routes/board.js'
import {check,reasons,suggest} from '../src/game/routes/names.js'
import {board as courseBoard} from './courses.js'
import {time} from './checkpoints.js'

const problems={offline:"Couldn't reach the leaderboard. Your time is kept and sent again while this page is open.",
  busy:'Too many posts at once. Your time is sent again in a moment.',run:"This run couldn't be checked, so it wasn't posted.",
  sent:'This run is already on the board.',version:'Jetverse has been updated. Reload to post times.'}

// The leaderboard for the current city and difficulty. A time is sent only
// when the player posts it.
export function boardPanel(city){
  const dialog=document.querySelector('#board'), form=dialog.querySelector('form'), list=dialog.querySelector('ol')
  const name=form.querySelector('input'), post=form.querySelector('button'), note=dialog.querySelector('output')
  const boards={}
  let current, result
  const say=text=>{note.textContent=text}
  function draw(rows){
    list.replaceChildren(...rows.slice(0,10).map(row=>{
      const item=document.createElement('li'), who=document.createElement('span'), when=document.createElement('b')
      item.classList.toggle('mine',row.name===current.name)
      who.textContent=row.name
      when.textContent=time(row.time)
      item.append(who,when)
      return item
    }))
  }
  // The server may repeat a list for ten seconds, so `mine` adds a time just posted.
  async function load(mine){
    const asked=current, data=await asked.load()
    if(asked!==current) return
    if(!data) return say(asked.status==='none'?'There is no leaderboard here.':"Couldn't load the leaderboard. Try again later.")
    const rows=data.boards.all.rows.filter(row=>row.name!==mine?.name)
    if(mine) rows.push(mine)
    draw(rows.sort((a,b)=>a.time-b.time))
    if(!rows.length) say('No times yet. Yours could be the first.')
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    const picked=check(name.value)
    if(picked.error) return say(reasons[picked.error])
    const run=result, board=current
    post.disabled=true
    say('Posting…')
    const reply=await board.submit(picked.name,run,'keyboard')
    post.disabled=false
    if(board!==current||run!==result) return
    if(reply.error) return say(reply.error==='name'?reasons[reply.reason]??'Pick another name.':problems[reply.error])
    form.hidden=true
    say(reply.rank.all?'Posted. You are number '+reply.rank.all+'.':'Posted.')
    load({name:reply.name,time:reply.best.all})
  }
  dialog.querySelector('.row button').onclick=()=>dialog.close()
  return {
    get open(){return dialog.open},
    // `splits`: a finished run to offer for posting.
    show(level,splits){
      current=boards[level]??=leaderboard(courseBoard(city,level))
      result=splits&&{time:splits.at(-1),splits:[...splits]}
      dialog.querySelector('h2').textContent=courseBoard(city,level).title+' · '+level
      form.hidden=!result
      if(result) form.querySelector('strong').textContent=time(result.time)
      name.value=current.name||suggest()
      list.replaceChildren()
      say('')
      dialog.showModal()
      load()
    }
  }
}
