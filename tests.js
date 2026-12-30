require('./dist/engine')
const {test}=require('node:test'),assert=require('node:assert/strict')
const {tape,defaults}=Engine
test('small tokens retain precision and price movement',()=>{
 for(const base of [0.00000001,0.000032,0.002]){
 const read=tape({symbol:'TEST',base,precision:Math.max(2,4-Math.floor(Math.log10(base)))},832)
 const vals=Array.from({length:100},(_,i)=>read(1738100000000+i*250))
 assert.ok(new Set(vals).size>10)
 assert.ok(vals.every(v=>Math.abs(v/base-1)<.05))
 }
})
require('./dist/rounds')
const R=Rounds,market=sym=>({read:t=>t/1e4+1})
test('future entries only, no duplicates or late cancellation',()=>{
 const s=R.init()
 assert.ok(!R.place(s,'SOL',1,0,10000))
 assert.ok(R.place(s,'SOL',2,0,10000))
 assert.ok(!R.place(s,'SOL',2,1,12000))
 assert.ok(!R.cancel(s,'SOL',2,20000))
 assert.ok(R.place(s,'SOL',4,1,22000))
 assert.ok(R.cancel(s,'SOL',4,39999))
 assert.equal(s.balance,4950000)
})
test('pools lock and a winning call settles once after reload',()=>{
 let s=R.init()
 R.place(s,'SOL',3,0,19999)
 const p=R.pool(s,'SOL',3,30000)
 assert.deepEqual(p,R.pool(s,'SOL',3,70000))
 s=JSON.parse(JSON.stringify(s))
 assert.deepEqual(R.settle(s,39999,market),[])
 assert.equal(R.settle(s,40000,market)[0].paid,Math.floor(s.amount*(p[0]+p[1])/p[0]))
 assert.deepEqual(R.settle(s,70000,market),[])
 assert.equal(s.balance,5e6+s.net)
})
test('proportional split, loss, tie, one-sided pool',()=>{
 const r={side:1,amount:50000}
 assert.equal(R.payout(r,[500000,250000],12,11).paid,150000)
 assert.equal(R.payout(r,[500000,250000],11,12).paid,0)
 assert.equal(R.payout(r,[500000,250000],10,10).paid,50000)
 assert.equal(R.payout(r,[0,250000],10,11).paid,50000)
})
test('simultaneous practice entries process in order across markets',()=>{
 let s=R.init()
 R.place(s,'ETH',3,1,10000);R.place(s,'SOL',2,0,10000);R.place(s,'BTC',2,0,10000)
 assert.equal(R.settle(s,100000,market).length,3)
 assert.deepEqual([s.wins,s.losses,s.streak,s.best],[2,1,0,2])
 assert.equal(s.balance,5e6+s.net)
})
require('./dist/miner')
const M=Miner
function sandbox(){
 const s=R.init();M.init(s);s.seed=6819823;return s
}
const club=M.launch({name:'Moon Club',symbol:'$moon',price:0.0000098,reward:100,accent:'#ffdf59'},defaults,10000)
test('launch form validates identity, ticker collisions and precision',()=>{
 assert.equal(club.symbol,'MOON');assert.equal(club.name,'Moon Club');assert.equal(club.precision,10)
 for(const field of [{name:''},{symbol:'SOL'},{symbol:'aa-'},{symbol:'COYN'},{price:0},{reward:30},{accent:'"><'}])assert.throws(()=>M.launch({...club,...field},defaults,1))
 assert.throws(()=>M.launch(club,[club],1))
})
test('mining rejects invalid, duplicate, late or unaffordable picks atomically',()=>{
 const s=sandbox()
 for(const tiles of [[],[-1],[25],[1,1],[1.05]])assert.ok(!M.deploy(s,club,tiles,10000,1,2,120000))
 assert.ok(!M.deploy(s,club,[1],10000,1,1,120000))
 assert.ok(!M.deploy(s,club,[1],1,1,2,120000))
 assert.ok(!M.deploy(s,club,Array.from({length:25},(_,n)=>n),100000,5,2,120000))
 assert.equal(s.balance,5000000)
 assert.ok(M.deploy(s,club,[1,2],10000,3,2,120000))
 assert.ok(!M.deploy(s,club,[3],10000,1,2,120000))
 assert.equal(s.balance,4940000)
})
test('winning block pays proportional practice SOL and right token after reload',()=>{
 let s=sandbox(),tile=M.winner(s,club.symbol,5)
 M.deploy(s,club,[tile],10000,1,5,340000)
 const view=M.board(s,club.symbol,5,360000,M.get(s,club.symbol))
 s=JSON.parse(JSON.stringify(s))
 assert.equal(M.settle(s,359999).length,0)
 const [r]=M.settle(s,360000)
 assert.equal(r.paid,Math.floor(view.pot*10000/view.tiles[tile]))
 assert.equal(s.mining.reward.MOON,Math.floor(100*10000*1e6/view.tiles[tile]))
 assert.equal(s.balance,5e6+r.net);assert.deepEqual(M.settle(s,460000),[])
})
test('reactor pays twice on the tenth draw, losing block pays nothing',()=>{
 const s=sandbox(),tile=M.winner(s,club.symbol,9)
 M.deploy(s,club,[tile],50000,1,9,559999)
 M.deploy(s,defaults[1],[(M.winner(s,'BTC',9)+1)%25],50000,1,9,559999)
 const pool=M.board(s,'MOON',9,600000,M.get(s,'MOON'))
 const [hit,loss]=M.settle(s,600000)
 assert.ok(hit.reactor);assert.equal(hit.bonus,Math.floor(200*50000*1e6/pool.tiles[tile]))
 assert.equal(loss.paid,0);assert.equal(loss.bonus,0)
})
test('background rounds, early stop and trading reconcile without overspending',()=>{
 const s=sandbox(),all=Array.from({length:25},(_,n)=>n)
 M.deploy(s,club,all,10000,5,0,0);M.deploy(s,defaults[0],all,10000,3,0,0)
 assert.equal(M.reserved(s),2000000);assert.ok(R.place(s,'MOON',1,0,0))
 R.settle(s,20000,market)
 assert.equal(M.settle(s,66000).length,2)
 assert.equal(M.stop(s,'MOON'),750000);assert.equal(M.stop(s,'MOON'),0)
 assert.equal(M.settle(s,500000).length,3)
 assert.equal(s.mining.plays,5);assert.equal(s.mining.hits,5)
 assert.ok(s.mining.reward.COYN&&s.mining.reward.MOON)
 assert.equal(s.balance,5000000+s.mining.net+s.net)
})
test('upgrade keeps practice rewards, past draws and active mining jobs',()=>{
 const s=R.init()
 s.mining={jobs:[{unit:'RUSH'},{unit:'MOON'}],history:[{unit:'RUSH'}],reward:{RUSH:30,MOON:60}}
 M.init(s);M.init(s)
 assert.deepEqual(s.mining.reward,{COYN:30,MOON:60})
 assert.deepEqual(s.mining.jobs.map(j=>j.unit),['COYN','MOON'])
 assert.equal(s.mining.history[0].unit,'COYN')
})
test('the COYN practice market is shared and preserves existing custom tickers',()=>{
 const snapshot=defaults.slice()
 const markets=Engine.withCoyn(defaults.slice())
 assert.equal(markets[1].symbol,'COYN')
 assert.ok(tape(markets[1],42)(Date.now())>0)
 const custom={symbol:'COYN',custom:true}
 assert.deepEqual(Engine.withCoyn([custom]),[custom])
 assert.deepEqual(defaults,snapshot)
})
const {mascotOutcome}=require('./dist/reactions')
test('Flip reacts to the selected side and stays neutral for refunds',()=>{
 for(let side of [0,1]){
  const bet={amount:10000,side},mascot=side?'bear':'bull'
  for(const [end,mood] of [[1,'neutral'],[0,side?'win':'loss'],[2,side?'loss':'win']]){
   assert.deepEqual(mascotOutcome(R.payout(bet,[20000,30000],1,end)),{mascot,mood})
  }
  const pool=[0,0];pool[side]=10000
  assert.equal(mascotOutcome(R.payout(bet,pool,1,2)).mood,'neutral')
 }
})
test('Mine uses the digger for both block hits and misses',()=>{
 const s=sandbox()
 const winner=M.winner(s,'SOL',0)
 M.deploy(s,defaults[0],[winner],10000,1,0,0)
 const hit=M.settle(s,60000)[0]
 assert.deepEqual(mascotOutcome(hit),{mascot:'digger',mood:'win'})
 M.deploy(s,defaults[0],[(M.winner(s,'SOL',1)+1)%25],10000,1,1,60000)
 assert.deepEqual(mascotOutcome(M.settle(s,120000)[0]),{mascot:'digger',mood:'loss'})
})
const Draw=require('./dist/draw')
test('the shuffle visits distinct nonwinning blocks and stops on the true winner at zero',()=>{
 const s=sandbox()
 for(let id=0;id<100;id++){
  const win=M.winner(s,'SOL',id),path=Draw.path(win)
  assert.equal(new Set(path).size,path.length)
  assert.ok(path.every(i=>i>=0&&i<25&&i!==win))
  assert.equal(Draw.frame(-1,path,win,false),null)
  assert.equal(Draw.frame(0,path,win,false).lit,path[0])
  assert.equal(Draw.frame(Draw.spin-1,path,win,false).lit,path.at(-1))
  for(const reduced of [true,false]){
   for(const offset of [0,Draw.hold-1])assert.deepEqual(Draw.frame(Draw.spin+offset,path,win,reduced),{phase:'won',lit:win,trail:-1})
   assert.equal(Draw.frame(Draw.spin+Draw.hold,path,win,reduced),null)
  }
  assert.equal(Draw.frame(1000,path,win,true).lit,-1)
 }
})
test('replaying the draw cannot change a mining result, balance, or next job',()=>{
 const s=sandbox()
 M.deploy(s,defaults[0],[0,1,4],10000,3,0,0)
 const [r]=M.settle(s,60000),saved=JSON.stringify(s)
 for(let n=0;n<5;n++){
  const win=M.winner(s,'SOL',0)
  assert.equal(Draw.frame(Draw.spin,Draw.path(win),win,false).lit,r.tile)
 }
 assert.equal(JSON.stringify(s),saved)
})
