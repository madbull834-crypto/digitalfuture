const { ethers, upgrades } = require("hardhat");

async function main() {
  const proxy = process.env.VITE_MEMBERSHIP_ADDRESS;
  if ((await ethers.provider.getNetwork()).chainId !== 97n || !ethers.isAddress(proxy)) {
    throw new Error("Configure the main proxy address on BSC testnet.");
  }
  const factory = await ethers.getContractFactory("DigitalFutureMain");
  await upgrades.validateUpgrade(proxy, factory, { kind: "uups" });
  console.log("UUPS and storage layout checks passed for", proxy);
}

main().catch((error) => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
