const paths={
 mine:'M3 21 15 9m-7-6c6-1 13 6 13 13l-4-5-4-4zM14 6l3-3 4 4-3 3M5 19l-2-2 10-10',
 market:'M4 20v-7M10 20V4m6 16V9m5 11H2',
 rocket:'M10 15l-2-2q4-10 13-10 0 9-10 13zm-1-5H5l-3 4 6-1m6 2v4l-4 3 1-6M6 17l-3 4 4-2m8-10h.1',
 pad:'M8 5h8q4 0 5 5l1 6q.5 6-4 3l-3-3H9l-3 3q-5 3-4-3l1-6q1-5 5-5ZM6 10.5h4m-2-2v4m7-1h.1M18 9h.1',
 history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
 help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9.6 9a2.5 2.5 0 1 1 4.3 1.7c-1 .8-2 1.2-2 2.9M12 17h.01',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',mute:'M11 4 6 9H3v6h3l5 5zM16 9l6 6m-6 0 6-6',sound:'M11 4 6 9H3v6h3l5 5zM15 9q3 3 0 6m3-9q6 6 0 12',
 close:'M5 5l14 14M5 19 19 5',zoom:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',shrink:'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4',
 time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
 keys:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15.5h8',
 aim:'M20 11a8 8 0 1 1-7-7M12 8a4 4 0 1 0 4 4m-4 0 9-9m-4 1v3h3',
 cup:'M7 4h10v6a5 5 0 0 1-10 0zM7 6H3q0 6 4 6m10 0q4 0 4-6h-4m-5 9v5m-4 0h8',
 flame:'M12 22q-12-2-6-15l3 4q5-4 2-10 11 8 7 14l2-2q0 8-8 9ZM12 22q-5-2 0-8 5 6 0 8Z'
}
function icon(id){
 if(id==='coin')return '<svg viewBox="0 0 32 32"><image href="coin.svg" width="32" height="32"/></svg>'
 if(['higher','lower'].includes(id))return '<svg viewBox="0 0 24 24"><path transform="'+(id==='lower'?'translate(0,24) scale(1,-1)':'')+'" d="M1 17l8-8 5 5 8-9m-7 0h7v7" stroke-width="2.8" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-linecap="round"/></svg>'
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>'
}
document.querySelectorAll('[data-i]').forEach(e=>e.innerHTML=icon(e.dataset.i))
function token(m){
 if(m.logo && /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(m.logo))return '<img class="tokenLogo" alt="" src="'+m.logo+'">'
 if(m.symbol==='COYN'&&!m.custom)return icon('coin')
 let sym=m.symbol
 let marks={
 SOL:'<path fill="#38f7be" d="M9 7h18l-4 4H5z"/><path fill="#4ba6ea" d="M5 14h18l4 4H9z"/><path fill="#ab63ff" d="M9 21h18l-4 4H5z"/>',
 BTC:'<g transform="rotate(14 16 16)"><path d="M12 8h6c7 0 7 8 0 8h-6 7c7 0 7 8 0 8h-7zm3 0V5m4 3V5m-4 19v3m4-3v3M9 8h4M9 24h4" fill="none" stroke="white" stroke-width="2.6"/></g>',
 ETH:'<path fill="white" d="M16 3 8 16l8 5 8-5zM8 18l8 11 8-11-8 5z"/><path fill="#c1ccff" d="M16 3v18l8-5zm0 20v6l8-11z"/><path fill="#98a7ed" d="m8 16 8-4 8 4-8 5z"/>',
 XRP:'<path d="M6 8h3l4 4q3 3 6 0l4-4h3m0 16h-3l-4-4q-3-3-6 0l-4 4H6" fill="none" stroke="white" stroke-width="2.5"/>',
 DOGE:'<path d="M12 7h4c12 0 12 18 0 18h-4ZM8 16h10" stroke="white" stroke-width="3" fill="none"/>',
 SUI:'<path d="M16 4Q8 14 8 19a8 8 0 0 0 16 0Q24 14 16 4ZM12 10c-1 9 10 5 9 15" stroke="white" fill="none" stroke-width="2.4"/>'
 }
 const colors={SOL:'#06060c',BTC:'#f99622',ETH:'#576cbe',DOGE:'#c39b3f',XRP:'#232d3e',SUI:'#499cef'}
 const system=!m.custom&&Object.hasOwn(marks,sym)
 return '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="'+(system?colors[sym]:m.accent||'#774ad7')+'"/>'+(system?marks[sym]:'<text x="16" y="22" font-size="18" fill="#151023" font-weight="bold" text-anchor="middle">'+sym[0]+'</text>')+'</svg>'
}
