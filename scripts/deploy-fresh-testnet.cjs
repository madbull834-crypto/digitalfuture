const assert = require("node:assert/strict");
const { ethers, upgrades, network, artifacts } = require("hardhat");
const { deployMain } = require("./deploy-membership.cjs");

async function main() {
  assert.equal(network.name, "bscTestnet");
  assert.equal((await ethers.provider.getNetwork()).chainId, 97n);
  const [genesis] = await ethers.getSigners();
  assert.ok(genesis, "Configure DEPLOYER_PRIVATE_KEY");
  const owner = genesis.address;
  const factory = await ethers.getContractFactory("DigitalFutureMain", genesis);
  await upgrades.validateImplementation(factory, { kind: "uups" });
  console.log("Genesis and owner", owner, "tBNB", ethers.formatEther(await ethers.provider.getBalance(owner)));

  const token = await (await ethers.getContractFactory("TestnetUSDT", genesis)).deploy();
  console.log("Token", token.target, token.deploymentTransaction().hash);
  await token.deploymentTransaction().wait(2);
  const tokenArtifact = await artifacts.readArtifact("TestnetUSDT");
  assert.equal(ethers.keccak256(await ethers.provider.getCode(token.target)), ethers.keccak256(tokenArtifact.deployedBytecode));
  assert.equal(await token.CLAIM_AMOUNT(), 100_000000n);
  assert.equal(await token.decimals(), 6n);

  const proxy = await deployMain(genesis, token, owner, true);
  console.log("Proxy", proxy.target, proxy.deploymentTransaction().hash);
  const receipt = await proxy.deploymentTransaction().wait(2);
  const at = { blockTag: receipt.blockNumber };
  const slot = BigInt(ethers.id("eip1967.proxy.implementation")) - 1n;
  const stored = await ethers.provider.getStorage(proxy.target, slot, receipt.blockNumber);
  const implementation = ethers.getAddress(ethers.dataSlice(stored, 12));
  console.log("Implementation", implementation, "block", receipt.blockNumber);
  const build = await artifacts.getBuildInfo("contracts/DigitalFutureMain.sol:DigitalFutureMain");
  const compiled = build.output.contracts["contracts/DigitalFutureMain.sol"].DigitalFutureMain.evm.deployedBytecode;
  const expected = ethers.getBytes("0x" + compiled.object);
  for (const refs of Object.values(compiled.immutableReferences)) {
    for (const { start, length } of refs) {
      expected.set(ethers.getBytes(ethers.zeroPadValue(implementation, length)), start);
    }
  }
  assert.equal(ethers.keccak256(await ethers.provider.getCode(implementation)), ethers.keccak256(expected));
  const state = await Promise.all([
    proxy.root(at), proxy.owner(at), proxy.paymentToken(at), proxy.memberCount(at),
    proxy.JOIN_PRICE(at), proxy.poolPrice(1, at), proxy.poolEntries(1, at), token.totalSupply(at),
  ]);
  assert.deepEqual(state, [owner, owner, token.target, 1n, 25_000000n, 15_000000n, 0n, 0n]);
  console.log("Verified fresh deployment", JSON.stringify({owner, token: token.target, proxy: proxy.target, implementation, block: receipt.blockNumber}));
}

main().catch(error => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
