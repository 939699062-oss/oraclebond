/* Live regression: only-yes market resolving no must refund stakes.
 * Usage: node zero-pool-check.mjs ; result -> zero-pool-check.json */
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { ExecutionResult } from "genlayer-js/types";
const result = JSON.parse(readFileSync(new URL("./deploy-result-studionet.json", import.meta.url), "utf8"));
const address = result.contract_address;
const raw = readFileSync(`${homedir()}/.arguedotfun/.privkey`, "utf8").trim();
const creator = createAccount(raw.startsWith("0x") ? raw : `0x${raw}`);
const bettor = createAccount(readFileSync("/tmp/oraclebond-bettor.privkey", "utf8").trim());
const client = createClient({ chain: studionet, account: creator });
const bettorClient = createClient({ chain: studionet, account: bettor });
const fees = (e) => ({ distribution: e.distribution, ...(e.messageAllocations ? { messageAllocations: e.messageAllocations } : {}), feeValue: e.feeValue });
async function write(c, account, functionName, args, value) {
  const estimate = value
    ? await c.estimateTransactionFees({ leaderTimeunitsAllocation: 300n, validatorTimeunitsAllocation: 500n })
    : await c.estimateTransactionFeesForWrite({ account, address, functionName, args });
  const hash = await c.writeContract({ account, address, functionName, args, fees: fees(estimate), ...(value ? { value } : {}) });
  console.log(functionName, hash);
  const receipt = await c.waitForFinalization({ hash, interval: 10000, retries: 180 });
  if (receipt.txExecutionResultName !== ExecutionResult.FINISHED_WITH_RETURN) throw new Error(functionName + " failed");
  return hash;
}
const mid = Number(await client.readContract({ address, functionName: "get_market_count", args: [] }));
const tx = {};
tx.create = await write(client, creator, "create_market", ["Zero-pool refund check: will this resolve no?", "Resolve NO for this refund regression check.", "https://en.wikipedia.org/wiki/Hurricane_Milton", 10n]);
tx.bet_yes_only = await write(bettorClient, bettor, "place_bet", [BigInt(mid), "yes"], 30_000_000_000_000_000n);
tx.close = await write(client, creator, "close_betting", [BigInt(mid)]);
tx.propose_no = await write(bettorClient, bettor, "propose_resolution", [BigInt(mid), "no", "https://en.wikipedia.org/wiki/Hurricane_Milton"], 10_000_000_000_000_000n);
tx.finalize = await write(client, creator, "finalize_proposed", [BigInt(mid)]);
const before = await client.getBalance({ address: bettor.address });
tx.claim_refund = await write(bettorClient, bettor, "claim", [BigInt(mid)]);
const market = await client.readContract({ address, functionName: "get_market", args: [mid] });
const pos = await client.readContract({ address, functionName: "get_position", args: [mid, bettor.address] });
const out = { contract_address: address, market_id: mid, tx_hashes: tx,
  bettor_balance_before_claim_wei: before.toString(),
  market: JSON.parse(JSON.stringify(market, (k, v) => typeof v === "bigint" ? v.toString() : v)),
  position: JSON.parse(JSON.stringify(pos, (k, v) => typeof v === "bigint" ? v.toString() : v)) };
writeFileSync(new URL("./zero-pool-check.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
if (String(market.paid_out_wei) !== "30000000000000000") throw new Error("refund not paid in full");
console.log("ZERO-POOL REFUND OK");
