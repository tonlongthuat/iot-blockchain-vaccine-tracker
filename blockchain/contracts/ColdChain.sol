// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract ColdChain {
    address public owner;

    enum BatchStatus { CREATED, SHIPPING, DELIVERED, COMPROMISED }

    struct Batch {
        uint256 id;
        string name;
        string manufacturer;
        address carrier;
        address recipient;
        BatchStatus status;
        uint256 excursionCount;
        uint256 creationTime;
        uint256 deliveryTime;
        string sensorDataHash; // SHA-256 hash of off-chain sensor logs
    }

    struct ExcursionLog {
        uint256 timestamp;
        int256 temperature; // Temperature scaled by 100 (e.g. 4.5°C = 450)
        int256 humidity;    // Humidity scaled by 100 (e.g. 60.5% = 6050)
        string message;
    }

    uint256 public batchCount;
    mapping(uint256 => Batch) public batches;
    // batchId => array of ExcursionLogs
    mapping(uint256 => ExcursionLog[]) private batchExcursions;

    event BatchCreated(
        uint256 indexed batchId,
        string name,
        string manufacturer,
        uint256 creationTime
    );

    event ShippingStarted(
        uint256 indexed batchId,
        address indexed carrier,
        address indexed recipient
    );

    event TemperatureExcursionLogged(
        uint256 indexed batchId,
        int256 temperature,
        int256 humidity,
        uint256 timestamp,
        string message
    );

    event BatchDelivered(
        uint256 indexed batchId,
        address indexed recipient,
        uint256 deliveryTime,
        string sensorDataHash
    );

    event BatchStatusUpdated(
        uint256 indexed batchId,
        BatchStatus status
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }

    modifier onlyCarrier(uint256 _batchId) {
        require(msg.sender == batches[_batchId].carrier, "Only designated carrier can perform this action");
        _;
    }

    modifier onlyRecipient(uint256 _batchId) {
        require(msg.sender == batches[_batchId].recipient, "Only designated recipient can perform this action");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    // 1. Create a new vaccine batch
    function createBatch(string memory _name, string memory _manufacturer) public returns (uint256) {
        batchCount++;
        batches[batchCount] = Batch({
            id: batchCount,
            name: _name,
            manufacturer: _manufacturer,
            carrier: address(0),
            recipient: address(0),
            status: BatchStatus.CREATED,
            excursionCount: 0,
            creationTime: block.timestamp,
            deliveryTime: 0,
            sensorDataHash: ""
        });

        emit BatchCreated(batchCount, _name, _manufacturer, block.timestamp);
        return batchCount;
    }

    // 2. Start shipping (assign carrier and recipient)
    function startShipping(uint256 _batchId, address _carrier, address _recipient) public {
        Batch storage batch = batches[_batchId];
        require(batch.status == BatchStatus.CREATED, "Batch is not in CREATED status");
        require(_carrier != address(0), "Invalid carrier address");
        require(_recipient != address(0), "Invalid recipient address");

        batch.carrier = _carrier;
        batch.recipient = _recipient;
        batch.status = BatchStatus.SHIPPING;

        emit ShippingStarted(_batchId, _carrier, _recipient);
        emit BatchStatusUpdated(_batchId, BatchStatus.SHIPPING);
    }

    // 3. Log a temperature excursion (can be called by carrier or backend server authorized by owner/carrier)
    function logExcursion(
        uint256 _batchId,
        int256 _temperature,
        int256 _humidity,
        string memory _message
    ) public {
        Batch storage batch = batches[_batchId];
        require(batch.status == BatchStatus.SHIPPING, "Batch is not in transit");
        
        // Log the excursion details
        batchExcursions[_batchId].push(ExcursionLog({
            timestamp: block.timestamp,
            temperature: _temperature,
            humidity: _humidity,
            message: _message
        }));

        batch.excursionCount++;
        
        // Automatically mark status as COMPROMISED if excursion logged
        if (batch.status != BatchStatus.COMPROMISED) {
            batch.status = BatchStatus.COMPROMISED;
            emit BatchStatusUpdated(_batchId, BatchStatus.COMPROMISED);
        }

        emit TemperatureExcursionLogged(_batchId, _temperature, _humidity, block.timestamp, _message);
    }

    // 4. Deliver batch (called by recipient to close the lifecycle and record off-chain hash)
    function deliverBatch(uint256 _batchId, string memory _sensorDataHash) public onlyRecipient(_batchId) {
        Batch storage batch = batches[_batchId];
        require(batch.status == BatchStatus.SHIPPING || batch.status == BatchStatus.COMPROMISED, "Batch cannot be delivered from current state");
        
        if (batch.status != BatchStatus.COMPROMISED) {
            batch.status = BatchStatus.DELIVERED;
            emit BatchStatusUpdated(_batchId, BatchStatus.DELIVERED);
        }
        
        batch.deliveryTime = block.timestamp;
        batch.sensorDataHash = _sensorDataHash;

        emit BatchDelivered(_batchId, msg.sender, block.timestamp, _sensorDataHash);
    }

    // Get all excursion logs for a batch
    function getExcursions(uint256 _batchId) public view returns (ExcursionLog[] memory) {
        return batchExcursions[_batchId];
    }

    // Get basic batch details
    function getBatch(uint256 _batchId) public view returns (
        uint256 id,
        string memory name,
        string memory manufacturer,
        address carrier,
        address recipient,
        BatchStatus status,
        uint256 excursionCount,
        uint256 creationTime,
        uint256 deliveryTime,
        string memory sensorDataHash
    ) {
        Batch memory b = batches[_batchId];
        return (
            b.id,
            b.name,
            b.manufacturer,
            b.carrier,
            b.recipient,
            b.status,
            b.excursionCount,
            b.creationTime,
            b.deliveryTime,
            b.sensorDataHash
        );
    }
}
