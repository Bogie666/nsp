import { Buffer } from 'buffer';
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from '@solana/web3.js';

export const PROGRAM_ID = new PublicKey('DziKG37cpjyyGgjf51qcSnPaFvbAXCc6YCfEZXGt1b9K');
export const CONFIG_SEED = Buffer.from('config');
export const VAULT_SEED = Buffer.from('vault');
export const FLIP_SEED = Buffer.from('flip');
export const FLIP_BET_SEED = Buffer.from('fbet');
export const MINE_SEED = Buffer.from('mine');
export const MINE_BET_SEED = Buffer.from('mbet');
export const BLOCKS = 25;

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const i64 = (n) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(n)); return b; };

export function pda(seeds) {
  return PublicKey.findProgramAddressSync(seeds, PROGRAM_ID);
}
export function configPda() { return pda([CONFIG_SEED])[0]; }
export function vaultPda() { return pda([VAULT_SEED])[0]; }
export function flipRoundPda(marketId, roundId) {
  return pda([FLIP_SEED, u16(marketId), u64(roundId)])[0];
}
export function flipBetPda(roundKey, player, side) {
  return pda([FLIP_BET_SEED, roundKey.toBuffer(), player.toBuffer(), Buffer.from([side])])[0];
}
export function mineRoundPda(roundId) {
  return pda([MINE_SEED, u64(roundId)])[0];
}
export function mineBetPda(roundKey, player) {
  return pda([MINE_BET_SEED, roundKey.toBuffer(), player.toBuffer()])[0];
}

const key = (pubkey, isSigner = false, isWritable = false) => ({
  pubkey, isSigner, isWritable,
});

export function initConfigIx(authority, treasury, feeBps) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(authority, true, true),
      key(configPda(), false, true),
      key(SystemProgram.programId),
    ],
    data: Buffer.concat([Buffer.from([0]), new PublicKey(treasury).toBuffer(), u16(feeBps)]),
  });
}

export function setPausedIx(authority, paused) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [key(authority, true), key(configPda(), false, true)],
    data: Buffer.concat([Buffer.from([1]), Buffer.from([paused ? 1 : 0])]),
  });
}

export function openFlipIx(authority, marketId, roundId, startTs, endTs, startPrice) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(authority, true, true),
      key(configPda()),
      key(flipRoundPda(marketId, roundId), false, true),
      key(SystemProgram.programId),
    ],
    data: Buffer.concat([
      Buffer.from([2]), u16(marketId), u64(roundId),
      i64(startTs), i64(endTs), u64(startPrice),
    ]),
  });
}

export function placeFlipIx(player, marketId, roundId, side, lamports) {
  const round = flipRoundPda(marketId, roundId);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(player, true, true),
      key(configPda()),
      key(round, false, true),
      key(flipBetPda(round, player, side), false, true),
      key(vaultPda(), false, true),
      key(SystemProgram.programId),
    ],
    data: Buffer.concat([
      Buffer.from([3]), u16(marketId), u64(roundId),
      Buffer.from([side]), u64(lamports),
    ]),
  });
}

export function settleFlipIx(authority, marketId, roundId, endPrice) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(authority, true),
      key(configPda(), false, true),
      key(flipRoundPda(marketId, roundId), false, true),
    ],
    data: Buffer.concat([
      Buffer.from([4]), u16(marketId), u64(roundId), u64(endPrice),
    ]),
  });
}

export function claimFlipIx(player, marketId, roundId, side) {
  const round = flipRoundPda(marketId, roundId);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(player, true, true),
      key(configPda()),
      key(round),
      key(flipBetPda(round, player, side), false, true),
      key(vaultPda(), false, true),
      key(SystemProgram.programId),
    ],
    data: Buffer.concat([
      Buffer.from([5]), u16(marketId), u64(roundId), Buffer.from([side]),
    ]),
  });
}

export function cancelFlipIx(authority, marketId, roundId) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(authority, true),
      key(configPda()),
      key(flipRoundPda(marketId, roundId), false, true),
    ],
    data: Buffer.concat([Buffer.from([6]), u16(marketId), u64(roundId)]),
  });
}

export function openMineIx(authority, roundId, startTs, endTs, commitHash) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(authority, true, true),
      key(configPda()),
      key(mineRoundPda(roundId), false, true),
      key(SystemProgram.programId),
    ],
    data: Buffer.concat([
      Buffer.from([7]), u64(roundId), i64(startTs), i64(endTs), Buffer.from(commitHash),
    ]),
  });
}

export function placeMineIx(player, roundId, mask, perBlockLamports) {
  const round = mineRoundPda(roundId);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(player, true, true),
      key(configPda()),
      key(round, false, true),
      key(mineBetPda(round, player), false, true),
      key(vaultPda(), false, true),
      key(SystemProgram.programId),
    ],
    data: Buffer.concat([
      Buffer.from([8]), u64(roundId), u32(mask), u64(perBlockLamports),
    ]),
  });
}

export function revealMineIx(roundId, salt) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(configPda(), false, true),
      key(mineRoundPda(roundId), false, true),
    ],
    data: Buffer.concat([Buffer.from([9]), u64(roundId), Buffer.from(salt)]),
  });
}

export function claimMineIx(player, roundId) {
  const round = mineRoundPda(roundId);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(player, true, true),
      key(configPda()),
      key(round),
      key(mineBetPda(round, player), false, true),
      key(vaultPda(), false, true),
      key(SystemProgram.programId),
    ],
    data: Buffer.concat([Buffer.from([10]), u64(roundId)]),
  });
}

export function cancelMineIx(authority, roundId) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(authority, true),
      key(configPda()),
      key(mineRoundPda(roundId), false, true),
    ],
    data: Buffer.concat([Buffer.from([11]), u64(roundId)]),
  });
}

export function withdrawFeesIx(authority, treasury, amount) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      key(authority, true),
      key(configPda(), false, true),
      key(vaultPda(), false, true),
      key(treasury, false, true),
      key(SystemProgram.programId),
    ],
    data: Buffer.concat([Buffer.from([12]), u64(amount)]),
  });
}

// ---- read helpers ---------------------------------------------------------
export function decodeConfig(data) {
  return {
    authority: new PublicKey(data.subarray(0, 32)),
    treasury: new PublicKey(data.subarray(32, 64)),
    feeBps: data.readUInt16LE(64),
    paused: data[66] !== 0,
    feesCollected: data.readBigUInt64LE(67),
    bump: data[75],
  };
}

export function decodeFlipRound(data) {
  const blockPools = [];
  return {
    marketId: data.readUInt16LE(0),
    state: data[2],
    winnerSide: data[3],
    roundId: data.readBigUInt64LE(8),
    startTs: Number(data.readBigInt64LE(16)),
    endTs: Number(data.readBigInt64LE(24)),
    startPrice: data.readBigUInt64LE(32),
    endPrice: data.readBigUInt64LE(40),
    longPool: data.readBigUInt64LE(48),
    shortPool: data.readBigUInt64LE(56),
    distributable: data.readBigUInt64LE(64),
  };
}

export function decodeFlipBet(data) {
  return {
    side: data[0],
    claimed: data[1] !== 0,
    bump: data[2],
    amount: data.readBigUInt64LE(3),
  };
}

export function decodeMineRound(data) {
  const pool = [];
  for (let i = 0; i < BLOCKS; i += 1) pool.push(data.readBigUInt64LE(68 + i * 8));
  return {
    state: data[0],
    bump: data[1],
    winnerBlock: data[2],
    roundId: data.readBigUInt64LE(4),
    startTs: Number(data.readBigInt64LE(12)),
    endTs: Number(data.readBigInt64LE(20)),
    commitHash: Buffer.from(data.subarray(28, 60)),
    totalPot: data.readBigUInt64LE(60),
    blockPools: pool,
    distributable: data.readBigUInt64LE(268),
    winningPot: data.readBigUInt64LE(276),
  };
}

export function decodeMineBet(data) {
  return {
    claimed: data[0] !== 0,
    bump: data[1],
    mask: data.readUInt32LE(4),
    perBlock: data.readBigUInt64LE(8),
  };
}
