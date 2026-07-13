const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("ColdChain Smart Contract", function () {
  let ColdChain;
  let coldChain;
  let owner;
  let carrier;
  let recipient;
  let other;

  beforeEach(async function () {
    [owner, carrier, recipient, other] = await ethers.getSigners();
    ColdChain = await ethers.getContractFactory("ColdChain");
    coldChain = await ColdChain.deploy();
  });

  it("Should create a batch successfully", async function () {
    const tx = await coldChain.createBatch("Vaccine AZ01", "AstraZeneca");
    await tx.wait();

    const batchCount = await coldChain.batchCount();
    expect(batchCount).to.equal(1);

    const batch = await coldChain.getBatch(1);
    expect(batch.name).to.equal("Vaccine AZ01");
    expect(batch.manufacturer).to.equal("AstraZeneca");
    expect(batch.status).to.equal(0); // BatchStatus.CREATED
  });

  it("Should start shipping successfully", async function () {
    await coldChain.createBatch("Vaccine AZ01", "AstraZeneca");
    const tx = await coldChain.startShipping(1, carrier.address, recipient.address);
    await tx.wait();

    const batch = await coldChain.getBatch(1);
    expect(batch.carrier).to.equal(carrier.address);
    expect(batch.recipient).to.equal(recipient.address);
    expect(batch.status).to.equal(1); // BatchStatus.SHIPPING
  });

  it("Should log a temperature excursion and change status to COMPROMISED", async function () {
    await coldChain.createBatch("Vaccine AZ01", "AstraZeneca");
    await coldChain.startShipping(1, carrier.address, recipient.address);

    // Temp: 8.5°C = 850, Humidity: 60.0% = 6000
    const tx = await coldChain.logExcursion(1, 850, 6000, "Temperature exceeded threshold (8.5C)");
    await tx.wait();

    const batch = await coldChain.getBatch(1);
    expect(batch.excursionCount).to.equal(1);
    expect(batch.status).to.equal(3); // BatchStatus.COMPROMISED

    const excursions = await coldChain.getExcursions(1);
    expect(excursions.length).to.equal(1);
    expect(excursions[0].temperature).to.equal(850);
    expect(excursions[0].humidity).to.equal(6000);
    expect(excursions[0].message).to.equal("Temperature exceeded threshold (8.5C)");
  });

  it("Should deliver a batch and record off-chain sensor hash", async function () {
    await coldChain.createBatch("Vaccine AZ01", "AstraZeneca");
    await coldChain.startShipping(1, carrier.address, recipient.address);

    const sensorHash = "sha256-abcdef1234567890";
    const tx = await coldChain.connect(recipient).deliverBatch(1, sensorHash);
    await tx.wait();

    const batch = await coldChain.getBatch(1);
    expect(batch.status).to.equal(2); // BatchStatus.DELIVERED
    expect(batch.sensorDataHash).to.equal(sensorHash);
  });

  it("Should prevent non-recipients from delivering the batch", async function () {
    await coldChain.createBatch("Vaccine AZ01", "AstraZeneca");
    await coldChain.startShipping(1, carrier.address, recipient.address);

    const sensorHash = "sha256-abcdef1234567890";
    await expect(
      coldChain.connect(carrier).deliverBatch(1, sensorHash)
    ).to.be.revertedWith("Only designated recipient can perform this action");
  });
});
