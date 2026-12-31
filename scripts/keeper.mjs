import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  Connection, Keypair, Transaction, sendAndConfirmTransaction,
} from '@solana/web3.js';
import {
  openFlipIx, settleFlipIx, openMineIx, revealMineIx,
  flipRoundPda, mineRoundPda, decodeFlipRound, decodeMineRound,
} from '../app/program.js';

const RPC = process.env.SOLANA_RPC || 'http://127.0.0.1:8899';
const KEYPAIR = process.env.KEEPER_KEYPAIR || '/home/ryan/workspace/.secrets/solana-nsp/deployer.json';
const STATE = process.env.KEEPER_STATE || '/home/ryan/workspace/projects/nsp/.keeper-state.json';
const MARKET_ID = 0;
const conn = new Connection(RPC, 'confirmed');
const authority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEYPAIR, 'utf8'))));
let state = { salts: {}, lastPrice: null };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE, 'utf8')) }; } catch {}

function saveState() {
  fs.writeFileSync(STATE, JSON.stringify(state), { mode: 0o600 });
}
async function price() {
  try {
    const r = await fetch('https://api.coinbase.com/v2/prices/SOL-USD/spot', { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    const n = Math.round(parseFloat(j.data.amount) * 1e6);
    if (!Number.isFinite(n) || n <= 0) throw new Error('bad price');
    state.lastPrice = n;
    return n;
  } catch (e) {
    if (state.lastPrice) return state.lastPrice;
    throw e;
  }
}
async function send(ix, signers = [authority]) {
  const tx = new Transaction().add(ix);
  return sendAndConfirmTransaction(conn, tx, signers, { commitment: 'confirmed' });
}
async function accountData(key) {
  const info = await conn.getAccountInfo(key, 'confirmed');
  return info ? info.data : null;
}

async function flipTick() {
  const now = Math.floor(Date.now() / 1000);
  const target = BigInt(Math.floor(now / 10) + 1);
  const p = await price();
  const targetKey = flipRoundPda(MARKET_ID, target);
  if (!(await accountData(targetKey))) {
    try {
      await send(openFlipIx(authority.publicKey, MARKET_ID, target, Number(target) * 10, Number(target) * 10 + 10, BigInt(p)));
      console.log(new Date().toISOString(), 'flip open', target.toString(), 'price', p);
    } catch (e) {
      if (!String(e).includes('already')) console.error('flip open error', e.message);
    }
  }
  for (let back = 1; back <= 3; back += 1) {
    const r = target - BigInt(back);
    if (r <= 0n) continue;
    const key = flipRoundPda(MARKET_ID, r);
    const data = await accountData(key);
    if (!data) continue;
    const round = decodeFlipRound(data);
    if (round.state === 0 && now >= round.endTs) {
      try {
        await send(settleFlipIx(authority.publicKey, MARKET_ID, r, BigInt(p)));
        console.log(new Date().toISOString(), 'flip settle', r.toString(), 'price', p);
      } catch (e) {
        console.error('flip settle error', r.toString(), e.message);
      }
    }
  }
}

async function mineTick() {
  const now = Math.floor(Date.now() / 1000);
  const target = BigInt(Math.floor(now / 60) + 1);
  const targetKey = mineRoundPda(target);
  if (!(await accountData(targetKey))) {
    const salt = crypto.randomBytes(32).toString('hex');
    const commit = crypto.createHash('sha256').update(Buffer.from(salt, 'hex')).digest();
    try {
      await send(openMineIx(authority.publicKey, target, Number(target) * 60, Number(target) * 60 + 60, commit));
      state.salts[target.toString()] = salt;
      // keep the last 20 salts only
      const keys = Object.keys(state.salts).sort((a, b) => Number(a) - Number(b));
      for (const k of keys.slice(0, Math.max(0, keys.length - 20))) delete state.salts[k];
      saveState();
      console.log(new Date().toISOString(), 'mine open', target.toString());
    } catch (e) {
      console.error('mine open error', e.message);
    }
  }
  for (let back = 1; back <= 4; back += 1) {
    const r = target - BigInt(back);
    if (r <= 0n) continue;
    const key = mineRoundPda(r);
    const data = await accountData(key);
    if (!data) continue;
    const round = decodeMineRound(data);
    if (round.state !== 0 || now < round.endTs) continue;
    const saltHex = state.salts[r.toString()];
    if (!saltHex) continue;
    try {
      await send(revealMineIx(r, Buffer.from(saltHex, 'hex')));
      console.log(new Date().toISOString(), 'mine reveal', r.toString());
      delete state.salts[r.toString()];
      saveState();
    } catch (e) {
      console.error('mine reveal error', r.toString(), e.message);
    }
  }
}

async function loop() {
  for (;;) {
    try { await flipTick(); } catch (e) { console.error('flip tick', e.message); }
    try { await mineTick(); } catch (e) { console.error('mine tick', e.message); }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
console.log('keeper starting rpc=', RPC, 'authority=', authority.publicKey.toBase58());
loop();
