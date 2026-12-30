'use strict'
const safe=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const accents=['#c3ff42','#69ffad','#84dfff','#c5a5ff','#ff8aaf','#ffa570']
const rewardFor=asset=>asset.custom?asset.symbol:'COYN'
const rewardAmount=asset=>asset.reward||100
let toastTimer
function toast(msg,cls=''){
 const box=$('toast');box.hidden=false;box.className=cls;box.textContent=msg
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.hidden=true,4000)
}
function holdings(){
 const rows=Object.entries(s.mining.reward).map(([sym,v])=>'<div class="pair">$'+sym+'<b>'+sol(v,6)+'</b></div>')
 return rows.length?'<h3>Mined tokens · Practice</h3>'+rows.join(''):''
}
function showGame(mode){
 clearMascotPoses()
 const mine=mode==='mining'
 s.mode=mine?'mining':'trade'
 $('play').toggleAttribute('aria-current',!mine)
 $('mining').toggleAttribute('aria-current',mine)
 $(mine?'mining':'play').setAttribute('aria-current','page')
 $('trading').hidden=mine;$('mineView').hidden=!mine
 $('identity').hidden=!m.custom
 document.body.classList.toggle('mine',mine)
 document.documentElement.style.setProperty('--accent',m.accent||'#c3ff42')
 document.title='COYN '+(mine?'Mine':'Flip')+' · $'+m.symbol+' · Practice'
 $('identityIcon').innerHTML=token(m)
 write('tokenName',m.name)
 write('tagline','$'+m.symbol+' · '+(mine?'Mining':'Long/Short')+' · Practice')
 const dest='#/'+m.symbol+'/'+s.mode
 if(location.hash!==dest)try{history.replaceState(null,'',dest)}catch{}
 window.scrollTo(0,0)
 save()
}
function route(){
 const preview=location.hash==='#reactions'
 const [,sym,mode,action]=location.hash.split('/')
 const replay=action==='replay'&&!!find(sym)
 if(location.hash==='#launch'&&document.body.dataset.ready){launch();return}
 document.body.dataset.ready='1'
 if(sym&&find(sym)){s.selected=sym;m=find(sym);s.mode=mode}
 else if(sym)toast('That market is not saved on this device.')
 showGame(s.mode);strip();tick(true)
 if(preview)previewReactions()
 if(mode==='mining'&&replay)replayDraw()
}
window.addEventListener('hashchange',route)
$('play').onclick=()=>{selected=round(Date.now())+1;showGame('trade');tick(true)}
$('mining').onclick=()=>{showGame('mining');tick(true)}
$('backToPlay').onclick=$('play').onclick
$('identity').onclick=()=>tokenView(m)
function tokenView(asset,just=false){
 modal('coin',just?'Token launched':'Token details',
  '<div class="tokenIntro" style="--accent:'+asset.accent+'">'+token(asset)+'<div><b>'+safe(asset.name)+'</b><small>$'+asset.symbol+'</small></div></div>'+
  '<div class="pair">Simulated price<b>'+money(asset.read(Date.now()),asset)+'</b></div>'+
  '<div class="pair">Mining reward per draw<b>'+rewardAmount(asset)+' $'+rewardFor(asset)+'</b></div>'+
  '<div class="pair">Your mined tokens<b>'+sol(s.mining.reward[rewardFor(asset)]||0,6)+'</b></div>'+
  '<p>Both games are ready. Your token and its activity are saved in this browser only.</p>'+
  '<div class="gamePick"><button id="openTrading">'+icon('higher')+' Flip</button><button id="openMining">'+icon('mine')+' Mine</button></div>')
 const go=mode=>{dialog.close();s.mode=mode;pick(asset)}
 $('openTrading').onclick=()=>go('trade');$('openMining').onclick=()=>go('mining')
}
function listMarkets(){
 const list=markets.slice().sort((a,b)=>(b.created||0)-(a.created||0))
 modal('markets','Markets','<button id="newToken" class="primary">'+icon('rocket')+' Launch token</button><p class="muted">Each market has its own chart and mining board.</p>'+
 list.map(c=>'<button class="market" data-m="'+c.symbol+'">'+token(c)+'<div><b>$'+c.symbol+'</b><small>'+safe(c.name)+'</small></div><span>'+money(c.read(Date.now()),c)+'</span></button>').join(''))
 $('newToken').onclick=launch
 document.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{
   const asset=find(b.dataset.m)
   if(asset.custom)tokenView(asset)
   else{pick(asset);dialog.close()}
 })
}
$('more').onclick=$('markets').onclick=listMarkets
$('launch').onclick=launch
function launch(){
 let accent=accents[0],logo='',uploadId=0
 modal('create','COYN Launch','<p class="launchMotto">Every coin is a game.</p><p class="muted">Give your token its own Long/Short rounds and mining board. Practice only, saved on this device.</p>'+
 '<form id="create"><div class="tokenIntro"><label id="upload"><span id="preview"></span><input type="file" id="artwork" aria-label="Token image" accept="image/png,image/jpeg,image/webp"></label><div><button id="chooseFile" type="button">Upload image</button><small>PNG, JPG or WebP · Optional</small><button id="removeFile" type="button" hidden>Remove</button></div></div>'+
 '<div class="duo"><label>Name<input id="name" autocomplete="off" maxlength="28" required placeholder="Moon Club"></label><label>Ticker<input id="symbol" maxlength="9" placeholder="MOON" required autocomplete="off"></label></div>'+
 '<label>Starting price in USD<input id="priceInput" inputmode="decimal" type="number" step="any" min="0.00000001" max="999999" value="0.01" required></label>'+
 '<div class="launchLabel">Tokens per winning block</div><div id="bonus" class="group">'+[10,100,1000].map(v=>'<button type="button" aria-pressed="'+(v===100)+'">'+v+'</button>').join('')+'</div>'+
 '<div class="accentRow"><span>Accent</span>'+accents.map((a,i)=>'<button type="button" data-color="'+a+'" aria-label="'+['Lime','Green','Blue','Purple','Pink','Orange'][i]+'" style="background:'+a+'" aria-pressed="'+(i===0)+'"></button>').join('')+'</div>'+
 '<div role="alert" id="error" class="red"></div><button class="primary" id="confirmLaunch">'+icon('rocket')+' Launch practice token</button></form>')
 const form=$('create'),file=$('artwork'),symbol=$('symbol'),err=$('error'),confirm=$('confirmLaunch')
 let reward=100
 function preview(){
   const sym=symbol.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||'?'
   $('preview').innerHTML=token({symbol:sym,custom:true,accent,logo})
   form.style.setProperty('--accent',accent)
   $('removeFile').hidden=!logo
 }
 preview();symbol.oninput=preview
 $('chooseFile').onclick=()=>file.click()
 $('removeFile').onclick=()=>{uploadId++;file.value='';logo='';confirm.disabled=false;preview()}
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return
  const seq=++uploadId
  confirm.disabled=true;err.textContent=''
  try{
   if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>10*1024*1024)throw Error()
   const img=await createImageBitmap(f)
   if(seq!==uploadId||!form.isConnected){img.close();return}
   const c=document.createElement('canvas'),size=Math.min(img.width,img.height)
   c.width=c.height=128
   c.getContext('2d').drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,128,128)
   img.close();logo=c.toDataURL('image/webp',.9);preview()
  }catch{err.textContent='Choose a PNG, JPG or WebP up to 10 MB.';file.value=''}
  finally{if(seq===uploadId)confirm.disabled=false}
 }
 form.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{
  form.querySelectorAll('[data-color]').forEach(c=>c.setAttribute('aria-pressed',String(c===b)))
  accent=b.dataset.color;preview()
 })
 for(let b of $('bonus').children)b.onclick=()=>{
  reward=+b.textContent
  for(let c of $('bonus').children)c.setAttribute('aria-pressed',String(c===b))
 }
 form.onsubmit=e=>{
   e.preventDefault();if(confirm.disabled)return
   try{
    const now=Date.now()
    const raw=Miner.launch({name:$('name').value,symbol:symbol.value,price:$('priceInput').value,accent,logo,reward},markets,now)
    raw.base*=raw.price/make(raw).read(now)
    s.custom.unshift(raw)
    if(!save()){s.custom.shift();throw Error('Browser storage is full or unavailable. Try removing the image.')}
    const asset=make(raw);markets.push(asset);pick(asset);tone(330,1200);tokenView(asset,true)
   }catch(ex){err.textContent=ex.message}
 }
}
