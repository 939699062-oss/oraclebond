/* Deploy + live-check OracleBond on GenLayer Studionet (61999).
 * Usage: node deploy-studionet.mjs [schema|deploy|check|all]
 * Creator key read from ~/.arguedotfun/.privkey, never printed.
 * Bettor/proposer is an ephemeral test wallet (key in /tmp only).
 * Only test GEN. Results -> deploy-result-studionet.json. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { createClient, createAccount, generatePrivateKey } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { ExecutionResult } from "genlayer-js/types";

const CREATOR = "0x98D18249C80B2b928C8961C44d315E1470acbeE1";
const CONTRACT_PATH = new URL("./contracts/oraclebond-studionet.py", import.meta.url);
const RESULT_PATH = new URL("./deploy-result-studionet.json", import.meta.url);
const BETTOR_KEY_PATH = "/tmp/oraclebond-bettor.privkey";
const YES_WEI = 30_000_000_000_000_000n;  // 0.03 test GEN
const NO_WEI = 20_000_000_000_000_000n;   // 0.02 test GEN
const BOND_WEI = 10_000_000_000_000_000n; // 0.01 test GEN each bond

const MARKET = {
  question: "Did Hurricane Milton make landfall in Florida in October 2024?",
  criteria:
    "Resolve YES if authoritative sources confirm Hurricane Milton made " +
    "landfall in Florida in October 2024. Resolve NO if sources show it " +
    "did not make Florida landfall. Resolve INVALID only if sources " +
    "cannot settle the question.",
  sources: "https://en.wikipedia.org/wiki/Hurricane_Milton",
  bondPercent: 10n,
};

function loadCreator() {
  const raw = readFileSync(`${homedir()}/.arguedotfun/.privkey`, "utf8").trim();
  const account = createAccount(raw.startsWith("0x") ? raw : `0x${raw}`);
  if (account.address.toLowerCase() !== CREATOR.toLowerCase())
    throw new Error("private key does not match expected wallet");
  return account;
}
function loadBettor() {
  if (!existsSync(BETTOR_KEY_PATH))
    writeFileSync(BETTOR_KEY_PATH, generatePrivateKey(), { mode: 0o600 });
  return createAccount(readFileSync(BETTOR_KEY_PATH, "utf8").trim());
}
const loadResult = () => existsSync(RESULT_PATH)
  ? JSON.parse(readFileSync(RESULT_PATH, "utf8"))
  : { network: "studionet", chain_id: 61999, creator: CREATOR };
const saveResult = (r) => writeFileSync(RESULT_PATH,
  JSON.stringify(r, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
const feesFor = (e) => ({ distribution: e.distribution,
  ...(e.messageAllocations ? { messageAllocations: e.messageAllocations } : {}),
  feeValue: e.feeValue });
const jsonSafe = (o) => JSON.parse(JSON.stringify(o,
  (k, v) => (typeof v === "bigint" ? v.toString() : v)));

async function waitFinal(client, hash, label) {
  console.log(`[${label}] waiting ${hash} ...`);
  const receipt = await client.waitForFinalization({ hash, interval: 10000, retries: 180 });
  const ok = receipt.txExecutionResultName === ExecutionResult.FINISHED_WITH_RETURN;
  console.log(`[${label}] ${receipt.txExecutionResultName} success=${ok}`);
  return { receipt, ok };
}
async function write(client, account, address, functionName, args, opts = {}) {
  const estimate = opts.nondet || opts.value
    ? await client.estimateTransactionFees({ leaderTimeunitsAllocation: 300n, validatorTimeunitsAllocation: 500n })
    : await client.estimateTransactionFeesForWrite({ account, address, functionName, args });
  const hash = await client.writeContract({ account, address, functionName, args,
    fees: feesFor(estimate), ...(opts.value ? { value: opts.value } : {}) });
  console.log(`[${functionName}] tx:`, hash);
  const { receipt, ok } = await waitFinal(client, hash, functionName);
  if (!ok) { console.log(JSON.stringify(receipt, null, 2).slice(0, 4000));
    throw new Error(`${functionName} failed`); }
  return hash;
}

async function main() {
  const step = process.argv[2] || "all";
  const creatorAccount = loadCreator();
  const bettorAccount = loadBettor();
  console.log("creator:", creatorAccount.address);
  console.log("bettor/proposer (ephemeral):", bettorAccount.address);
  const client = createClient({ chain: studionet, account: creatorAccount });
  const bettorClient = createClient({ chain: studionet, account: bettorAccount });
  const result = loadResult();
  result.bettor = bettorAccount.address;
  const code = readFileSync(CONTRACT_PATH);

  if (step === "schema" || step === "all") {
    const schema = await client.getContractSchemaForCode(code);
    console.log("[schema] OK:", JSON.stringify(schema).slice(0, 1500));
    result.schema_checked_at = new Date().toISOString(); saveResult(result);
  }
  if (step === "deploy" || step === "all") {
    const estimate = await client.estimateTransactionFees({
      leaderTimeunitsAllocation: 100n, validatorTimeunitsAllocation: 200n });
    const hash = await client.deployContract({ account: creatorAccount, code, args: [], fees: feesFor(estimate) });
    console.log("[deploy] tx:", hash);
    result.deploy_tx_hash = hash; saveResult(result);
    const { receipt, ok } = await waitFinal(client, hash, "deploy");
    const address = receipt?.data?.contract_address || receipt?.contract_address || null;
    console.log("[deploy] contract:", address);
    result.contract_address = address; result.deploy_success = ok; saveResult(result);
    if (!ok || !address) throw new Error("deployment failed");
  }
  if (step === "check" || step === "all") {
    const address = result.contract_address;
    if (!address) throw new Error("deploy first");
    const bettorBal = await client.getBalance({ address: bettorAccount.address });
    console.log("[check] bettor balance (wei):", bettorBal.toString());
    if (bettorBal < 100_000_000_000_000_000n) {
      try {
        await bettorClient.fundAccount({ account: bettorAccount, amount: 100000000000000000n });
        console.log("[check] bettor funded via fundAccount");
      } catch (e) {
        const h = await client.sendTransaction({ account: creatorAccount,
          to: bettorAccount.address, value: 100_000_000_000_000_000n });
        await client.waitForTransactionReceipt({ hash: h });
        console.log("[check] bettor funded via transfer", h);
      }
    }
    result.bettor_balance_before_wei =
      (await client.getBalance({ address: bettorAccount.address })).toString();
    const marketId = Number(await client.readContract({ address, functionName: "get_market_count", args: [] }));
    console.log("[check] new market id:", marketId);
    result.tx_hashes = {};
    result.tx_hashes.create_market = await write(client, creatorAccount, address,
      "create_market", [MARKET.question, MARKET.criteria, MARKET.sources, MARKET.bondPercent]);
    saveResult(result);
    result.tx_hashes.bet_yes = await write(bettorClient, bettorAccount, address,
      "place_bet", [BigInt(marketId), "yes"], { value: YES_WEI });
    saveResult(result);
    result.tx_hashes.bet_no = await write(client, creatorAccount, address,
      "place_bet", [BigInt(marketId), "no"], { value: NO_WEI });
    saveResult(result);
    result.tx_hashes.close = await write(client, creatorAccount, address,
      "close_betting", [BigInt(marketId)]);
    saveResult(result);
    result.tx_hashes.propose = await write(bettorClient, bettorAccount, address,
      "propose_resolution", [BigInt(marketId), "yes", MARKET.sources], { value: BOND_WEI });
    saveResult(result);
    result.tx_hashes.challenge = await write(client, creatorAccount, address,
      "challenge_resolution", [BigInt(marketId), "Challenging to test AI adjudication of the bonded proposal.", MARKET.sources],
      { value: BOND_WEI });
    saveResult(result);
    result.tx_hashes.adjudicate = await write(client, creatorAccount, address,
      "adjudicate", [BigInt(marketId)], { nondet: true });
    saveResult(result);
    const market = await client.readContract({ address, functionName: "get_market", args: [marketId] });
    console.log("[check] adjudicated:", JSON.stringify(jsonSafe(market), null, 2));
    result.tx_hashes.claim = await write(bettorClient, bettorAccount, address,
      "claim", [BigInt(marketId)]);
    saveResult(result);
    const finalMarket = await client.readContract({ address, functionName: "get_market", args: [marketId] });
    const bettorPos = await client.readContract({ address, functionName: "get_position", args: [marketId, bettorAccount.address] });
    const bettorRep = await client.readContract({ address, functionName: "get_reputation", args: [bettorAccount.address] });
    const creatorRep = await client.readContract({ address, functionName: "get_reputation", args: [CREATOR] });
    const stats = await client.readContract({ address, functionName: "get_stats", args: [] });
    result.bettor_balance_after_wei =
      (await client.getBalance({ address: bettorAccount.address })).toString();
    console.log("[check] final:", JSON.stringify(jsonSafe(
      { finalMarket, bettorPos, bettorRep, creatorRep, stats }), null, 2));
    console.log("[check] bettor balance after:", result.bettor_balance_after_wei);
    result.live_check = { market_id: marketId,
      yes_wei: YES_WEI.toString(), no_wei: NO_WEI.toString(), bond_wei: BOND_WEI.toString(),
      market: jsonSafe(finalMarket), bettor_position: jsonSafe(bettorPos),
      bettor_reputation: jsonSafe(bettorRep), creator_reputation: jsonSafe(creatorRep),
      stats: jsonSafe(stats) };
    saveResult(result);
  }
  console.log("DONE");
}
main().catch((err) => { console.error("ERROR:", err?.message || err); process.exit(1); });
