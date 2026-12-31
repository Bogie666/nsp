import { Buffer } from 'buffer';
import {
  Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID, MINT_SIZE, getAssociatedTokenAddressSync,
  createInitializeMintInstruction, createAssociatedTokenAccountInstruction,
  createMintToInstruction,
} from '@solana/spl-token';
import { createCreateMetadataAccountV3Instruction } from '@metaplex-foundation/mpl-token-metadata';
import {
  PROGRAM_ID, configPda, vaultPda, flipRoundPda, flipBetPda, mineRoundPda, mineBetPda,
  placeFlipIx, claimFlipIx, placeMineIx, claimMineIx,
  decodeConfig, decodeFlipRound, decodeFlipBet, decodeMineRound, decodeMineBet,
} from './program.js';

const $ = (id) => document.getElementById(id);
const MPL_PROGRAM_ID = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const params = new URLSearchParams(location.search);
let rpc = params.get('rpc') || localStorage.getItem('coyn_rpc') || 'https://api.devnet.solana.com';
let connection = new Connection(rpc, 'confirmed');
let wallet = null;
let walletPk = null;
let config = null;
let selectedBlocks = new Set();
let busy = false;
let lastFlipRound = null;
let lastMineRound = null;
let livePrice = null;
let lastPriceFetch = 0;

const short = (pk) => pk ? `${pk.toBase58().slice(0, 4)}…${pk.toBase58().slice(-4)}` : '—';
const sol = (lamports) => (Number(lamports) / LAMPORTS_PER_SOL).toLocaleString(undefined, { maximumFractionDigits: 4 });
const clusterName = () => {
  const u = rpc.toLowerCase();
  if (u.includes('devnet')) return 'devnet';
  if (u.includes('mainnet')) return 'mainnet-beta';
  if (u.includes('testnet')) return 'testnet';
  return 'custom RPC';
};
const roundTime = (id, secs) => new Date(Number(id) * secs * 1000).toISOString().slice(11, 19);
const explorer = (kind, id) => `https://explorer.solana.com/${kind}/${id}${clusterName() === 'mainnet-beta' ? '' : `?cluster=${clusterName()}`}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loadTracked(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}
function trackRound(key, id) {
  const arr = loadTracked(key).filter((x) => String(x) !== String(id));
  arr.unshift(String(id));
  localStorage.setItem(key, JSON.stringify(arr.slice(0, 30)));
}

async function waitSig(sig) {
  const start = Date.now();
  while (Date.now() - start < 45000) {
    const r = await connection.getSignatureStatuses([sig]);
    const st = r.value[0];
    if (st) {
      if (st.err) throw new Error('Transaction failed: ' + JSON.stringify(st.err));
      if (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized') return;
    }
    await new Promise((res) => setTimeout(res, 900));
  }
  throw new Error('Transaction not confirmed yet: ' + sig);
}

async function signAndSend(tx, extraSigners = [], label = '') {
  tx.feePayer = walletPk;
  tx.recentBlockhash = (await connection.getLatestBlockhash('confirmed')).blockhash;
  if (extraSigners.length) tx.partialSign(...extraSigners);
  const signed = await wallet.signTransaction(tx);
  const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false, maxRetries: 4 });
  if (label) console.log(label, sig);
  await waitSig(sig);
  return sig;
}

function setMsg(id, text) { $(id).textContent = text || ''; }

// ---- wallet ----------------------------------------------------------------
function provider() {
  return window.phantom?.solana || window.solana || null;
}

async function connectWallet() {
  const p = provider();
  if (!p) {
    setMsg('flipMsg', 'No Solana wallet found. Install Phantom or Solflare, then reload.');
    return;
  }
  try {
    await p.connect();
    wallet = p;
    walletPk = p.publicKey;
    $('connectWallet').hidden = true;
    $('disconnectWallet').hidden = false;
    $('walletAddress').textContent = short(walletPk);
    await refreshWallet();
    refresh();
  } catch (e) {
    setMsg('flipMsg', 'Wallet connection cancelled.');
  }
}

async function refreshWallet() {
  if (!walletPk) return;
  try {
    const b = await connection.getBalance(walletPk, 'confirmed');
    $('walletBalance').textContent = `${sol(b)} SOL`;
  } catch { $('walletBalance').textContent = '— SOL'; }
}

function disconnectWallet() {
  try { wallet?.disconnect?.(); } catch {}
  wallet = null; walletPk = null;
  $('connectWallet').hidden = false;
  $('disconnectWallet').hidden = true;
  $('walletAddress').textContent = 'Not connected';
  $('walletBalance').textContent = '— SOL';
}

// ---- chain reads -----------------------------------------------------------
async function readAccount(key) {
  const info = await connection.getAccountInfo(key, 'confirmed');
  return info ? info.data : null;
}

async function refreshConfig() {
  const data = await readAccount(configPda());
  config = data ? decodeConfig(data) : null;
  const label = $('programStatus');
  if (!config) {
    label.dataset.ready = 'false';
    label.textContent = `Program ${PROGRAM_ID.toBase58().slice(0, 8)}… not initialized on ${clusterName()}.`;
    return;
  }
  label.dataset.ready = 'true';
  label.textContent = `Program ${PROGRAM_ID.toBase58().slice(0, 8)}… · fee ${(config.feeBps / 100).toFixed(2)}% · ${config.paused ? 'paused' : 'live'} · ${clusterName()}`;
}

async function refreshFlip() {
  const now = Math.floor(Date.now() / 1000);
  const target = Math.floor(now / 10) + 1;
  lastFlipRound = target;
  $('flipCountdown').textContent = `${Math.max(0, target * 10 - now)}s`;
  if (!config) {
    $('flipState').textContent = 'Program is not initialized on this cluster yet.';
    $('flipLive').textContent = livePrice ? `$${livePrice.toFixed(2)}` : '—';
    $('flipLongBtn').disabled = true; $('flipShortBtn').disabled = true;
    return;
  }
  const key = flipRoundPda(0, BigInt(target));
  const data = await readAccount(key);
  if (!data) {
    $('flipState').textContent = `Waiting for keeper to open round ${target}…`;
    $('flipLive').textContent = livePrice ? `$${livePrice.toFixed(2)}` : '—';
    $('flipLongBtn').disabled = true; $('flipShortBtn').disabled = true;
    return;
  }
  const round = decodeFlipRound(data);
  const open = round.state === 0 && now < round.endTs;
  $('flipState').textContent = open ? 'Entry open · next 10s round' : `Round ${roundTime(target, 10)} UTC · ${round.state === 2 ? 'cancelled' : round.state === 0 ? 'closed' : 'settled'}`;
  $('flipStart').textContent = `$${(Number(round.startPrice) / 1e6).toFixed(2)}`;
  $('flipLong').textContent = `${sol(round.longPool)} SOL`;
  $('flipShort').textContent = `${sol(round.shortPool)} SOL`;
  $('flipLongBtn').disabled = !open || !walletPk;
  $('flipShortBtn').disabled = !open || !walletPk;
  if (round.state === 1) {
    $('flipLive').textContent = `$${(Number(round.endPrice) / 1e6).toFixed(2)} · ${round.winnerSide === 0 ? 'Long won' : round.winnerSide === 1 ? 'Short won' : 'Tie'}`;
  } else {
    $('flipLive').textContent = livePrice ? `$${livePrice.toFixed(2)}` : '—';
  }
  // tracked claimables
  const tracked = loadTracked('coyn_flip_rounds');
  const rows = [];
  for (const id of tracked.slice(0, 12)) {
    if (!walletPk) break;
    const rkey = flipRoundPda(0, BigInt(id));
    const rd = await readAccount(rkey);
    if (!rd) continue;
    const r = decodeFlipRound(rd);
    if (r.state === 0) continue;
    for (const side of [0, 1]) {
      const bd = await readAccount(flipBetPda(rkey, walletPk, side));
      if (!bd) continue;
      const b = decodeFlipBet(bd);
      if (!b.amount || b.claimed) continue;
      let payout = 0n;
      if (r.state === 2 || r.winnerSide === 2) payout = b.amount;
      else if (side === r.winnerSide) {
        const wp = side === 0 ? r.longPool : r.shortPool;
        if (wp > 0n) payout = (b.amount * r.distributable) / wp;
      }
      rows.push({ id, side, payout, claimed: false, state: r.state, winner: r.winnerSide });
    }
  }
  $('flipClaims').innerHTML = rows.map((r) => `<div class="claimRow"><span>Round ${roundTime(r.id, 10)} UTC · ${r.side === 0 ? 'Long' : 'Short'} · ${r.state === 2 ? 'cancelled' : r.winner === 2 ? 'tie' : (r.side === r.winner ? 'won' : 'lost')} · ${sol(r.payout)} SOL</span><button data-claim-flip="${r.id}:${r.side}">Claim</button></div>`).join('');
  $('flipClaims').querySelectorAll('[data-claim-flip]').forEach((btn) => {
    btn.onclick = async () => {
      const [id, side] = btn.dataset.claimFlip.split(':').map(Number);
      btn.disabled = true;
      try {
        setMsg('flipMsg', 'Confirm claim in your wallet…');
        const sig = await signAndSend(new Transaction().add(claimFlipIx(walletPk, 0, BigInt(id), side)), [], 'claim flip');
        setMsg('flipMsg', `Claim confirmed — tx ${sig.slice(0, 12)}…`);
        await refreshFlip(); await refreshWallet();
      } catch (e) { setMsg('flipMsg', e.message); btn.disabled = false; }
    };
  });
}

async function placeFlip(side) {
  if (!walletPk || !config || busy) return;
  const amount = parseFloat($('flipAmount').value);
  if (!Number.isFinite(amount) || amount <= 0) { setMsg('flipMsg', 'Enter a valid SOL amount.'); return; }
  const lamports = BigInt(Math.round(amount * LAMPORTS_PER_SOL));
  if (lamports <= 0n) return;
  const now = Math.floor(Date.now() / 1000);
  const target = Math.floor(now / 10) + 1;
  const data = await readAccount(flipRoundPda(0, BigInt(target)));
  if (!data) { setMsg('flipMsg', 'Round not open yet.'); return; }
  const round = decodeFlipRound(data);
  if (round.state !== 0 || now >= round.endTs) { setMsg('flipMsg', 'Round closed. Wait for the next one.'); return; }
  busy = true;
  try {
    setMsg('flipMsg', `Confirm ${side === 0 ? 'Long' : 'Short'} for ${amount} SOL in your wallet…`);
    const sig = await signAndSend(new Transaction().add(placeFlipIx(walletPk, 0, BigInt(target), side, lamports)), [], 'place flip');
    trackRound('coyn_flip_rounds', String(target));
    setMsg('flipMsg', `Entry placed · tx ${sig.slice(0, 12)}…`);
    await refreshWallet(); await refreshFlip();
  } catch (e) { setMsg('flipMsg', e.message); }
  busy = false;
}

// ---- mine ------------------------------------------------------------------
function drawMineField(round) {
  const el = $('mineField');
  el.innerHTML = Array.from({ length: 25 }, (_, i) => {
    const pool = round ? sol(round.blockPools[i]) : '0';
    const win = round && round.state === 1 && round.winnerBlock === i;
    const classes = [selectedBlocks.has(i) ? 'on' : '', win ? 'win' : ''].filter(Boolean).join(' ');
    return `<button data-block="${i}" class="${classes}"><b>${i + 1}</b><br><span>${pool}</span></button>`;
  }).join('');
  el.querySelectorAll('[data-block]').forEach((b) => {
    b.onclick = () => {
      const i = Number(b.dataset.block);
      if (selectedBlocks.has(i)) selectedBlocks.delete(i); else selectedBlocks.add(i);
      drawMineField(round);
      updateMineCost();
    };
    b.disabled = !round || round.state !== 0;
  });
}
function updateMineCost() {
  const amt = parseFloat($('mineAmount').value) || 0;
  $('mineCost').textContent = `${selectedBlocks.size} selected · ${(selectedBlocks.size * amt).toFixed(4)} SOL`;
}

async function refreshMine() {
  const now = Math.floor(Date.now() / 1000);
  const target = Math.floor(now / 60) + 1;
  lastMineRound = target;
  $('mineCountdown').textContent = `${Math.max(0, target * 60 - now)}s`;
  if (!config) {
    $('mineState').textContent = 'Program is not initialized on this cluster yet.';
    drawMineField(null);
    return;
  }
  const key = mineRoundPda(BigInt(target));
  const data = await readAccount(key);
  if (!data) {
    $('mineState').textContent = `Waiting for keeper to open round ${target}…`;
    drawMineField(null);
    $('mineBtn').disabled = true;
    return;
  }
  const round = decodeMineRound(data);
  const open = round.state === 0 && now < round.endTs;
  $('mineState').textContent = open ? `Entry open · pot ${sol(round.totalPot)} SOL · 60s round` : round.state === 1 ? `Round ${roundTime(target, 60)} UTC · settled · winning block ${round.winnerBlock < 25 ? round.winnerBlock + 1 : '—'}` : `Round ${roundTime(target, 60)} UTC · ${round.state === 2 ? 'cancelled' : 'closed'}`;
  drawMineField(round);
  updateMineCost();
  $('mineBtn').disabled = !open || !walletPk || selectedBlocks.size === 0;
  const tracked = loadTracked('coyn_mine_rounds');
  const rows = [];
  for (const id of tracked.slice(0, 10)) {
    if (!walletPk) break;
    const rkey = mineRoundPda(BigInt(id));
    const rd = await readAccount(rkey);
    if (!rd) continue;
    const r = decodeMineRound(rd);
    if (r.state === 0) continue;
    const bd = await readAccount(mineBetPda(rkey, walletPk));
    if (!bd) continue;
    const b = decodeMineBet(bd);
    if (b.claimed) continue;
    let payout = 0n;
    const mask = b.mask >>> 0;
    if (r.state === 2) payout = b.perBlock * BigInt((mask & 0x01ffffff).toString(2).replace(/0/g, '').length);
    else if (r.winnerBlock < 25 && (mask & (1 << r.winnerBlock)) && r.winningPot > 0n) payout = (b.perBlock * r.distributable) / r.winningPot;
    rows.push({ id, payout, state: r.state, winner: r.winnerBlock, mask });
  }
  $('mineClaims').innerHTML = rows.map((r) => `<div class="claimRow"><span>Round ${roundTime(r.id, 60)} UTC · ${r.state === 2 ? 'cancelled' : (r.winner < 25 && (r.mask & (1 << r.winner))) ? 'won' : 'lost'} · ${sol(r.payout)} SOL</span><button data-claim-mine="${r.id}">Claim</button></div>`).join('');
  $('mineClaims').querySelectorAll('[data-claim-mine]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        setMsg('mineMsg', 'Confirm claim in your wallet…');
        const sig = await signAndSend(new Transaction().add(claimMineIx(walletPk, BigInt(btn.dataset.claimMine))), [], 'claim mine');
        setMsg('mineMsg', `Claimed · tx ${sig.slice(0, 12)}…`);
        await refreshMine(); await refreshWallet();
      } catch (e) { setMsg('mineMsg', e.message); btn.disabled = false; }
    };
  });
}

async function placeMine() {
  if (!walletPk || !config || busy || selectedBlocks.size === 0) return;
  const amount = parseFloat($('mineAmount').value);
  if (!Number.isFinite(amount) || amount <= 0) { setMsg('mineMsg', 'Enter a valid SOL amount per block.'); return; }
  const perBlock = BigInt(Math.round(amount * LAMPORTS_PER_SOL));
  let mask = 0;
  for (const i of selectedBlocks) mask |= (1 << i);
  const now = Math.floor(Date.now() / 1000);
  const target = Math.floor(now / 60) + 1;
  const data = await readAccount(mineRoundPda(BigInt(target)));
  if (!data) { setMsg('mineMsg', 'Round not open yet.'); return; }
  const round = decodeMineRound(data);
  if (round.state !== 0 || now >= round.endTs) { setMsg('mineMsg', 'Round closed. Wait for the next one.'); return; }
  busy = true;
  try {
    setMsg('mineMsg', `Confirm ${selectedBlocks.size} blocks × ${amount} SOL in your wallet…`);
    const sig = await signAndSend(new Transaction().add(placeMineIx(walletPk, BigInt(target), mask, perBlock)), [], 'place mine');
    trackRound('coyn_mine_rounds', String(target));
    setMsg('mineMsg', `Entry placed · tx ${sig.slice(0, 12)}…`);
    selectedBlocks.clear();
    await refreshWallet(); await refreshMine();
  } catch (e) { setMsg('mineMsg', e.message); }
  busy = false;
}

// ---- token launch ----------------------------------------------------------
function metadataUri(name, symbol) {
  const variants = [
    { name, symbol, description: 'Launched on COYN', image: '' },
    { name, symbol, description: 'COYN', image: '' },
    { name, symbol },
  ];
  for (const obj of variants) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const uri = `data:application/json;base64,${btoa(bin)}`;
    if (uri.length <= 200) return uri;
  }
  return 'https://coyn.fun/token.json';
}

async function launchToken() {
  if (!walletPk) { setMsg('launchMsg', 'Connect your wallet first.'); return; }
  const name = $('tokenName').value.trim();
  const symbol = $('tokenSymbol').value.trim().toUpperCase();
  const supply = Math.floor(Number($('tokenSupply').value));
  const decimals = Math.max(0, Math.min(9, Math.floor(Number($('tokenDecimals').value))));
  if (!name || !symbol) { setMsg('launchMsg', 'Name and ticker are required.'); return; }
  if (!Number.isFinite(supply) || supply < 1 || supply > 1e15) { setMsg('launchMsg', 'Supply must be between 1 and 1,000,000,000,000,000.'); return; }
  busy = true;
  $('launchBtn').disabled = true;
  try {
    setMsg('launchMsg', 'Preparing mint transaction…');
    const mint = Keypair.generate();
    const mintRent = await connection.getMinimumBalanceForRentExemption(MINT_SIZE);
    const ata = getAssociatedTokenAddressSync(mint.publicKey, walletPk);
    const metadata = PublicKey.findProgramAddressSync(
      [Buffer.from('metadata'), MPL_PROGRAM_ID.toBuffer(), mint.publicKey.toBuffer()],
      MPL_PROGRAM_ID,
    )[0];
    const amount = BigInt(supply) * (10n ** BigInt(decimals));
    const uri = metadataUri(name, symbol);
    const tx = new Transaction().add(
      SystemProgram.createAccount({
        fromPubkey: walletPk,
        newAccountPubkey: mint.publicKey,
        lamports: mintRent,
        space: MINT_SIZE,
        programId: TOKEN_PROGRAM_ID,
      }),
      createInitializeMintInstruction(mint.publicKey, decimals, walletPk, null, TOKEN_PROGRAM_ID),
      createAssociatedTokenAccountInstruction(walletPk, ata, walletPk, mint.publicKey),
      createMintToInstruction(mint.publicKey, ata, walletPk, amount),
      createCreateMetadataAccountV3Instruction(
        {
          metadata,
          mint: mint.publicKey,
          mintAuthority: walletPk,
          payer: walletPk,
          updateAuthority: walletPk,
        },
        {
          createMetadataAccountArgsV3: {
            data: {
              name,
              symbol,
              uri,
              sellerFeeBasisPoints: 0,
              creators: null,
              collection: null,
              uses: null,
            },
            isMutable: false,
            collectionDetails: null,
          },
        },
      ),
    );
    setMsg('launchMsg', 'Confirm token launch in your wallet…');
    const sig = await signAndSend(tx, [mint], 'launch token');
    $('launchResult').innerHTML = `Mint: ${esc(mint.publicKey.toBase58())} · Supply: ${esc(supply.toLocaleString())} · <a target="_blank" rel="noopener" href="${explorer('tx', sig)}">transaction</a> · <a target="_blank" rel="noopener" href="${explorer('address', mint.publicKey.toBase58())}">mint</a>`;
    setMsg('launchMsg', 'Token launched on-chain.');
    await refreshWallet();
  } catch (e) {
    setMsg('launchMsg', e.message);
  }
  busy = false;
  $('launchBtn').disabled = false;
}

// ---- boot ------------------------------------------------------------------
async function refreshPrice() {
  if (Date.now() - lastPriceFetch < 4000) return;
  lastPriceFetch = Date.now();
  try {
    const r = await fetch('https://api.coinbase.com/v2/prices/SOL-USD/spot', { signal: AbortSignal.timeout(3000) });
    if (r.ok) { const j = await r.json(); const n = parseFloat(j.data.amount); if (Number.isFinite(n)) livePrice = n; }
  } catch {}
}

async function refresh() {
  if (busy) return;
  try {
    await refreshConfig();
    await refreshPrice();
    await Promise.all([refreshFlip(), refreshMine()]);
    await refreshWallet();
  } catch (e) {
    $('programStatus').textContent = 'RPC error: ' + e.message;
  }
}

function handleProviderEvent() {
  const p = provider();
  if (!p?.on) return;
  p.on('accountChanged', (pk) => {
    if (pk) { walletPk = pk; $('walletAddress').textContent = short(pk); refreshWallet(); } else disconnectWallet();
  });
  p.on('disconnect', disconnectWallet);
}

$('connectWallet').onclick = connectWallet;
$('disconnectWallet').onclick = disconnectWallet;
$('rpcInput').value = rpc;
$('saveRpc').onclick = () => {
  const v = $('rpcInput').value.trim();
  if (!/^https?:\/\//.test(v)) { setMsg('flipMsg', 'RPC must start with http(s)://'); return; }
  localStorage.setItem('coyn_rpc', v);
  rpc = v;
  connection = new Connection(rpc, 'confirmed');
  config = null;
  $('clusterLabel').textContent = clusterName();
  refresh();
};
$('flipLongBtn').onclick = () => placeFlip(0);
$('flipShortBtn').onclick = () => placeFlip(1);
$('mineBtn').onclick = placeMine;
$('mineClear').onclick = () => { selectedBlocks.clear(); updateMineCost(); refreshMine(); };
$('mineAmount').oninput = updateMineCost;
$('launchBtn').onclick = launchToken;
$('clusterLabel').textContent = clusterName();
handleProviderEvent();
if (provider()?.publicKey) {
  wallet = provider();
  walletPk = wallet.publicKey;
  $('connectWallet').hidden = true;
  $('disconnectWallet').hidden = false;
  $('walletAddress').textContent = short(walletPk);
}
refresh();
setInterval(refresh, 1200);
