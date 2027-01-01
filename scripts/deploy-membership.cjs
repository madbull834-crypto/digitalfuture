const { ethers, upgrades } = require("hardhat");

async function deployMain(genesis, token, upgradeOwner = genesis.address, fresh = false) {
  await token.waitForDeployment();
  const factory = await ethers.getContractFactory("DigitalFutureMain", genesis);
  const main = await upgrades.deployProxy(factory, [await token.getAddress(), genesis.address, upgradeOwner], {
    kind: "uups",
    redeployImplementation: fresh ? "always" : "onchange",
  });
  await main.waitForDeployment();
  return main;
}

module.exports = async function deployMembership(genesis, token, upgradeOwner) {
  const main = await deployMain(genesis, token, upgradeOwner);
  const receipt = await main.deploymentTransaction().wait();
  return {
    membership: main.target,
    implementation: await upgrades.erc1967.getImplementationAddress(main.target),
    deploymentBlock: receipt.blockNumber,
    token: token.target,
    sponsor: genesis.address,
    upgradeOwner: await main.owner(),
  };
};
module.exports.deployMain = deployMain;
