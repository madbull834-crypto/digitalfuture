const { ethers } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  const tokenAddress = process.env.PAYMENT_TOKEN;
  if (!tokenAddress) throw new Error("Set PAYMENT_TOKEN to a 6-decimal stablecoin address");
  const Factory = await ethers.getContractFactory("DigitalFuture");
  const contract = await Factory.deploy(tokenAddress, deployer.address);
  await contract.waitForDeployment();
  console.log("DigitalFuture:", await contract.getAddress());
  console.log("Genesis:", deployer.address);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
