# COYN deployment and operations

## What is on-chain

`program/` contains `coyn_arena`, a non-custodial Solana program:

- `init_config` creates the config PDA and records the authority, treasury, and fee (max 10%).
- **Flip** (`SOL/USD` market id `0`): keeper opens the next 10-second round with a start price; players place Long/Short into the program vault; keeper settles with an end price; winners claim from the vault. Ties and cancellations refund.
- **Mine**: keeper opens the next 60-second round with a SHA-256 commitment before entry; players choose 1–25 blocks and a SOL amount per block; after the round closes, anyone can reveal the salt; the commitment fixes a uniformly selected occupied winning block; winners claim pro rata from the vault.
- Fees are tracked in config and can only be withdrawn to the configured treasury by the authority. All player funds are in the vault PDA, never in a keeper wallet.
- Program ID: `DziKG37cpjyyGgjf51qcSnPaFvbAXCc6YCfEZXGt1b9K` (same ID can be deployed to devnet/mainnet; the deploy keypair is private and is not committed).

Trust boundary for this first release: the authority/keeper posts Flip start and end prices (from Coinbase spot in the included keeper) and sets Mine commitments. The program enforces escrow, pools, payout math, caps, and commitment verification, but the authority can cancel rounds and choose prices. Replace with Pyth/Switchboard and a multisig before meaningful mainnet volume; see `docs/TOKENOMICS.md` launch checklist.

## Build the program

The build needs `cargo-build-sbf` from Agave 3.x/4.x and platform-tools v1.59 (Rust 1.95) for the current crates:

```bash
# example toolchain used in this workspace
export PATH=/home/ryan/.local/opt/solana-3.0/bin:$HOME/.cargo/bin:$PATH
cd program
cargo-build-sbf --tools-version v1.59
# artifact: target/sbpf-solana-solana/release/coyn_arena.so
```

## Localnet test

```bash
solana-test-validator --ledger .localnet/ledger --reset --quiet \
  --url https://api.mainnet-beta.solana.com \
  --clone-upgradeable-program metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s &
solana airdrop 100 ~/workspace/.secrets/solana-nsp/deployer.json --url http://127.0.0.1:8899
solana program deploy -k ~/workspace/.secrets/solana-nsp/deployer.json \
  --program-id ~/workspace/.secrets/solana-nsp/program.json \
  program/target/sbpf-solana-solana/release/coyn_arena.so --url http://127.0.0.1:8899
SOLANA_RPC=http://127.0.0.1:8899 node scripts/setup-program.mjs
SOLANA_RPC=http://127.0.0.1:8899 node scripts/test-chain.mjs
SOLANA_RPC=http://127.0.0.1:8899 node scripts/test-token-launch.mjs
SOLANA_RPC=http://127.0.0.1:8899 node scripts/keeper.mjs
```

`test-chain.mjs` exercises Flip win/claim, cancellation, Mine placement/reveal/claim, fee withdrawal, and pause/unpause. `test-token-launch.mjs` creates a real SPL mint, ATA, initial supply, and Metaplex metadata account; the local validator must have the Metaplex Token Metadata program cloned as above.

## Deploy to devnet/mainnet

1. Fund the deployer wallet `G3y4yYn9LT8T2cCHwetvoKYgQtFoQqa2Bj1SqEQrKdWq` (keypair in `~/workspace/.secrets/solana-nsp/deployer.json`, mode 0600). Devnet needs about 2 SOL; mainnet needs about 1–2 SOL for the ~113 KB program plus a buffer and transaction fees.
2. Deploy:

```bash
solana program deploy -k ~/workspace/.secrets/solana-nsp/deployer.json \
  --program-id ~/workspace/.secrets/solana-nsp/program.json \
  program/target/sbpf-solana-solana/release/coyn_arena.so \
  --url https://api.devnet.solana.com
SOLANA_RPC=https://api.devnet.solana.com node scripts/setup-program.mjs
```

3. Run the keeper on a persistent host (it needs the authority keypair and SOL for fees):
   `SOLANA_RPC=... KEEPER_KEYPAIR=... node scripts/keeper.mjs`.
   For production, put the authority behind a multisig and move the keeper to a monitored service.
4. Set the live page RPC in the browser with the setup box, or deploy with `?rpc=https://api.devnet.solana.com` / mainnet. The default is devnet.

## Frontend

`dist/live.html` + `app/live.js` (bundled to `dist/live.bundle.js` by `npm run bundle`) provides:

- Phantom/Solflare wallet connection and real SOL balance.
- Live Flip entry/claim against the program for SOL/USD; live SOL/USD spot shown in the UI.
- Live Mine block selection/claim against the program.
- Real SPL token launch: creates the mint, mints the fixed initial supply to the creator's ATA, writes Metaplex metadata with `isMutable: false`; rent and fees are paid by the connected wallet. Metadata URI uses a compact data URI when it fits Metaplex's 200-byte URI limit (name/symbol are also stored in the metadata account). For production artwork hosting, add an IPFS/metadata endpoint later.
- Existing practice arcade remains at `dist/index.html` and links to Live SOL.

The Vercel project is `flying-alder-h4aus9s` (production alias `flying-alder-h4aus9s.tmp.now`). `vercel.json` runs the existing practice tests and publishes `dist/`.
