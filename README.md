# COYN

COYN has two surfaces:

- **Practice arcade** (`dist/index.html`): the original browser demo. Pick Long or Short in Flip, select blocks in Mine, or create a custom token to try both games with your own artwork. Prices, balances, mining rewards, and token launches there are simulated.
- **Live SOL** (`dist/live.html`): real Phantom/Solflare wallet, real SOL balance, on-chain Flip/Mine rounds against the `coyn_arena` Solana program, and real SPL token launches with Metaplex metadata. See `docs/DEPLOYMENT.md` and `docs/TOKENOMICS.md`.

## Run locally

From the repository root, serve the static app with Python 3.

```sh
python3 -m http.server 3000 --bind 127.0.0.1 --directory dist
```

Open [COYN](http://127.0.0.1:3000/) in your browser. The `dist/` directory contains the editable HTML, CSS, JavaScript, and assets. No build step is required.

## Run the tests

With Node.js installed, run the following from the repository root.

```sh
node --test tests.js
```

## On-chain program and live mode

The Anchor-free Rust program lives in `program/`; the browser client and live page live in `app/` and `dist/live.html`. Build and localnet test commands, deployment steps, and the current trust boundaries are in `docs/DEPLOYMENT.md`. The COYN token plan (fair launch, locked LP, fee-funded buyback-and-burn) is in `docs/TOKENOMICS.md`.

## Deploy to Vercel

Import the repository with the root directory set to `.` and the framework preset set to **Other**. Keep the build and output overrides off. The checked-in `vercel.json` runs the tests before publishing only `dist/`. No environment variables are required.

For a manual production deployment, run `npx vercel --prod` from the repository root and select the project when prompted.
