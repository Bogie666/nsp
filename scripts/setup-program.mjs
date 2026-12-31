import fs from 'node:fs';
import {
  Connection, Keypair, Transaction, sendAndConfirmTransaction,
} from '@solana/web3.js';
import {
  configPda, initConfigIx, decodeConfig,
} from '../app/program.js';

const RPC = process.env.SOLANA_RPC || 'http://127.0.0.1:8899';
const AUTHORITY = process.env.KEEPER_KEYPAIR || '/home/ryan/workspace/.secrets/solana-nsp/deployer.json';
const TREASURY = process.env.TREASURY_KEYPAIR || '/home/ryan/workspace/.secrets/solana-nsp/treasury.json';
const FEE_BPS = Number(process.env.FEE_BPS || 250);
const conn = new Connection(RPC, 'confirmed');
const authority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(AUTHORITY, 'utf8'))));
if (!fs.existsSync(TREASURY)) {
  const kp = Keypair.generate();
  fs.writeFileSync(TREASURY, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
}
const treasury = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(TREASURY, 'utf8'))));
const existing = await conn.getAccountInfo(configPda(), 'confirmed');
if (existing) {
  console.log('config exists', decodeConfig(existing.data));
} else {
  const tx = new Transaction().add(initConfigIx(authority.publicKey, treasury.publicKey, FEE_BPS));
  const sig = await sendAndConfirmTransaction(conn, tx, [authority], { commitment: 'confirmed' });
  console.log('config initialized', sig);
  console.log('config', decodeConfig((await conn.getAccountInfo(configPda(), 'confirmed')).data));
}
console.log('authority', authority.publicKey.toBase58());
console.log('treasury', treasury.publicKey.toBase58());
