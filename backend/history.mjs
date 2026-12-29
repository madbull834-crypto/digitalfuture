import { createServer } from "node:http";
import { Contract, isAddress, JsonRpcProvider } from "ethers";
import { membershipAbi } from "../src/membership.js";

const { MEMBERSHIP_RPC_URL, MEMBERSHIP_ADDRESS, MEMBERSHIP_CHAIN_ID, MEMBERSHIP_DEPLOYMENT_BLOCK } = process.env;
const deploymentBlock = Number(MEMBERSHIP_DEPLOYMENT_BLOCK);
if (!MEMBERSHIP_RPC_URL || !isAddress(MEMBERSHIP_ADDRESS ?? "") ||
    !/^\d+$/.test(MEMBERSHIP_CHAIN_ID ?? "") || !Number.isSafeInteger(deploymentBlock) || deploymentBlock < 0) {
  throw new Error("Configure RPC URL, contract address, chain ID and deployment block.");
}
const provider = new JsonRpcProvider(MEMBERSHIP_RPC_URL, undefined, { batchMaxCount: 1 });
if ((await provider.getNetwork()).chainId !== BigInt(MEMBERSHIP_CHAIN_ID) ||
    (await provider.getCode(MEMBERSHIP_ADDRESS)) === "0x") {
  throw new Error("The membership deployment is unavailable on the configured chain.");
}
const membership = new Contract(MEMBERSHIP_ADDRESS, membershipAbi, provider);
createServer(async (request, response) => {
  const allowedOrigin = process.env.FRONTEND_ORIGIN;
  if (allowedOrigin && request.headers.origin === allowedOrigin) {
    response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    response.setHeader("Vary", "Origin");
  }
  response.setHeader("Content-Type", "application/json");
  function send(status, body) {
    response.writeHead(status);
    response.end(JSON.stringify(body));
  }

  const url = new URL(request.url, "http://localhost");
  if (request.method !== "GET" || url.pathname !== "/history") return send(404, { error: "Not found." });
  const wallet = url.searchParams.get("wallet");
  if (!isAddress(wallet ?? "")) return send(400, { error: "Invalid wallet address." });
  const cursor = url.searchParams.get("before");
  if (cursor !== null && (!/^\d+$/.test(cursor) || !Number.isSafeInteger(Number(cursor)))) {
    return send(400, { error: "Invalid block cursor." });
  }

  try {
    const tip = await provider.getBlockNumber();
    const toBlock = cursor === null ? tip : Math.min(tip, Number(cursor) - 1);
    if (toBlock < deploymentBlock) return send(200, { events: [], nextBefore: null });
    const fromBlock = Math.max(deploymentBlock, toBlock - 1999);
    const filters = [
      membership.filters.Registered(null, wallet),
      membership.filters.DirectCredited(wallet),
      membership.filters.Withdrawn(wallet),
      membership.filters.ClubPayoutClaimed(wallet),
      membership.filters.WorkingReward(wallet),
      membership.filters.WorkingPlaced(wallet),
      membership.filters.PoolJoined(wallet),
      membership.filters.PoolIncomeCredited(wallet),
      membership.filters.PoolLevelIncomeCredited(wallet),
      membership.filters.PoolAutoUpgraded(wallet),
      membership.filters.PoolIncomeWithdrawn(wallet),
      membership.filters.PoolClubPayoutClaimed(wallet),
    ];
    // IDs are permanent. Reading the latest ID also works on non-archive nodes.
    const member = await membership.members(wallet);
    if (member.id > 0n) {
      filters.push(
        membership.filters.NonWorkingPlaced(member.id),
        membership.filters.NonWorkingPlaced(null, member.id),
        membership.filters.NonWorkingSlotCompleted(member.id),
        membership.filters.NonWorkingReward(member.id),
      );
    }
    // BSC public nodes restrict batched eth_getLogs. Fetch one bounded page,
    // then apply the original indexed wallet and member filters locally.
    const topics = await Promise.all(filters.map((filter) => filter.getTopicFilter()));
    const logs = await membership.queryFilter("*", fromBlock, toBlock);
    const events = logs
      .filter((log) => topics.some((pattern) =>
        pattern.every((topic, index) => topic == null || topic === log.topics[index])))
      .sort((a, b) => b.blockNumber - a.blockNumber || b.index - a.index)
      .map((log) => ({
        name: log.eventName,
        blockNumber: log.blockNumber,
        blockHash: log.blockHash,
        transactionHash: log.transactionHash,
        logIndex: log.index,
        values: log.args.map(String),
      }));
    send(200, { events, fromBlock, toBlock, nextBefore: fromBlock > deploymentBlock ? fromBlock : null });
  } catch (error) {
    console.error(error.shortMessage ?? error.message);
    send(502, { error: "Contract history could not be read." });
  }
}).listen(8787, "127.0.0.1", () => console.log("History API ready at http://127.0.0.1:8787/history"));
