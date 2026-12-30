'use strict'
const $=id=>document.getElementById(id),write=(id,v)=>$(id).textContent=v
const {round,unit,span,pool,entry,multiple}=Rounds
const storage='tickrush-pools-1'
let s=Rounds.init(),legacy
try{legacy=JSON.parse(localStorage.getItem('tickrush-v1'));s=JSON.parse(localStorage.getItem(storage))||{...s,custom:legacy?.custom||[]}}catch{}
Miner.init(s)
const save=()=>{try{localStorage.setItem(storage,JSON.stringify(s));return true}catch{return false}}
const make=m=>({...m,read:Engine.tape(m,s.seed)})
let markets=Engine.withCoyn(Engine.defaults.concat(s.custom)).map(make)
const find=symbol=>markets.find(m=>m.symbol===symbol)
let m=find(s.selected)||markets[0],current=round(Date.now()),selected=current+1,tab='',expires=0,ctxAudio,volume=false
let lastSecond=-1,lastQuarter=-1
const sol=(amount,d=2)=>Number(amount/unit).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:d})
const money=(value,asset=m)=>'$'+value.toLocaleString('en-US',{minimumFractionDigits:asset.precision,maximumFractionDigits:asset.precision})
const time=id=>new Date(id*span).toLocaleTimeString('en-GB',{hour12:false})
const side=i=>i?'Short':'Long'
const color=i=>i?'red':'green'
const both=p=>p[0]+p[1]
const mult=(p,i,add=0)=>multiple(p,i,add).toFixed(2)+'×'
const get=(id,now)=>pool(s,m.symbol,id,now)
const dialog=$('modal')
$('sol').innerHTML=token(markets[0])
function tone(start,end){
 if(!volume)return
 try{
  ctxAudio??=new AudioContext()
  let t=ctxAudio.currentTime,o=ctxAudio.createOscillator(),g=ctxAudio.createGain()
  o.type='triangle';o.frequency.setValueAtTime(start,t);o.frequency.exponentialRampToValueAtTime(end,t+.12)
  g.gain.setValueAtTime(.16,t);g.gain.exponentialRampToValueAtTime(.0001,t+.19)
  o.connect(g);g.connect(ctxAudio.destination);o.start(t);o.stop(t+.2)
 }catch{}
}
function sound(){ $('sound').innerHTML=icon(volume?'sound':'mute');$('sound').setAttribute('aria-label',volume?'Mute sound':'Enable sound') }
$('sound').onclick=()=>{volume=!volume;sound();tone(440,650)}
function notice(text,cls=''){
 const n=$('notice');n.hidden=false;n.className=cls;n.textContent=text;expires=Date.now()+3000
}
function strip(){
 let list=markets.slice(0,innerWidth<640?3:innerWidth<920?5:6)
 if(!list.includes(m))list[list.length-1]=m
 $('coins').innerHTML=list.map(c=>'<button aria-pressed="'+(m===c)+'" data-asset="'+c.symbol+'">'+token(c)+'<b>'+c.symbol+'</b></button>').join('')
}
function pick(asset){
 m=asset;s.selected=asset.symbol;selected=round(Date.now())+1;save();strip();$('notice').hidden=true;showGame(s.mode);tick(true)
}
$('coins').onclick=e=>{let b=e.target.closest('button');if(b)pick(find(b.dataset.asset))}
const cards=Array.from({length:3},(_,i)=>{
 const c=document.createElement(i?'button':'div')
 c.innerHTML='<strong class="green"></strong><span class="tag"></span>'+(i?'<span class="odds"><span class="green">Long <b></b></span><span class="red">Short <b></b></span></span>':'')+'<span class="yours"></span><strong class="red"></strong>'
 if(i)c.onclick=()=>{selected=current+i;tick(true)}
 $('panes').append(c);return c
})
function render(now){
 const next=selected-current,r=entry(s,m.symbol,selected)
 write('balance',sol(s.balance,innerWidth<440?3:6)+' SOL')
 $('pending').hidden=!s.open.length;write('pending',s.open.length)
 cards.forEach((c,i)=>{
   const id=current+i,p=get(id,now),mine=entry(s,m.symbol,id)
   c.firstElementChild.textContent=sol(p[0])+' SOL';c.lastElementChild.textContent=sol(p[1])+' SOL'
   c.querySelector('.tag').textContent=['LIVE','Next','Later'][i]
   c.querySelector('.yours').textContent=mine?'You · '+side(mine.side):''
   if(i){
    c.className='pane'+(id===selected?' sel':'')
    c.setAttribute('aria-pressed',String(id===selected));c.setAttribute('aria-label',i===1?'Next round':'Following round')
    c.querySelectorAll('.odds b').forEach((b,k)=>b.textContent=mult(p,k,mine?0:s.amount))
   }else c.classList.add('pane','live')
 })
 const p=get(selected,now)
 write('total',sol(both(get(current,now)))+' SOL')
 write('target',next===1?'Next round':'Following round')
 write('eta',(r?'Locks in ':'Starts in ')+Math.ceil((selected*span-now)/1000)+'s')
 write('lpool','Long '+sol(p[0])+' SOL');write('spool',sol(p[1])+' SOL Short')
 $('meter').firstElementChild.style.width=100*p[0]/both(p)+'%'
 for(let b of $('sizes').children){
    let v=Math.round(+b.textContent*unit)
    b.setAttribute('aria-pressed',String(v===s.amount));b.disabled=v>s.balance
 }
 $('sizes').hidden=!!r
 $('locked').hidden=!r
 write('cap',r?'Your entry':'Amount in practice SOL')
 if(r){
   const chosen=side(r.side)+' · '+sol(r.amount)+' SOL'
   if($('chosen').textContent!==chosen)write('chosen',chosen)
   $('chosen').className=color(r.side)
   write('estimate',mult(p,r.side)+' estimated')
 }
 $('refill').hidden=!!r||s.balance>=10000
 ;['long','short'].forEach((id,k)=>{
    const button=$(id)
    button.disabled=!!r||s.amount>s.balance
    button.setAttribute('aria-pressed',String(r?.side===k))
    button.querySelector('b').textContent=mult(p,k,r?0:s.amount)
 })
 const icons=Array.from({length:Math.min(18,Math.floor(($('recent').clientWidth+5)/(innerWidth<=760?33:44)))},(_,j)=>{
   const id=current-j-1,v=m.read((id+1)*span)-m.read(id*span)
   return '<i aria-label="'+time(id)+' '+(v===0?'Tie':side(+(v<0)))+'" class="'+(v===0?'':color(+(v<0)))+'">'+(v===0?icon('minus'):icon(v>0?'higher':'lower'))+'</i>'
 })
 $('recent').innerHTML=icons.join('')
}
function tick(force=false){
 const now=Date.now(),q=Math.floor(now/250),sec=Math.floor(now/1000),id=round(now)
 if(q===lastQuarter&&!force)return
 let change=current!==id
 if(change){
  current=id
  if(selected<=id||selected>id+2)selected=id+1
 }
 const results=Rounds.settle(s,now,find)
 const draws=Miner.settle(s,now)
 if(draws.length){save();mined(draws)}
 if(results.length){
   save()
   const r=results.findLast(x=>x.symbol===m.symbol)||results.at(-1)
   showOutcome(r,results.length)
   if(r.result!=='Refund')tone(450,r.net>0?1300:180)
 }
 if((change||results.length||draws.length)&&dialog.open){
  if(tab==='history')historyView()
  if(tab==='stats')statsView()
  if(tab==='funds')funds()
  if(tab==='pot')potView()
 }
 if(s.mode==='mining'&&now%Miner.duration>=Miner.duration-MineDraw.spin)updateReveal(now,Miner.round(now))
 if(force||sec!==lastSecond||results.length||draws.length){
  render(now);renderMining(now)
  if(dialog.open&&tab==='mines'&&draws.length)miningHistory()
 }
 const price=m.read(now),delta=price-m.read(id*span)
 write('lead',delta>0?'Longs are winning':delta<0?'Shorts are winning':'Price is tied')
 $('lead').className=delta===0?'':color(+(delta<0));$('champ').classList.toggle('bear',delta<0)
 cards[0].classList.toggle('falling',delta<0)
 write('price',money(price))
 if(now>expires)$('notice').hidden=true
 lastQuarter=q;lastSecond=sec
}
$('sizes').onclick=e=>{
 if(e.target.tagName==='BUTTON'){s.amount=Math.round(+e.target.textContent*unit);save();tick(true)}
}
function join(k){
 const now=Date.now()
 if(!Rounds.place(s,m.symbol,selected,k,now)){tick(true);notice('Round changed. Pick your side again.');return}
 $('notice').hidden=true; tone(k?600:410,k?390:800)
 if(s.balance<s.amount&&s.balance>=10000)s.amount=[100000,50000,20000,10000].find(a=>a<=s.balance)
 save();tick(true)
}
$('long').onclick=()=>join(0);$('short').onclick=()=>join(1)
$('cancel').onclick=()=>{if(Rounds.cancel(s,m.symbol,selected,Date.now())){save();notice('Entry returned')}tick(true)}
function modal(key,heading,html){
 tab=key;write('heading',heading);$('inside').innerHTML=html
 if(!dialog.open)dialog.showModal()
}
$('close').onclick=()=>dialog.close()
dialog.onclick=e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()}}
function potView(){
 let p=get(current,Date.now())
 modal('pot','Current round','<p>'+m.symbol+' · '+time(current)+' – '+time(current+1)+'</p><div class="pair"><strong class="green">Long</strong><b>'+sol(p[0])+' SOL · '+mult(p,0)+'</b></div><div class="pair"><strong class="red">Short</strong><b>'+sol(p[1])+' SOL · '+mult(p,1)+'</b></div><p>Winners split the entire '+sol(both(p))+' practice SOL in proportion to their entries. A flat close or empty opposing pool returns your entry.</p><small>Simulated players only. No fees or cash value.</small>')
}
$('pot').onclick=potView
function funds(){
 modal('funds','Practice balance','<p><b>'+sol(s.balance,6)+' SOL</b> available · '+sol(s.open.reduce((n,r)=>n+r.amount,0)+Miner.reserved(s))+' SOL in play</p><p>All SOL here is pretend. You can refill for free when your balance drops below 5 SOL and your rounds have settled.</p><small>Flip and Mine share this practice balance.</small>'+(s.balance<5*unit&&!s.open.length&&!s.mining.jobs.length?'<button class="primary" id="top">Refill to 5 SOL</button>':''))
 $('inside').insertAdjacentHTML('beforeend', holdings())
 if($('top'))$('top').onclick=()=>{s.balance=5*unit;save();tick(true);dialog.close()}
}
$('wallet').onclick=$('refill').onclick=funds
function statsView(){
 let n=s.wins+s.losses
 modal('stats','Stats','<h3>COYN Flip · Long/Short</h3>'+[['Wins',s.wins],['Losses',s.losses],['Refunds',s.pushes],['Win rate',n?Math.round(s.wins*100/n)+'%':'—'],['Win streak',s.streak],['Best streak',s.best],['Net practice SOL',sol(s.net,6)]].map(([k,v])=>'<div class="pair">'+k+'<b>'+v+'</b></div>').join('')+'<h3>COYN Mine</h3><div class="pair">Winning draws<b>'+s.mining.hits+' of '+s.mining.plays+'</b></div><div class="pair">Net practice SOL<b>'+sol(s.mining.net,6)+'</b></div>'+holdings()+'<small>Saved on this device. Refills are excluded.</small><button id="records" class="primary">My plays</button>')
 $('records').onclick=historyView
}
$('stats').onclick=statsView
$('history').onclick=$('mobileHistory').onclick=historyView
function historyView(){
 const describe=r=>'<div><b>'+r.symbol+' · '+side(r.side)+'</b><small>'+time(r.id)+' · '+sol(r.amount)+' SOL</small></div>'
 modal('history','My plays','<button class="historyToggle" id="toMines">Mining history · '+s.mining.jobs.length+' active</button>'+(s.open.length?'<h3>In play</h3>':'')+s.open.map((r,i)=>'<div class="pair">'+describe(r)+'<button data-open="'+i+'">'+(current>=r.id?'Watch':'Edit')+'</button></div>').join('')+(s.closed.length?'<h3>Results · Net SOL</h3>':'')+s.closed.map(r=>'<div class="pair">'+describe(r)+'<div><strong class="'+(r.net===0?'':color(+(r.net<0)))+'">'+(r.net>0?'+':'')+sol(r.net,6)+' SOL</strong><small>'+money(r.start,find(r.symbol))+' → '+money(r.end,find(r.symbol))+'</small></div></div>').join('')+(!s.open.length&&!s.closed.length?'<p>Pick Long or Short to join an upcoming round. Your entries and results will appear here.</p>':''))
 $('toMines').onclick=miningHistory
 document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{
  let r=s.open[+b.dataset.open];if(!r)return
  s.mode='trade';pick(find(r.symbol));selected=Math.max(current+1,r.id);tick(true);dialog.close()
 })
}
const tradeHelp=()=>modal('help','How to play COYN Flip','<p><b>Follow the live round.</b> The timer counts down to the next 10-second round. The center line marks the opening price. The pot belongs to the live round.</p><p><b>Pick a future column.</b> Next is selected by default. Pick a practice SOL amount, then Long for a higher close or Short for a lower close. You can cancel before the round opens.</p><p><b>Watch the split.</b> Multipliers include your entry and change as simulated players join. They lock at the start. A 2× win on 0.05 SOL returns 0.10 SOL in total.</p><p>Ties and one-sided pools refund the entry. Check <b>My plays</b> for your results.</p><small>Prices and other players are simulated. No wallet or real SOL required.</small>')

// Both views must be initialized before any callback can settle a round.
function startGameLoop(){
 setInterval(()=>tick(),80)
 document.addEventListener('visibilitychange',()=>tick(true))
 window.addEventListener('resize',()=>{strip();tick(true)})
 startChart()
}
// Each lane advances one ten-second interval when the countdown resets.
function startChart(){
const chart=$('chart'),g=chart.getContext('2d'),quiet=matchMedia('(prefers-reduced-motion:reduce)').matches
let w,h,startX,lane,edge,pad,compact,last=0,extent=0,prior,previous,slideAt=-9000,asset=''
function resize(){
 const d=Math.min(2,devicePixelRatio||1)
 w=chart.clientWidth;h=chart.clientHeight;compact=w<570
 chart.width=w*d;chart.height=h*d;g.setTransform(d,0,0,d,0,0)
 pad=compact?3:5
 position()
}
function position(){
 let chars=money(m.base).length
 edge=w-(compact?Math.min(86,Math.max(44,chars*6+5)):Math.max(73,chars*7.8+8))
 startX=compact?Math.round(w*.046):Math.round(w*.165)
 lane=(edge-startX)/3
 cards.forEach((card,i)=>{
  card.style.left=startX+i*lane+pad+'px';card.style.width=lane-pad*2+'px'
  card.classList.toggle('narrow',lane<103)
 })
 $('timer').style.left=startX+lane+'px'
 asset=m.symbol
}
new ResizeObserver(resize).observe(chart);resize()
function line(x,y,x2,y2,col,dashes=[],thick=1){
 g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.lineWidth=thick;g.strokeStyle=col;g.setLineDash(dashes);g.stroke();g.setLineDash([])
}
function dot(x,y,r,c){
 g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=c;g.fill()
}
function loop(t){
 requestAnimationFrame(loop)
 if(s.mode==='mining'||!h||!w||t-last<(quiet?110:30))return
 last=t
 const now=Date.now(),id=round(now)
 if(id!==current)tick(true)
 if(asset!==m.symbol){prior=null;position()}
 if(prior!==id){
  if(prior===id-1&&!quiet)slideAt=t
  prior=id;extent=0;previous=null
 }
 const start=id*span,open=m.read(start),live=m.read(now),phase=(now-start)/span
 const shade=live<open?'#ff6884':'#61ffa2',shift=lane*Math.pow(Math.max(0,1-(t-slideAt)/320),3)
 $('panes').style.transform='translateX('+shift+'px)'
 $('timer').style.marginLeft=shift+'px'
 $('timer').style.setProperty('--shade',shade)
 $('timer').style.setProperty('--remaining',(1-phase)*100+'%')
 write('seconds',Math.ceil((1-phase)*10))
 const x=ms=>startX+(ms-start)/span*lane+shift,mid=h/2
 const prices=[]
 let spread=open*.00062
 for(let i=-Math.ceil(40*(startX+shift)/lane)-1;i<=Math.floor(phase*40);i++){
  let value=m.read(start+i*250)
  prices.push([x(start+i*250),value])
  spread=Math.max(spread,Math.abs(value-open))
 }
 extent=Math.max(spread,extent*.965)
 const y=v=>mid-(v-open)/extent*h*.31
 g.clearRect(0,0,w,h)
 g.font=(compact?'10.5':'12')+'px Mono,monospace'
 g.textAlign='center';g.textBaseline='middle';g.fillStyle='#98a5b4'
 const label=v=>v.toFixed(m.precision)
 const labelX=(edge+w)/2
 for(let k=-2;k<=2;k++){
   let yy=mid+k*h*.17
   line(0,yy,edge,yy,k?'#cde8ff0e':'#f1f9ff35')
   if(Math.abs(yy-y(live))>18)g.fillText(label(open-extent*k*.17/.31),labelX,yy)
 }
 previous=previous===null||quiet?live:previous+(live-previous)*.48
 const px=x(now),py=y(previous)
 const path=new Path2D()
 prices.forEach(([a,b],j)=>j?path.lineTo(a,y(b)):path.moveTo(a,y(b)))
 path.lineTo(px,py)
 let area=new Path2D(path)
 area.lineTo(px,mid);area.lineTo(0,mid);area.closePath()
 let grad=g.createLinearGradient(0,0,0,h)
 grad.addColorStop(0,'#52ff9999');grad.addColorStop(.5,'#42faa010');grad.addColorStop(.501,'#ff558410');grad.addColorStop(1,'#ff557caa')
 g.fillStyle=grad;g.fill(area)
 line(px,py,edge,py,shade+'68',[3,5])
 line(px,mid,x(start+span),mid,'#f6ecbe90',[3,3],3)
 g.lineWidth=compact?2.5:3;g.lineJoin=g.lineCap='round'
 let stroke=g.createLinearGradient(0,mid-3,0,mid+3)
 stroke.addColorStop(0,'#5affa0');stroke.addColorStop(1,'#ff6584')
 g.strokeStyle=stroke;g.shadowBlur=11;g.shadowColor=shade;g.stroke(path)
 dot(px,py,8,shade+'45');dot(px,py,4,'#ffffff')
 g.shadowBlur=0
 if(!quiet)for(let j=0;j<13;j++){
   const f=(t/660+j*.13)%1,angle=j*2.23
   g.globalAlpha=1-f;dot(px+Math.sin(angle)*17*f,py+Math.cos(angle)*17*f,1.5*(1-f),'#dcff93')
 }
 g.globalAlpha=1
 g.fillStyle=shade;g.beginPath();g.roundRect(edge,py-12,w-edge-1,24,7);g.fill()
 g.fillStyle='#081611';g.font='bold '+(compact?10:12)+'px Inter,sans-serif'
 g.fillText(label(live),labelX-1,py+1,w-edge-5)
}
requestAnimationFrame(loop)
}
