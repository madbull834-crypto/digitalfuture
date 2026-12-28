import { createServer } from "node:http";
import { Contract, isAddress, JsonRpcProvider } from "ethers";
import { membershipAbi, poolAbi } from "../src/membership.js";

const { MEMBERSHIP_RPC_URL, MEMBERSHIP_ADDRESS, MEMBERSHIP_CHAIN_ID, MEMBERSHIP_DEPLOYMENT_BLOCK } = process.env;
const deploymentBlock = Number(MEMBERSHIP_DEPLOYMENT_BLOCK);
if (!MEMBERSHIP_RPC_URL || !isAddress(MEMBERSHIP_ADDRESS ?? "") ||
    !/^\d+$/.test(MEMBERSHIP_CHAIN_ID ?? "") || !Number.isSafeInteger(deploymentBlock) || deploymentBlock < 0) {
  throw new Error("Configure RPC URL, contract address, chain ID and deployment block.");
}
const provider = new JsonRpcProvider(MEMBERSHIP_RPC_URL);
if ((await provider.getNetwork()).chainId !== BigInt(MEMBERSHIP_CHAIN_ID) ||
    (await provider.getCode(MEMBERSHIP_ADDRESS)) === "0x") {
  throw new Error("The membership deployment is unavailable on the configured chain.");
}
const membership = new Contract(MEMBERSHIP_ADDRESS, membershipAbi, provider);
const pools = process.env.MEMBERSHIP_POOLS_ADDRESS
  ? new Contract(process.env.MEMBERSHIP_POOLS_ADDRESS, poolAbi, provider)
  : null;
if (pools && (await pools.membership()).toLowerCase() !== MEMBERSHIP_ADDRESS.toLowerCase()) {
  throw new Error("The configured pool contract belongs to a different membership deployment.");
}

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
    ];
    const queries = filters.map((filter) => membership.queryFilter(filter, fromBlock, toBlock));
    if (pools) queries.push(
      pools.queryFilter(pools.filters.PoolJoined(wallet), fromBlock, toBlock),
      pools.queryFilter(pools.filters.PoolIncomeCredited(wallet), fromBlock, toBlock),
      pools.queryFilter(pools.filters.PoolLevelIncomeCredited(wallet), fromBlock, toBlock),
      pools.queryFilter(pools.filters.PoolAutoUpgraded(wallet), fromBlock, toBlock),
      pools.queryFilter(pools.filters.PoolIncomeWithdrawn(wallet), fromBlock, toBlock),
      pools.queryFilter(pools.filters.PoolClubPayoutClaimed(wallet), fromBlock, toBlock),
    );
    const member = await membership.members(wallet, { blockTag: toBlock });
    if (member.id > 0n) {
      queries.push(
        membership.queryFilter(membership.filters.NonWorkingPlaced(member.id), fromBlock, toBlock),
        membership.queryFilter(membership.filters.NonWorkingPlaced(null, member.id), fromBlock, toBlock),
        membership.queryFilter(membership.filters.NonWorkingSlotCompleted(member.id), fromBlock, toBlock),
        membership.queryFilter(membership.filters.NonWorkingReward(member.id), fromBlock, toBlock),
      );
    }
    const batches = await Promise.all(queries);
    const events = batches.flat()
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
