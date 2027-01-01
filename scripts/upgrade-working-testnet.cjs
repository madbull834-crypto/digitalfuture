const { ethers, upgrades, network, artifacts } = require("hardhat");
const assert = require("node:assert/strict");

const proxy = "0x54671b7d9AEBD59170Cb95CB65C1D56F4567d311";
const previous = "0x3b3292c3D966F7364CaB77044f8d20af4Af47A29";
const token = "0x6cdD85d1f4A972504f330C55CE83F0f861D970aC";

async function verifyCode(address) {
  const name = "contracts/DigitalFutureMain.sol:DigitalFutureMain";
  const build = await artifacts.getBuildInfo(name);
  const compiled = build.output.contracts["contracts/DigitalFutureMain.sol"].DigitalFutureMain.evm.deployedBytecode;
  const runtime = ethers.getBytes(await ethers.provider.getCode(address));
  // UUPS embeds the implementation address as an immutable.
  const expected = ethers.getBytes("0x" + compiled.object);
  for (const refs of Object.values(compiled.immutableReferences)) {
    for (const { start, length } of refs) {
      expected.set(ethers.getBytes(ethers.zeroPadValue(address, length)), start);
    }
  }
  assert.equal(ethers.keccak256(runtime), ethers.keccak256(expected), "Unexpected implementation bytecode");
}

async function main() {
  assert.equal(network.name, "bscTestnet");
  assert.equal((await ethers.provider.getNetwork()).chainId, 97n);
  assert.equal(process.env.VITE_MEMBERSHIP_ADDRESS, proxy);
  const [signer] = await ethers.getSigners();
  const factory = await ethers.getContractFactory("DigitalFutureMain", signer);
  const main = factory.attach(proxy);
  const implementation = () => upgrades.erc1967.getImplementationAddress(proxy);
  const current = await implementation();
  const [owner, root, payment, members, balance] = await Promise.all([
    main.owner(), main.root(), main.paymentToken(), main.memberCount(), ethers.provider.getBalance(signer.address),
  ]);
  console.log({ proxy, current, owner, root, payment, members, signer: signer.address, tBNB: ethers.formatEther(balance) });
  assert.equal(payment, token);
  assert.equal(owner, signer.address);
  if (current !== previous) {
    await verifyCode(current);
    console.log("Already upgraded and verified");
    return;
  }
  await upgrades.validateUpgrade(proxy, factory, { kind: "uups" });
  const next = await upgrades.prepareUpgrade(proxy, factory, { kind: "uups" });
  console.log("Prepared implementation", next);
  await verifyCode(next);
  assert.equal(await implementation(), previous);
  await main.upgradeToAndCall.staticCall(next, "0x");
  const tx = await main.upgradeToAndCall(next, "0x");
  console.log("Upgrade transaction", tx.hash);
  const receipt = await tx.wait(2);
  assert.equal(receipt.status, 1);
  // Some RPC nodes briefly serve a stale latest block after confirmation.
  const slot = BigInt(ethers.id("eip1967.proxy.implementation")) - 1n;
  const stored = await ethers.provider.getStorage(proxy, slot, receipt.blockNumber);
  assert.equal(ethers.getAddress(ethers.dataSlice(stored, 12)), next);
  assert.equal(await main.owner(), owner);
  assert.equal(await main.root(), root);
  assert.equal(await main.paymentToken(), payment);
  assert.ok(await main.memberCount() >= members);
  assert.deepEqual(Array.from(await main.workingPlan(2)), [3n, 10000000n, 20000000n]);
  assert.equal(await main.poolPrice(1), 15000000n);
  for (let id = 2; id <= 7; ++id) {
    await assert.rejects(main.connect(ethers.provider).joinPool.staticCall(id, { from: root, blockTag: receipt.blockNumber }), error =>
      error.data === main.interface.getError("AutomaticUpgradeOnly").selector);
  }
  console.log("Verified upgrade at block", receipt.blockNumber);
}
main().catch(error => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
