'use strict'
;(function(g){
 const duration=60000
 const round=t=>Math.floor(t/duration)
 function init(s){
   s.mining??={jobs:[],history:[],reward:{},plays:0,hits:0,net:0}
   // Preserve the previous demo's rewards, including pending rounds, on upgrade.
   if(!s.mining.coyn){
     const {reward,jobs,history}=s.mining
     if(Object.hasOwn(reward,'RUSH')){
       reward.COYN=(reward.COYN||0)+reward.RUSH
       delete reward.RUSH
     }
     for(const row of [...jobs,...history])if(row.unit==='RUSH')row.unit='COYN'
     s.mining.coyn=true
   }
   return s.mining
 }
 function random(seed,symbol,id){
   let v=seed^Math.imul(id,0x6d2b79f5)
   for(const ch of symbol)v=Math.imul(v^ch.charCodeAt(0),16777619)
   return n=>{
    v=(v+0x6d2b79f5)|0
    let z=Math.imul(v^v>>>15,1|v)
    z^=z+Math.imul(z^z>>>7,61|z)
    return Math.floor(n*((z^z>>>14)>>>0)/4294967296)
   }
 }
 // Synthetic contributions are reproducible up to the locked timestamp.
 function board(s,symbol,id,t,job){
   const roll=random(s.seed,symbol,id)
   const tiles=Array.from({length:25},()=>10000*(1+roll(12)))
   const elapsed=Math.max(0,Math.min(60,Math.floor(t/1000)-id*60))
   for(let i=0;i<elapsed;i++)tiles[roll(25)]+=10000*(1+roll(5))
   if(job)for(const i of job.tiles)tiles[i]+=job.per
   return {tiles,pot:tiles.reduce((a,b)=>a+b,0)}
 }
 function get(s,symbol){return s.mining.jobs.find(j=>j.symbol===symbol)}
 function deploy(s,m,tiles,per,count,id,now){
   if(id!==round(now)||get(s,m.symbol)||!Array.isArray(tiles)||!tiles.length||new Set(tiles).size!==tiles.length||
     tiles.some(i=>!Number.isInteger(i)||i<0||i>24)||![10000,20000,50000,100000].includes(per)||![1,3,5].includes(count))return false
   const cost=per*tiles.length
   if(s.balance<cost*count)return false
   s.balance-=cost*count
   s.mining.jobs.push({symbol:m.symbol,tiles:[...tiles],cost,per,id,left:count,reward:m.reward||100,unit:m.custom?m.symbol:'COYN'})
   return true
 }
 function stop(s,symbol){
   const j=get(s,symbol)
   if(!j||j.left<=1)return 0
   const refund=(j.left-1)*j.cost
   j.left=1;s.balance+=refund;return refund
 }
 function reserved(s){return s.mining.jobs.reduce((t,j)=>t+j.cost*j.left,0)}
 function winner(s,symbol,id){return random(s.seed,'!'+symbol,id)(25)}
 function outcome(s,j){
   const {tiles,pot}=board(s,j.symbol,j.id,(j.id+1)*duration,j)
   const tile=winner(s,j.symbol,j.id)
   const hit=j.tiles.includes(tile)
   const reactor=j.id%10===9
   const paid=hit?Math.floor(pot*j.per/tiles[tile]):0
   const bonus=hit?Math.floor((reactor?2:1)*j.reward*j.per*1000000/tiles[tile]):0
   return {id:j.id,symbol:j.symbol,unit:j.unit,selected:j.tiles,tile,pot,paid,net:paid-j.cost,bonus,hit,reactor,cost:j.cost}
 }
 function settle(s,now){
   const mine=s.mining,results=[]
   for(const j of mine.jobs){
     while(j.left&&j.id<round(now)){
       const r=outcome(s,j)
       results.push(r);s.balance+=r.paid
       mine.net+=r.net;mine.plays++
       if(r.hit){
         mine.hits++
         mine.reward[r.unit]=(mine.reward[r.unit]||0)+r.bonus
       }
       j.id++;j.left--
     }
   }
   mine.jobs=mine.jobs.filter(j=>j.left)
   if(results.length){
     results.sort((a,b)=>a.id-b.id)
     mine.history=results.slice().reverse().concat(mine.history).slice(0,100)
   }
   return results
 }
 function launch(form,markets,now){
   const symbol=form.symbol.trim().toUpperCase().replace(/^\$/,''),name=form.name.trim(),price=Number(form.price),reward=Number(form.reward)
   if(!name||name.length>28||/[<>]/.test(name))throw Error('Enter a name up to 28 characters without angle brackets.')
   if(!/^[A-Z0-9]{1,8}$/.test(symbol))throw Error('Use 1–8 letters or numbers for the ticker.')
   if(symbol==='COYN'||markets.some(m=>m.symbol===symbol))throw Error('That ticker is already in use. Try another.')
   if(!Number.isFinite(price)||price<1e-8||price>999999)throw Error('Enter a price between $0.00000001 and $999,999.')
   if(![10,100,1000].includes(reward)||!/^#[a-f0-9]{6}$/i.test(form.accent))throw Error('Choose an accent and a reward.')
   return {symbol,name,price,base:price,precision:Math.max(2,4-Math.floor(Math.log10(price))),custom:true,created:now,reward,accent:form.accent,logo:form.logo||''}
 }
 g.Miner={init,duration,round,board,get,deploy,stop,reserved,winner,settle,launch}
})(globalThis)
