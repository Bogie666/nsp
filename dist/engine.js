(function(global){
'use strict'
const defaults=[
 {symbol:"SOL",name:"Solana",base:143.72,precision:3},
 {symbol:"BTC",name:"Bitcoin",base:92743.20,precision:2},
 {symbol:"ETH",name:"Ethereum",base:3284.62,precision:2},
 {symbol:"DOGE",name:"Dogecoin",base:.17324,precision:5},
 {symbol:"XRP",name:"XRP",base:2.1823,precision:4},
 {symbol:"SUI",name:"Sui",base:3.8214,precision:4}
]
// Leave any custom market with this ticker intact on existing devices.
function withCoyn(markets){
 if(!markets.some(m=>m.symbol==='COYN'))markets.splice(1,0,{symbol:'COYN',name:'COYN',base:.042,precision:5})
 return markets
}
const newSeed=()=>Math.floor(Math.random()*2147483646)+1
// A reproducible, continuous price tape independent of the player's direction.
// Use 250ms steps. Each time window is a random walk between two anchors.
function tape(m,seed){
 let code=seed
 for(const c of m.symbol)code=(Math.imul(code,31)+c.charCodeAt(0))|0
 function noise(n){
   n=(n+code)|0
   n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b)
   return ((n^(n>>>16))>>>0)/2147483648-1
 }
 let cache=new Map(),length=480
 function series(j){
   if(cache.has(j))return cache.get(j)
   const a=noise(j+87321)*.004,b=noise(j+87322)*.004
   const row=[0]
   let v=0
   for(let i=1;i<=length;i++){
     v=v*.48+noise(j*length+i)*.00024
     row.push(row[i-1]+v)
   }
   const skew=(b-a-row[length])/length
   for(let i=0;i<=length;i++)row[i]=Math.max(m.base*.1,m.base*(1+a+row[i]+skew*i))
   if(cache.size>6)cache.delete(cache.keys().next().value)
   cache.set(j,row)
   return row
 }
 return time=>{
   const tick=Math.floor(time/250),part=Math.floor(tick/length)
   return Number(series(part)[tick-length*part].toFixed(m.precision))
 }
}
global.Engine={defaults,withCoyn,newSeed,tape}
})(globalThis)
