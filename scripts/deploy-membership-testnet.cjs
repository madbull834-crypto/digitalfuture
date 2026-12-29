const { ethers, network, upgrades } = require("hardhat");
const deployMembership = require("./deploy-membership.cjs");

async function main() {
  if (network.name !== "bscTestnet" || (await ethers.provider.getNetwork()).chainId !== 97n) {
    throw new Error("Use BSC testnet with chain ID 97.");
  }
  const [genesis] = await ethers.getSigners();
  if (!genesis) throw new Error("Configure DEPLOYER_PRIVATE_KEY.");
  const previous = process.env.VITE_MEMBERSHIP_ADDRESS;
  const previousPools = process.env.VITE_POOLS_ADDRESS;
  let tokenAddress = process.env.TESTNET_USDT_ADDRESS;
  if (previous) {
    if (!previousPools || previousPools.toLowerCase() === previous.toLowerCase()) {
      throw new Error("A main address is already configured. Use the UUPS upgrade workflow.");
    }
    const old = await ethers.getContractAt("DigitalFutureMembership", previous);
    const pools = new ethers.Contract(previousPools, [
      "function membership() view returns(address)", "function poolEntries(uint8) view returns(uint256)",
      "function poolLiability() view returns(uint256)",
    ], ethers.provider);
    tokenAddress = await old.paymentToken();
    if (await old.memberWallet(1) !== genesis.address || await pools.membership() !== old.target ||
        await old.memberCount() !== 1n || await pools.poolEntries(1) !== 0n || await pools.poolLiability() !== 0n) {
      throw new Error("Review the previous contracts and migrate existing members before switching.");
    }
  }
  const token = tokenAddress ? await ethers.getContractAt("TestnetUSDT", tokenAddress)
    : await (await ethers.getContractFactory("TestnetUSDT")).deploy();
  await token.waitForDeployment();
  if (await token.decimals() !== 6n || await token.symbol() !== "mUSDT" ||
      (previous && (await token.balanceOf(previous) || await token.balanceOf(previousPools)))) {
    throw new Error("Check the mock USDT contract and existing balances.");
  }
  await upgrades.validateImplementation(await ethers.getContractFactory("DigitalFutureMain"), { kind: "uups" });
  console.log("Mock USDT", token.target);
  const result = await deployMembership(genesis, token);
  console.log(result);
  const proxy = await ethers.getContractAt("DigitalFutureMain", result.membership);
  if (await proxy.root() !== genesis.address || result.upgradeOwner !== genesis.address ||
      await proxy.paymentToken() !== token.target || await proxy.memberCount() !== 1n) {
    throw new Error("Unexpected proxy initialization.");
  }
  console.log("VITE_MEMBERSHIP_CHAIN_ID=97");
  console.log("VITE_MEMBERSHIP_ADDRESS=" + result.membership);
}

main().catch((error) => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
