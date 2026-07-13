import os
import json
from web3 import Web3
from dotenv import load_dotenv

load_dotenv()

PROVIDER_URL = os.getenv("BLOCKCHAIN_PROVIDER", "http://127.0.0.1:8545")
PRIVATE_KEY = os.getenv("BACKEND_PRIVATE_KEY")

w3 = Web3(Web3.HTTPProvider(PROVIDER_URL))

# Paths to build artifacts
CONTRACT_INFO_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../deployed_contract.json"))
ABI_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../blockchain/artifacts/contracts/ColdChain.sol/ColdChain.json"))

def get_contract_instance():
    """
    Load the contract address and ABI, returning a Web3 Contract instance.
    Returns None if not deployed or compiled yet.
    """
    if not w3.is_connected():
        print("Warning: Web3 provider is not connected.")
        return None
        
    if not os.path.exists(CONTRACT_INFO_PATH) or not os.path.exists(ABI_PATH):
        print("Warning: Contract address or ABI files do not exist yet. Please deploy the smart contract first.")
        return None

    try:
        with open(CONTRACT_INFO_PATH, 'r') as f:
            contract_info = json.load(f)
            contract_address = contract_info.get("address")
        
        with open(ABI_PATH, 'r') as f:
            abi_data = json.load(f)
            abi = abi_data.get("abi")
            
        return w3.eth.contract(address=contract_address, abi=abi)
    except Exception as e:
        print(f"Error loading contract: {e}")
        return None

def get_batch_from_blockchain(batch_id: int):
    """
    Fetch batch details from the Smart Contract.
    """
    contract = get_contract_instance()
    if not contract:
        return None
    try:
        batch_data = contract.functions.getBatch(batch_id).call()
        # Returns: (id, name, manufacturer, carrier, recipient, status, excursionCount, creationTime, deliveryTime, sensorDataHash)
        return {
            "id": batch_data[0],
            "name": batch_data[1],
            "manufacturer": batch_data[2],
            "carrier": batch_data[3],
            "recipient": batch_data[4],
            "status": batch_data[5], # enum: 0=CREATED, 1=SHIPPING, 2=DELIVERED, 3=COMPROMISED
            "excursion_count": batch_data[6],
            "creation_time": batch_data[7],
            "delivery_time": batch_data[8],
            "sensor_data_hash": batch_data[9]
        }
    except Exception as e:
        print(f"Error reading batch {batch_id} from blockchain: {e}")
        return None

def log_temperature_excursion_on_chain(batch_id: int, temperature: float, humidity: float, message: str):
    """
    Send a transaction to log an excursion. Signed using the backend private key.
    """
    contract = get_contract_instance()
    if not contract:
        print("Blockchain contract not loaded. Cannot write excursion.")
        return False
    
    if not PRIVATE_KEY:
        print("Error: BACKEND_PRIVATE_KEY is not configured in .env. Cannot sign transaction.")
        return False

    try:
        account = w3.eth.account.from_key(PRIVATE_KEY)
        sender_address = account.address
        
        # Scale values by 100 for smart contract
        temp_scaled = int(temperature * 100)
        hum_scaled = int(humidity * 100)
        
        # Build transaction
        nonce = w3.eth.get_transaction_count(sender_address)
        tx = contract.functions.logExcursion(
            batch_id, 
            temp_scaled, 
            hum_scaled, 
            message
        ).build_transaction({
            'from': sender_address,
            'nonce': nonce,
            'gasPrice': w3.eth.gas_price,
            'chainId': 31337 # Hardhat local network ID
        })
        
        # Sign transaction
        signed_tx = w3.eth.account.sign_transaction(tx, private_key=PRIVATE_KEY)
        # Send transaction
        tx_hash = w3.eth.send_raw_transaction(signed_tx.rawTransaction)
        print(f"Logged excursion on blockchain for Batch {batch_id}. Tx Hash: {w3.to_hex(tx_hash)}")
        # Wait for receipt
        receipt = w3.eth.wait_for_transaction_receipt(tx_hash)
        return receipt.status == 1
    except Exception as e:
        print(f"Failed to log excursion on blockchain: {e}")
        return False
