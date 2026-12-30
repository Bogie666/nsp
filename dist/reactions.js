'use strict'
// The selected cat follows the player's call, independently of the next live price.
function catOutcome(r){
 if(typeof r.hit==='boolean')return {cat:'calico',mood:r.hit?'win':'loss'}
 return {cat:r.side===1?'tux':'tabby',mood:r.result==='Won'?'win':r.result==='Lost'?'loss':'neutral'}
}
function clearCatPoses(){
 document.querySelectorAll('.calls [data-mood],.cave [data-mood]').forEach(el=>delete el.dataset.mood)
}
function portrait(cat,mood){
 const wrap=document.createElement('span')
 wrap.className='portrait'
 wrap.setAttribute('aria-hidden','true')
 wrap.dataset.effect=mood
 const face=document.createElement('i')
 face.className='cat '+cat
 face.dataset.mood=mood
 wrap.append(face)
 if(mood==='win')for(let i=0;i<4;i++)wrap.append(document.createElement('i'))
 return wrap
}
function showOutcome(r,count){
 const {cat,mood}=catOutcome(r),mine=cat==='calico'
 const panel=$('outcomes'),type=mine?'mine':'flip'
 // At a minute boundary both games can finish together. Give each its own result.
 panel.querySelector('[data-type="'+type+'"]')?.remove()
 const card=document.createElement('div')
 card.className='outcome'
 card.dataset.type=type
 card.dataset.result=mood
 const copy=document.createElement('div')
 const summary=document.createElement('span'),amount=document.createElement('strong')
 summary.textContent=r.symbol+' · '+(mine?'Block '+block(r.tile):side(r.side))+(count>1?' · '+(count-1)+' more in My plays':'')
 const net=(r.net>0?'+':'')+sol(r.net,6)+' SOL'
 amount.textContent=mine?(r.hit?'Hit!  ':'Missed  ')+net:r.result==='Refund'?'Refund · '+sol(r.amount)+' SOL':(mood==='win'?'You won!  ':'You lost  ')+net
 copy.append(summary,amount)
 if(mine&&r.hit){
  const bonus=document.createElement('span')
  bonus.textContent='+'+sol(r.bonus,6)+' $'+r.unit
  copy.append(bonus)
 }
 card.append(portrait(cat,mood),copy)
 panel.append(card)
 setTimeout(()=>card.remove(),3300)
 if(mood==='neutral'||r.symbol!==m.symbol||mine!==(s.mode==='mining'))return
 const target=document.querySelector(mine?'.cave .cat':r.side?'#short .cat':'#long .cat')
 target.dataset.mood=mood
 setTimeout(()=>delete target.dataset.mood,2450)
}
function previewReactions(){
 modal('preview','Cat reactions',
  '<div id="catLineup"></div><div class="tryPoses"><button data-pose="win">Win</button><button data-pose="loss">Loss</button></div>')
 const cats=[['tabby','Long'],['tux','Short'],['calico','Mine']]
 const buttons=$('inside').querySelectorAll('[data-pose]')
 function playPose(mood){
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pose===mood)))
  $('catLineup').replaceChildren(...cats.map(([cat,name])=>{
    const slot=document.createElement('div'),label=document.createElement('b')
    label.textContent=name
    slot.append(portrait(cat,mood),label)
    return slot
  }))
 }
 buttons.forEach(b=>b.onclick=()=>playPose(b.dataset.pose))
 playPose('win')
}
if(typeof module!=="undefined")module.exports={catOutcome}
