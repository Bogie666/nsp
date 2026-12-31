import fs from 'node:fs';
import {
  Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID, MINT_SIZE, getAssociatedTokenAddressSync,
  createInitializeMintInstruction, createAssociatedTokenAccountInstruction,
  createMintToInstruction, getMint, getAccount,
} from '@solana/spl-token';
import { createCreateMetadataAccountV3Instruction } from '@metaplex-foundation/mpl-token-metadata';

const RPC = process.env.SOLANA_RPC || 'http://127.0.0.1:8899';
const MPL_PROGRAM_ID = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const conn = new Connection(RPC, 'confirmed');
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('/home/ryan/workspace/.secrets/solana-nsp/deployer.json', 'utf8'))));
const mint = Keypair.generate();

function metadataUri(name, symbol) {
  for (const desc of ['Launched on COYN', 'COYN', '']) {
    const json = JSON.stringify({ name, symbol, description: desc, image: '' });
    const uri = `data:application/json;base64,${Buffer.from(json, 'utf8').toString('base64')}`;
    if (uri.length <= 200) return uri;
  }
  return 'https://coyn.fun/token.json';
}

const name = 'Test Coyn';
const symbol = 'TCOYN';
const decimals = 6;
const supply = 1_000_000_000;
const mintRent = await conn.getMinimumBalanceForRentExemption(MINT_SIZE);
const ata = getAssociatedTokenAddressSync(mint.publicKey, payer.publicKey);
const metadata = PublicKey.findProgramAddressSync(
  [Buffer.from('metadata'), MPL_PROGRAM_ID.toBuffer(), mint.publicKey.toBuffer()],
  MPL_PROGRAM_ID,
)[0];
const uri = metadataUri(name, symbol);
console.log('uri length', uri.length);
const tx = new Transaction().add(
  SystemProgram.createAccount({
    fromPubkey: payer.publicKey, newAccountPubkey: mint.publicKey,
    lamports: mintRent, space: MINT_SIZE, programId: TOKEN_PROGRAM_ID,
  }),
  createInitializeMintInstruction(mint.publicKey, decimals, payer.publicKey, null, TOKEN_PROGRAM_ID),
  createAssociatedTokenAccountInstruction(payer.publicKey, ata, payer.publicKey, mint.publicKey),
  createMintToInstruction(mint.publicKey, ata, payer.publicKey, BigInt(supply) * 10n ** BigInt(decimals)),
  createCreateMetadataAccountV3Instruction(
    { metadata, mint: mint.publicKey, mintAuthority: payer.publicKey, payer: payer.publicKey, updateAuthority: payer.publicKey },
    {
      createMetadataAccountArgsV3: {
        data: { name, symbol, uri, sellerFeeBasisPoints: 0, creators: null, collection: null, uses: null },
        isMutable: false,
        collectionDetails: null,
      },
    },
  ),
);
const sig = await sendAndConfirmTransaction(conn, tx, [payer, mint], { commitment: 'confirmed' });
console.log('launch sig', sig);
const mintInfo = await getMint(conn, mint.publicKey);
const ataInfo = await getAccount(conn, ata);
const metaInfo = await conn.getAccountInfo(metadata);
console.log({ mint: mint.publicKey.toBase58(), decimals: mintInfo.decimals, supply: mintInfo.supply.toString(), ataBalance: ataInfo.amount.toString(), metadata: metadata.toBase58(), metadataExists: !!metaInfo, metadataOwner: metaInfo?.owner?.toBase58() });
