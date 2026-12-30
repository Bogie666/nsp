'use strict'
const drafts=new Map()
let visibleRound=-1,lastMarket='',reveal=null,frameId=0
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const block=i=>String(i+1).padStart(2,'0')
const draft=()=>{
 if(!drafts.has(m.symbol))drafts.set(m.symbol,{tiles:[],per:10000,count:1})
 return drafts.get(m.symbol)
}
const grid=Array.from({length:25},(_,i)=>{
 const b=document.createElement('button')
 b.style.setProperty('--lag',-((i%5+Math.floor(i/5))*180)+'ms')
 b.innerHTML='<b>'+block(i)+'</b><span></span><i></i>'
 b.onclick=()=>{
  if(Miner.get(s,m.symbol))return
  clearReplayOrWinner()
  const d=draft()
  if(d.tiles.includes(i))d.tiles=d.tiles.filter(n=>n!==i)
  else d.tiles.push(i)
  tone(290+i*12,570);renderMining(Date.now())
 }
 $('field').appendChild(b)
 return b
})
function mined(results){
 const r=results.findLast(x=>x.symbol===m.symbol)||results.at(-1)
 showOutcome(r,results.length)
 tone(r.hit?480:240,r.hit?1500:150)
}
// Follow the clock so the real draw, payout and mascot reaction share one deadline.
function startReveal(id,deadline,replay=false){
 endReveal()
 const winner=Miner.winner(s,m.symbol,id)
 reveal={winner,id,deadline,replay,symbol:m.symbol,order:MineDraw.path(winner)}
 animateField()
}
function endReveal(){
 cancelAnimationFrame(frameId)
 if(!reveal)return
 reveal=null
 delete $('field').dataset.phase
 grid.forEach((b,i)=>{
  if(b.classList.contains('hit'))b.setAttribute('aria-label','Block '+block(i)+' · '+b.children[1].textContent+' SOL')
  b.classList.remove('flash','trail','hit')
 })
 write('drawLabel','Next draw')
 write('draw',Math.ceil((Miner.duration-Date.now()%Miner.duration)/1000)+'s')
}
function clearReplayOrWinner(){
 if(reveal?.replay||reveal?.phase==='won')endReveal()
}
function animateField(){
 const a=reveal
 if(!a||s.mode!=='mining'||a.symbol!==m.symbol){endReveal();return}
 const frame=MineDraw.frame(Date.now()-a.deadline+MineDraw.spin,a.order,a.winner,motion.matches)
 if(!frame){endReveal();return}
 const won=frame.phase==='won'
 if(a.phase!==frame.phase||a.lit!==frame.lit){
  const field=$('field')
  field.dataset.phase=a.phase=frame.phase
  a.lit=frame.lit
  grid.forEach((b,i)=>{
   b.classList.toggle('flash',!won&&i===frame.lit)
   b.classList.toggle('trail',i===frame.trail)
   b.classList.toggle('hit',won&&i===frame.lit)
   if(won&&i===frame.lit)b.setAttribute('aria-label','Block '+block(i)+' · Winner')
  })
  write('drawLabel',a.replay?'Replay':won?'Winner':'Drawing')
  if(won)write('draw','#'+block(a.winner))
  else if(a.replay)write('draw','Draw')
 }
 frameId=requestAnimationFrame(animateField)
}
function updateReveal(now,id){
 if(reveal&&reveal.symbol!==m.symbol)endReveal()
 const deadline=(id+1)*Miner.duration
 if(deadline-now<=MineDraw.spin){
  if(!reveal||reveal.id!==id||reveal.replay)startReveal(id,deadline)
 }else if(visibleRound===id-1&&lastMarket===m.symbol&&now-id*Miner.duration<MineDraw.hold){
  if(!reveal||reveal.id!==id-1||reveal.replay)startReveal(id-1,id*Miner.duration)
 }
}
function replayDraw(){
 const now=Date.now(),id=Miner.round(now)
 if((id+1)*Miner.duration-now<=MineDraw.spin*2+MineDraw.hold){
  toast('The next draw is about to start.');return
 }
 startReveal(id-1,now+MineDraw.spin,true)
 $('field').scrollIntoView({block:'nearest'})
}
$('lastMine').onclick=replayDraw
function renderMining(now){
 const jobs=s.mining.jobs
 $('activeMine').hidden=!jobs.length
 $('mobileHistory').classList.toggle('hasOpen',!!(s.open.length+jobs.length))
 if(s.mode!=='mining'){endReveal();visibleRound=-1;return}
 const id=Miner.round(now),left=Math.ceil(((id+1)*Miner.duration-now)/1000),j=Miner.get(s,m.symbol),d=draft()
 const per=j?j.per:d.per,count=j?j.left:d.count,tiles=j?j.tiles:d.tiles,n=tiles.length
 const unitName=rewardFor(m),bonus=rewardAmount(m),jackpot=(1+id%10)*bonus/10
 const board=Miner.board(s,m.symbol,id,now,j),winner=Miner.winner(s,m.symbol,id-1)
 updateReveal(now,id)
 visibleRound=id;lastMarket=m.symbol
 $('field').classList.toggle('working',!!j)
 if(!reveal?.replay&&reveal?.phase!=='won')write('draw',left+'s')
 $('mineClock').style.setProperty('--fill',(left/60*360)+'deg')
 $('left').innerHTML=icon('time')
 write('minePot',sol(board.pot)+' SOL')
 write('jack',Number(jackpot.toFixed(1))+' $'+unitName)
 $('reactor').classList.toggle('hot',id%10===9)
 write('mineTitle','$'+m.symbol+' mine')
 write('reward',bonus*(id%10===9?2:1)+' $'+unitName)
 write('earned',sol(s.mining.reward[unitName]||0,4)+' $'+unitName+' mined')
 write('lastBlock','Last block · '+block(winner))
 $('lastMine').setAttribute('aria-label','Replay last draw, block '+block(winner))
 grid.forEach((b,i)=>{
   const chosen=tiles.includes(i),value=sol(board.tiles[i])
   b.setAttribute('aria-pressed',String(chosen))
   b.setAttribute('aria-label','Block '+block(i)+(b.classList.contains('hit')?' · Winner':' · '+value+' SOL'))
   b.disabled=!!j
   b.children[1].textContent=value
   b.children[2].textContent=chosen?'✓':''
 })
 $('setupMine').hidden=!!j;$('running').hidden=!j
 write('picked',n+(j?' mining':' selected'))
 for(const key of ['randomFive','every','clear'])$(key).disabled=!!j
 $('clear').disabled=!!j||!n
 if(j){
   write('jobTitle',j.left+' draw'+(j.left>1?'s':'')+' left')
   write('jobInfo',n+' block'+(n===1?'':'s')+' · '+sol(j.cost)+' SOL per draw. Mining continues in Long/Short.')
   $('stop').hidden=j.left===1
 }else{
   write('chance',(4*n)+'% hit chance')
   for(let b of $('cost').children)b.setAttribute('aria-pressed',String(Math.round(+b.textContent*unit)===per))
   for(let b of $('repeats').children)b.setAttribute('aria-pressed',String(count===+b.textContent))
   const total=per*count*n
   write('mineNow',!n?'Pick blocks to mine':total>s.balance?'Check balance · '+sol(total)+' SOL needed':'Start mining · '+sol(total)+' SOL')
   $('mineNow').disabled=!n
 }
}
$('randomFive').onclick=()=>{
 clearReplayOrWinner()
 const values=Array.from({length:25},(_,i)=>i)
 draft().tiles=Array.from({length:5},()=>values.splice(Math.floor(Math.random()*values.length),1)[0])
 renderMining(Date.now())
}
$('every').onclick=()=>{clearReplayOrWinner();draft().tiles=grid.map((_,i)=>i);renderMining(Date.now())}
$('clear').onclick=()=>{clearReplayOrWinner();draft().tiles=[];renderMining(Date.now())}
$('cost').onclick=e=>{if(e.target.tagName==='BUTTON'){draft().per=Math.round(+e.target.textContent*unit);renderMining(Date.now())}}
$('repeats').onclick=e=>{if(e.target.tagName==='BUTTON'){draft().count=+e.target.textContent;renderMining(Date.now())}}
$('mineNow').onclick=()=>{
 clearReplayOrWinner()
 const now=Date.now(),d=draft()
 if(d.per*d.tiles.length*d.count>s.balance){funds();return}
 if(!Miner.deploy(s,m,d.tiles,d.per,d.count,visibleRound,now)){tick(true);toast('New round. Check your selection.');return}
 if(s.amount>s.balance)s.amount=10000
 tone(290,1060);save();tick(true)
}
$('stop').onclick=()=>{
 tick(true)
 const refund=Miner.stop(s,m.symbol)
 if(refund){toast('Returned '+sol(refund)+' SOL for future draws');save();tick(true)}
}
function miningHistory(){
 const jobs=s.mining.jobs,records=s.mining.history
 modal('mines','My mines','<button class="historyToggle" id="toTrades">Long/Short history</button>'+
 jobs.map(j=>'<div class="pair"><div><b>$'+j.symbol+' · '+j.tiles.length+' block'+(j.tiles.length===1?'':'s')+'</b><small>'+j.left+' draw'+(j.left===1?'':'s')+' · '+sol(j.cost*j.left)+' SOL in play</small></div><button data-job="'+j.symbol+'">View</button></div>').join('')+
 (records.length?'<h3>Results · Net SOL</h3>':'')+records.map(r=>'<details><summary><div class="pair"><div><b>$'+r.symbol+' · Block '+block(r.tile)+'</b><small>'+new Date((r.id+1)*60000).toLocaleTimeString()+' · '+(r.reactor?'Reactor':'Draw')+'</small></div><div><strong class="'+(r.net>=0?'green':'red')+'">'+(r.net>0?'+':'')+sol(r.net,6)+' SOL</strong><small>'+(r.hit?'+'+sol(r.bonus,6)+' $'+r.unit:'Missed')+'</small></div></div></summary><small>Your blocks · '+r.selected.map(block).join(', ')+'<br>Spent '+sol(r.cost)+' SOL · Pot '+sol(r.pot)+' SOL · Returned '+sol(r.paid,6)+' SOL</small></details>').join('')+
 (!jobs.length&&!records.length?'<p>Start mining to track your entries and rewards here.</p>':''))
 $('toTrades').onclick=historyView
 document.querySelectorAll('[data-job]').forEach(b=>b.onclick=()=>{s.mode='mining';pick(find(b.dataset.job));dialog.close()})
}
$('logMine').onclick=miningHistory
$('mobileHistory').onclick=()=>s.mode==='mining'?miningHistory():historyView()
function mineHelp(){
 modal('help','How to play COYN Mine','<p><b>Choose up to 25 blocks.</b> Every minute one block wins. Watch the lights slow down and stop on the winner. Tap Last block to replay the draw. Each block has a 1 in 25 chance. The number underneath shows practice SOL already on that block.</p><p><b>Set SOL per block.</b> Your cost is the amount times the number of blocks times the number of rounds. All rounds are paid up front. You can cancel future draws while the current one runs.</p><p><b>Share the prize.</b> Miners on the winning block split the practice SOL pot and token reward in proportion to their share of that block. A miss costs your entry. Picking all 25 guarantees a hit but you can still lose practice SOL.</p><p><b>The Reactor</b> adds 10% of the usual token reward each round. Every tenth round releases this extra pool to the winners.</p><small>Everything is simulated on this device. Mining results settle even when you switch games, or when you reopen the site.</small>')
}
$('reactor').onclick=()=>{
 const id=Miner.round(Date.now()),n=9-id%10
 modal('reactor','Reactor','<div class="reactorValue">'+((1+id%10)*rewardAmount(m)/10)+' $'+rewardFor(m)+'</div><p>'+(n?'Releases in '+n+' more round'+(n===1?'':'s')+'.':'Releases this round!')+'</p><p>Each draw adds '+(rewardAmount(m)/10)+' tokens. Every tenth draw, winning miners split double the usual token reward.</p><button class="primary" id="explain">How mining works</button>')
 $('explain').onclick=mineHelp
}
$('help').onclick=$('how').onclick=()=>s.mode==='mining'?mineHelp():tradeHelp()
const launchOnLoad=location.hash==='#launch'
sound();route()
startGameLoop()
if(launchOnLoad)launch()
