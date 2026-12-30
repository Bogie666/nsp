'use strict'
// The selected mascot follows the player's call, independently of the next live price.
function mascotOutcome(r){
 if(typeof r.hit==='boolean')return {mascot:'digger',mood:r.hit?'win':'loss'}
 return {mascot:r.side===1?'bear':'bull',mood:r.result==='Won'?'win':r.result==='Lost'?'loss':'neutral'}
}
function clearMascotPoses(){
 document.querySelectorAll('.calls [data-mood],.cave [data-mood]').forEach(el=>delete el.dataset.mood)
}
function portrait(mascot,mood){
 const wrap=document.createElement('span')
 wrap.className='portrait'
 wrap.setAttribute('aria-hidden','true')
 wrap.dataset.effect=mood
 const face=document.createElement('i')
 face.className='mascot '+mascot
 face.dataset.mood=mood
 wrap.append(face)
 if(mood==='win')for(let i=0;i<4;i++)wrap.append(document.createElement('i'))
 return wrap
}
function showOutcome(r,count){
 const {mascot,mood}=mascotOutcome(r),mine=mascot==='digger'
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
 card.append(portrait(mascot,mood),copy)
 panel.append(card)
 setTimeout(()=>card.remove(),3300)
 if(mood==='neutral'||r.symbol!==m.symbol||mine!==(s.mode==='mining'))return
 const target=document.querySelector(mine?'.cave .mascot':r.side?'#short .mascot':'#long .mascot')
 target.dataset.mood=mood
 setTimeout(()=>delete target.dataset.mood,2450)
}
function previewReactions(){
 modal('preview','Coin reactions',
  '<div id="mascotLineup"></div><div class="tryPoses"><button data-pose="neutral">Idle</button><button data-pose="win">Win</button><button data-pose="loss">Loss</button></div>')
 const mascots=[['bull','Long'],['bear','Short'],['digger','Mine']]
 const buttons=$('inside').querySelectorAll('[data-pose]')
 function playPose(mood){
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pose===mood)))
  $('mascotLineup').replaceChildren(...mascots.map(([mascot,name])=>{
    const slot=document.createElement('div'),label=document.createElement('b')
    label.textContent=name
    slot.append(portrait(mascot,mood),label)
    return slot
  }))
 }
 buttons.forEach(b=>b.onclick=()=>playPose(b.dataset.pose))
 playPose('win')
}
if(typeof module!=="undefined")module.exports={mascotOutcome}
