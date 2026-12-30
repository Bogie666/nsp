'use strict'
// A visual path only. Miner.winner determines the actual outcome.
const MineDraw=(()=>{
 const times=[0,70,140,210,280,350,420,490,560,630,700,770,840,910,980,1050,1130,1220,1320,1440,1590,1770,1990]
 const spin=2280,hold=4000
 function path(winner,random=Math.random){
  const order=Array.from({length:25},(_,i)=>i).filter(i=>i!==winner)
  for(let i=order.length-1;i>0;i--){
   const j=Math.floor(random()*(i+1))
   ;[order[i],order[j]]=[order[j],order[i]]
  }
  return order.slice(0,times.length)
 }
 function frame(elapsed,order,winner,reduce){
  if(elapsed<0||elapsed>=spin+hold)return null
  if(elapsed>=spin)return {phase:'won',lit:winner,trail:-1}
  const n=times.findLastIndex(t=>t<=elapsed)
  return {phase:'drawing',lit:reduce?-1:order[n],trail:reduce?-1:order[n-1]??-1}
 }
 return {path,frame,spin,hold}
})()
if(typeof module!=='undefined')module.exports=MineDraw
