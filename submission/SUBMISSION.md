# Portal submission packet — OracleBond (Intelligent Contracts type, 0–500 pts)

Built 2026-12-14. Deployed and live-checked on Studionet. **Not
submitted** — the user submits himself in Portal (OKX wallet login).
This is the second weekly Intelligent Contracts slot (ClaimShield
takes the first).

## Name
`OracleBond — Bonded AI Resolution for Prediction Markets`

## One-liner / description
`OracleBond is a reusable prediction-market resolution primitive on GenLayer: a creator opens a yes/no market with resolution criteria and authoritative source URLs fixed on-chain, bettors stake GEN into a parimutuel pool, anyone proposes the outcome under a dispute bond (a percent of the pool), anyone else challenges by matching the bond, and validators fetch the sources and adjudicate yes/no/invalid by AI consensus — the loser's bond is slashed to the dispute winner and winners claim pro-rata, with invalid outcomes refunding all stakes and a reputation ledger for creators, bettors, proposers and challengers.`

## Evidence URLs
1. Studio: `https://studio.genlayer.com/?import-contract=0x049CC8a11be7F3CE23dE19874d14DbbDDf7D6CB9`
2. Explorer: `https://explorer-studio.genlayer.com/address/0x049CC8a11be7F3CE23dE19874d14DbbDDf7D6CB9`
3. GitHub: `https://github.com/939699062-oss/oraclebond`

## How it works
1. **Create + bet** — `create_market(question, criteria, source_urls,
   bond_percent)` fixes criteria/sources before betting;
   payable `place_bet(market, yes/no)` stakes are `gl.message.value`
   into a parimutuel pool, positions accumulate per bettor.
2. **Propose + challenge** — after `close_betting`, a bonded
   proposal (≥ bond_percent of pool) can be challenged by matching
   the bond; unchallenged proposals finalize with bond returned.
   Honest resolution earns the slashed bond, lying costs it.
3. **Adjudicate + claim** — validators fetch sources and both
   evidence sets; LLM decides only under the criteria; comparative
   consensus requires identical outcome and same 25-point confidence
   band. Loser's bond slashes immediately; winners pull-claim
   pool × own_winning_stake / winning_pool; invalid/cancelled
   refunds all stakes. Reputation ledger throughout.

## Verification outcome
`Deployed on Studionet (61999): 0x049CC8a11be7F3CE23dE19874d14DbbDDf7D6CB9. Market #0 Hurricane Milton, pool 0.05 GEN (yes 0.03/no 0.02), bonded yes proposal challenged with matched bond, AI adjudicated invalid confidence 99, yes stake refunded on claim. Fix: a resolved side with zero total stake now refunds every position in full on claim instead of paying zero and locking the pool (both directions regression-tested; live zero-pool check in zero-pool-check.json). Direct-mode tests 12/12 passed.`

## Live evidence (Studionet 61999, test GEN only)
| Item | Value |
|---|---|
| Contract | `0x049CC8a11be7F3CE23dE19874d14DbbDDf7D6CB9` |
| Deploy tx | `0x4cbac8e7a4c89bbdb65b3be0ae324e796613bba0d2c63b06748cf4b0a6d77e0c` |
| create_market | `0xe2466bcab7490ea9e62ce6ad4ad3387c6596333750559b98391f097f07add3da` |
| bet yes 0.03 GEN | `0x65691231d94950e92b522fa01a3cc601b922bbcb604d34ec995edcd6d60b7bfe` |
| bet no 0.02 GEN | `0xa9324a921835581945bb88446f85aa5ebd08907f162dd98a6c5a372b96c27532` |
| close_betting | `0x329eeac2fba44d13f3b3f4b47097b3b57c862ecd66ca97f02a22a55ea4bc0980` |
| propose yes (bond 0.01) | `0x89635694c552b655dde0544fcdc07c545175bfd7b84cb687e9e1ddd31174c8b9` |
| challenge (bond 0.01) | `0x67e5b5547d865828f90903b5dfe92b0aa1e18ba1461f2c50567b6f5ca6ccc0fb` |
| adjudicate (yes, conf 95) | `0xbe70b557c8a75439319cb3c25f3470331b0c0e2f22ffe0517aad7b9b56ab49c5` |
| claim (0.05 GEN pool) | `0xec034abafe85de53dc072cfee87147115cce61917276fb85e6c85492898cf715` |
| Creator/challenger | `0x98D18249C80B2b928C8961C44d315E1470acbeE1` |
| Bettor/proposer (ephemeral) | `0xF46d1518632c799B5b931256b47AfC168DDD41B3` |

All txs FINISHED_WITH_RETURN. Full record:
`../deploy-result-studionet.json`.

## Why this should score well
Complete money-handling resolution primitive, distinct from
ClaimShield (insurance), VerdictVault (dispute court) and ProofPay
(milestone escrow): criteria/sources fixed pre-betting, parimutuel
pool, symmetric dispute bonds with slashing, multi-source AI
adjudication with confidence, pull-claims, invalid refunds, cancel
path, reputation ledger, frontend reading live chain data, 10
direct-mode tests, logo. Suggested tags: prediction markets / DeFi /
AI agents (pick closest available).

## Files
`contracts/oraclebond-studionet.py` · `frontend/index.html` ·
`deploy-studionet.mjs` · `deploy-result-studionet.json` ·
`tests/test_oraclebond_direct.py` (12/12) · `README.md` ·
`submission/oraclebond-logo.png`
