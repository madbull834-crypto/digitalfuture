const deployMembership = require("./deploy-membership.cjs");
const { ethers, network } = require("hardhat");

async function main() {
  if (network.name !== "localhost" || (await ethers.provider.getNetwork()).chainId !== 31337n) {
    throw new Error("Use the localhost Hardhat network with chain ID 31337.");
  }
  const [genesis, tester] = await ethers.getSigners();
  const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
  const result = await deployMembership(genesis, token);
  await (await token.mint(tester.address, ethers.parseUnits("2500", 6))).wait();
  console.log({ ...result, tester: tester.address });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
