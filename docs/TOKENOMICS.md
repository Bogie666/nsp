# COYN tokenomics — memecoin-first utility layer

Status: draft for the future **COYN** launch. COYN is not deployed by this repository. Nothing here is a promise of return, buyback, or liquidity; the numbers below are a design baseline to decide before launch.

## Launch stance

- **No presale, no private round, no VC allocation.**
- **Fair launch:** 100% of the initial fixed supply goes into the public liquidity pool at launch. Team members, if they want exposure, buy on the open market like everyone else.
- **Fixed supply:** 1,000,000,000 COYN (1B), standard SPL token for maximum wallet/DEX compatibility. Mint authority is revoked immediately after the liquidity seed and cannot be re-enabled. Freeze authority is none.
- **LP locked:** 100% of LP tokens are locked in a third-party locker (or sent to a burn address where the venue supports it) for at least 12 months, with the lock receipt and transaction hashes published on the COYN site.
- **No emissions/inflation:** there is no staking yield and no farming schedule. Any game rewards or buybacks come from actual fees or openly disclosed treasury purchases.

## Fee flow (existing program fee = 2.5%, configurable up to 10%)

Every settled Flip and Mine round pays a fee to the program treasury. Proposed split once COYN is live:

| Share of game + launch fees | Use |
|---|---|
| **50%** | COYN buyback-and-burn: swap SOL → COYN on a public DEX, then burn the COYN (or send to the SPL incinerator) in publicly linked transactions |
| **30%** | Operations: keeper/RPC costs, hosting, audits, support, custom-token metadata/storage |
| **20%** | Liquidity reserve: deepen the COYN/SOL pool and top up LP only, never market-sell COYN |

Rules to make the buyback credible:
1. Fee wallet is a dedicated treasury (multisig/Squads before meaningful volume), separate from the game authority key.
2. Buybacks run on a fixed schedule (for example weekly, or whenever ≥5 SOL accumulates) via Jupiter routing; no discretionary market timing.
3. Every settlement, swap, and burn transaction is posted to a public **transparency page**. Burn totals are computed from on-chain burns, not from screenshots.
4. Buyback-and-burn is best-effort from fees actually collected. It is not a floor, yield, or redemption right.

## Utility without promising yield

COYN is memecoin-first, but it can have practical uses in the arena:
- **Fee discount:** paying the game fee in COYN gets a modest discount (e.g., 20%) once the program supports token fee payment.
- **Creator launch credits:** custom token launches can be paid in COYN; launch fees flow into the same fee split.
- **Mine cosmetic / badge status:** token-gated themes or leaderboard badges; no token issuance to players from thin air.
- **No staking APY, no bond promises, no revenue-share claim** in the first release. If a staking product is ever added, it needs separate legal review and a real fee source.

## Supply and liquidity mechanics

- Initial liquidity: 100% of supply paired with seed SOL in a public pool. Seed SOL comes from the project treasury and is disclosed before launch. LP is locked.
- Circulating supply at genesis = 100% of the 1B (all in the pool); there is no unlock cliff or hidden wallet. The team discloses any wallet it controls.
- If game rewards in COYN are desired later, buy COYN on the market from the fee budget rather than minting new supply; that keeps the fixed-supply promise.
- Slippage and price impact are real: the pool is small at launch; disclose that clearly in the UI before anyone trades.

## Illustrative fee math (not a forecast)

If the arena collects **100 SOL/day** in game and launch fees at the 2.5% program fee, the 50% buyback bucket is **1.25 SOL/day** and the 20% liquidity bucket is **0.5 SOL/day**. At 25 SOL/day, the buyback bucket is about **0.31 SOL/day**. These are arithmetic examples from actual volume; they are not projections of volume or token price.

## Launch checklist

1. Finish mainnet program deployment, set config authority to a multisig, and publish the program ID, config PDA, vault PDA, and fee schedule.
2. Replace the keeper-posted Flip oracle and Mine commit authority with a reviewable oracle/randomness path (Pyth / Switchboard) and publish the remaining trust assumptions.
3. Create the COYN SPL mint; mint the fixed 1B supply to the launch wallet; revoke mint authority; confirm freeze authority is null.
4. Create the COYN/SOL pool on a public DEX; add the seed SOL and 100% of COYN supply; lock the LP receipt; publish hashes.
5. Publish the treasury multisig, fee split, buyback schedule, and burn address.
6. Publish a COYN dashboard showing fees collected, buybacks, burns, and LP lock status.
7. Legal/compliance review for jurisdiction, marketing language, and any token-gated feature before promoting COYN.

## Risk disclosures to put in the UI

COYN is a high-volatility memecoin with no expectation of profit and no guarantee of liquidity, buybacks, or burns. The arena is a game of skill/risk with real SOL; users can lose their entry. The keeper currently posts Flip prices and commits Mine outcomes; this is a trust assumption until replaced. Never risk funds you cannot lose.
