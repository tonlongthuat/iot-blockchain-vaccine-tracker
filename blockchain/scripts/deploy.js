const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const ColdChain = await hre.ethers.getContractFactory("ColdChain");
  console.log("Deploying ColdChain contract...");
  const coldChain = await ColdChain.deploy();
  await coldChain.waitForDeployment();

  const address = await coldChain.getAddress();
  console.log(`ColdChain deployed to: ${address}`);

  // Save the contract address and artifacts to a shared location for backend and frontend
  const deployInfo = {
    address: address,
    network: hre.network.name,
    deployTime: new Date().toISOString()
  };

  const deployInfoDir = path.join(__dirname, "../../");
  if (!fs.existsSync(deployInfoDir)) {
    fs.mkdirSync(deployInfoDir, { recursive: true });
  }
  fs.writeFileSync(
    path.join(deployInfoDir, "deployed_contract.json"),
    JSON.stringify(deployInfo, null, 2)
  );
  console.log("Deployment info saved to deployed_contract.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
