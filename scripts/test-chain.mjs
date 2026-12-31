import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram,
  Transaction, sendAndConfirmTransaction,
} from '@solana/web3.js';
import {
  PROGRAM_ID, configPda, vaultPda, flipRoundPda, flipBetPda, mineRoundPda, mineBetPda,
  initConfigIx, setPausedIx, openFlipIx, placeFlipIx, settleFlipIx, claimFlipIx, cancelFlipIx,
  openMineIx, placeMineIx, revealMineIx, claimMineIx, withdrawFeesIx,
  decodeConfig, decodeFlipRound, decodeMineRound,
} from '../app/program.js';

const URL = process.env.SOLANA_RPC || 'http://127.0.0.1:8899';
const conn = new Connection(URL, 'confirmed');
const deployerPath = process.env.DEPLOYER_KEYPAIR || '/home/ryan/workspace/.secrets/solana-nsp/deployer.json';
const authority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(deployerPath, 'utf8'))));
const treasuryPath = '/home/ryan/workspace/.secrets/solana-nsp/treasury.json';
const treasury = fs.existsSync(treasuryPath)
  ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(treasuryPath, 'utf8'))))
  : Keypair.generate();
const p1 = Keypair.generate();
const p2 = Keypair.generate();

async function airdrop(pk, sol = 10) {
  const sig = await conn.requestAirdrop(pk, sol * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(sig, 'confirmed');
}
async function send(ixs, signers) {
  const tx = new Transaction().add(...ixs);
  return sendAndConfirmTransaction(conn, tx, signers, { commitment: 'confirmed' });
}
const bal = async (pk) => (await conn.getBalance(pk, 'confirmed')) / LAMPORTS_PER_SOL;

async function main() {
  console.log('rpc', URL, 'program', PROGRAM_ID.toBase58());
  await airdrop(authority.publicKey, 2);
  await airdrop(p1.publicKey, 5);
  await airdrop(p2.publicKey, 5);
  const cfg = configPda();
  let cfgInfo = await conn.getAccountInfo(cfg);
  if (!cfgInfo) {
    await send([initConfigIx(authority.publicKey, treasury.publicKey, 200)], [authority]);
    console.log('config initialized');
  } else {
    console.log('config already exists', decodeConfig(cfgInfo.data));
  }
  console.log('config', decodeConfig((await conn.getAccountInfo(cfg)).data));

  // ---- Flip: long wins ----
  const now = Math.floor(Date.now() / 1000);
  const roundId = BigInt(now);
  const openSig = await send([openFlipIx(authority.publicKey, 0, roundId, now, now + 2, 100_000_000n)], [authority]);
  console.log('open flip', openSig.slice(0, 12));
  const p1Before = await bal(p1.publicKey);
  await send([placeFlipIx(p1.publicKey, 0, roundId, 0, 100_000_000n)], [p1]);
  await send([placeFlipIx(p2.publicKey, 0, roundId, 1, 50_000_000n)], [p2]);
  console.log('pools', decodeFlipRound((await conn.getAccountInfo(flipRoundPda(0, roundId))).data));
  await new Promise((r) => setTimeout(r, 2600));
  await send([settleFlipIx(authority.publicKey, 0, roundId, 110_000_000n)], [authority]);
  console.log('settled', decodeFlipRound((await conn.getAccountInfo(flipRoundPda(0, roundId))).data));
  await send([claimFlipIx(p1.publicKey, 0, roundId, 0)], [p1]);
  await send([claimFlipIx(p2.publicKey, 0, roundId, 1)], [p2]);
  const p1After = await bal(p1.publicKey);
  console.log('p1 delta (includes fees)', (p1After - p1Before).toFixed(6));
  if (p1After - p1Before < 0.04) throw new Error('flip payout missing');
  console.log('vault after flip', await bal(vaultPda()));

  // ---- Flip: cancel/refund ----
  const r2 = roundId + 1n;
  const n2 = Math.floor(Date.now() / 1000);
  await send([openFlipIx(authority.publicKey, 0, r2, n2, n2 + 30, 50_000_000n)], [authority]);
  await send([placeFlipIx(p2.publicKey, 0, r2, 0, 20_000_000n)], [p2]);
  await send([cancelFlipIx(authority.publicKey, 0, r2)], [authority]);
  console.log('flip cancelled');

  // ---- Mine ----
  const salt = crypto.randomBytes(32);
  const commit = crypto.createHash('sha256').update(salt).digest();
  const mr = BigInt(Math.floor(Date.now() / 1000) + 10);
  const mn = Math.floor(Date.now() / 1000);
  await send([openMineIx(authority.publicKey, mr, mn, mn + 2, commit)], [authority]);
  const mask1 = (1 << 0) | (1 << 1);
  const mask2 = (1 << 1);
  await send([placeMineIx(p1.publicKey, mr, mask1, 20_000_000n)], [p1]);
  await send([placeMineIx(p2.publicKey, mr, mask2, 20_000_000n)], [p2]);
  console.log('mine round', decodeMineRound((await conn.getAccountInfo(mineRoundPda(mr))).data));
  await new Promise((r) => setTimeout(r, 2600));
  await send([revealMineIx(mr, salt)], [p1]);
  const mrData = decodeMineRound((await conn.getAccountInfo(mineRoundPda(mr))).data);
  console.log('mine settled', mrData);
  const winMask = mrData.winnerBlock < 25 ? (1 << mrData.winnerBlock) : 0;
  if (p1Before !== undefined) {
    if (mask1 & winMask) await send([claimMineIx(p1.publicKey, mr)], [p1]);
    if (mask2 & winMask) await send([claimMineIx(p2.publicKey, mr)], [p2]);
  }
  console.log('vault after mine', await bal(vaultPda()));

  // fees withdraw
  const c = decodeConfig((await conn.getAccountInfo(cfg)).data);
  console.log('fees collected', c.feesCollected.toString());
  if (c.feesCollected > 0n) {
    await send([withdrawFeesIx(authority.publicKey, treasury.publicKey, c.feesCollected)], [authority]);
    console.log('treasury', await bal(treasury.publicKey));
  }
  // pause check
  await send([setPausedIx(authority.publicKey, true)], [authority]);
  console.log('paused', decodeConfig((await conn.getAccountInfo(cfg)).data).paused);
  await send([setPausedIx(authority.publicKey, false)], [authority]);
  console.log('CHAIN TEST OK');
}

main().catch((e) => { console.error(e); process.exit(1); });
