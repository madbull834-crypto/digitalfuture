const { ethers, network } = require("hardhat");

async function main() {
  if (network.name !== "localhost" || (await ethers.provider.getNetwork()).chainId !== 31337n) {
    throw new Error("Use the localhost Hardhat network with chain ID 31337.");
  }
  const [genesis, tester] = await ethers.getSigners();
  const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
  await token.waitForDeployment();
  const membership = await (await ethers.getContractFactory("DigitalFutureMembership")).deploy(
    await token.getAddress(), genesis.address,
  );
  const deployment = await membership.deploymentTransaction().wait();
  const pools = await (await ethers.getContractFactory("DigitalFuturePools")).deploy(await membership.getAddress());
  const poolDeployment = await pools.deploymentTransaction().wait();
  await (await token.mint(tester.address, ethers.parseUnits("2500", 6))).wait();
  console.log({
    membership: await membership.getAddress(),
    deploymentBlock: deployment.blockNumber,
    pools: await pools.getAddress(),
    poolDeploymentBlock: poolDeployment.blockNumber,
    token: await token.getAddress(),
    sponsor: genesis.address,
    tester: tester.address,
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
