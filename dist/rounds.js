(function(g){
const unit=1e6,span=10000,round=t=>Math.floor(t/span)
const init=()=>({seed:Engine.newSeed(),balance:5*unit,amount:50000,open:[],closed:[],wins:0,losses:0,pushes:0,net:0,streak:0,best:0,selected:'SOL',custom:[]})
// Pools are in millionths of a practice SOL. Bot flows stop at the opening tick.
function bots(seed,symbol,id,now){
 let n=seed^Math.imul(id,2654435761)
 for(const c of symbol)n=Math.imul(n^c.charCodeAt(0),1597334677)
 function rand(max){n=(Math.imul(n,1664525)+1013904223)>>>0;return Math.floor((n/4294967296)*max)}
 const sum=[0,0],age=Math.min(20,Math.max(0,20+Math.floor((now-id*span)/1000)))
 for(let i=-12;i<age;i++){
  const side=rand(2)
  sum[side]+=[1,2,5,10,20,25][rand(6)]*10000
 }
 return sum
}
function entry(s,symbol,id){return s.open.find(r=>r.symbol===symbol&&r.id===id)}
function pool(s,symbol,id,now){
 const amounts=bots(s.seed,symbol,id,now), r=entry(s,symbol,id)
 if(r)amounts[r.side]+=r.amount
 return amounts
}
function multiple(p,side,add=0){return p[side]+add?1+p[1-side]/(p[side]+add):1}
function place(s,symbol,id,side,now){
 if(![0,1].includes(side)||![round(now)+1,round(now)+2].includes(id)||entry(s,symbol,id)||s.amount>s.balance||![10000,20000,50000,100000].includes(s.amount))return false
 s.balance-=s.amount
 s.open.push({id,side,symbol,amount:s.amount})
 return true
}
function cancel(s,symbol,id,now){
 const r=entry(s,symbol,id)
 if(!r||now>=id*span)return false
 s.open.splice(s.open.indexOf(r),1);s.balance+=r.amount;return true
}
function payout(r,p,start,end){
 const push=start===end||p[1-r.side]===0
 const won=!push&&r.side===(end>start?0:1)
 const net=push?0:won?Math.floor(r.amount*p[1-r.side]/p[r.side]):-r.amount
 return {...r,p,start,end,net,paid:r.amount+net,result:push?'Refund':won?'Won':'Lost'}
}
function settle(s,now,market){
 const finished=[]
 for(const r of s.open.slice().sort((a,b)=>a.id-b.id)){
  const t=r.id*span
  if(now<t+span)continue
  const {read}=market(r.symbol)
  const result=payout(r,pool(s,r.symbol,r.id,t),read(t),read(t+span))
  if(result.result==='Won'){s.wins++;s.best=Math.max(s.best,++s.streak)}
  else if(result.result==='Lost'){s.losses++;s.streak=0}
  else s.pushes++
  s.balance+=result.paid;s.net+=result.net
  s.open.splice(s.open.indexOf(r),1);s.closed.unshift(result);finished.push(result)
 }
 s.closed.length=Math.min(100,s.closed.length)
 return finished
}
g.Rounds={unit,span,round,init,entry,pool,multiple,place,cancel,payout,settle}
})(globalThis)
