# OracleBond — Bonded AI Resolution for Prediction Markets

A GenLayer Intelligent Contract primitive: yes/no prediction markets
whose outcomes are proposed under a dispute bond, challengeable with
a matching bond, and settled by validator AI adjudication over
on-chain resolution criteria and authoritative sources.

## How it works

1. **Create** — `create_market(question, criteria, source_urls,
   bond_percent)` writes the question, plain-text resolution criteria
   and up to 3 source URLs on-chain.
2. **Bet** — `place_bet(market_id, "yes"|"no")` is payable; stakes
   form a parimutuel pool, positions accumulate per bettor.
3. **Propose** — after `close_betting`, anyone proposes the outcome
   with a bond of at least `bond_percent` of the pool.
4. **Challenge** — anyone else matches the bond to dispute.
   Unchallenged proposals finalize (creator) with the bond returned.
5. **Adjudicate** — validators fetch sources + both evidence sets,
   an LLM decides yes/no/invalid only under the criteria, comparative
   consensus requires identical outcome and same 25-point confidence
   band. The loser's bond is slashed to the dispute winner.
6. **Claim** — winners pull-claim `pool * own_winning_stake /
   winning_pool`; invalid/cancelled markets refund all stakes.
   Reputation ledger tracks creators, bettors, proposers, challengers.

## Why this primitive

Resolution is the hard part of prediction markets. OracleBond makes
honest resolution profitable and lying expensive: proposals carry
skin-in-the-game, challenges are symmetric, and the AI court only
runs when real stake disagrees — with criteria and sources fixed
before betting, so nobody can move the goalposts.

## Files

- `contracts/oraclebond-studionet.py` — the Intelligent Contract
- `deploy-studionet.mjs` — deploy + end-to-end live check (Studionet)
- `tests/test_oraclebond_direct.py` — 10 direct-mode tests
- `frontend/index.html` — read-only market viewer
- `submission/` — Portal submission packet + logo

Test GEN only (Studionet 61999). Not financial advice; no real funds.
