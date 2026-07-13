import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import time

from .db import (
    init_db, 
    get_sensor_logs, 
    get_sensor_logs_hash, 
    save_batch_cache, 
    get_cached_batches, 
    get_cached_batch,
    insert_sensor_log
)
from .mqtt_client import start_mqtt_listener
from .web3_service import get_batch_from_blockchain, get_contract_instance, w3

app = FastAPI(title="Cold Chain Traceability Gateway API")

# Enable CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class SensorData(BaseModel):
    batchId: int
    deviceId: str
    temperature: float
    humidity: float
    timestamp: int = None

@app.on_event("startup")
def startup_event():
    init_db()
    # Start MQTT background subscriber
    start_mqtt_listener()

@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "mqtt_broker_status": "listening_started",
        "web3_connected": w3.is_connected() if w3 else False
    }

@app.post("/api/batches/sync")
def sync_batches():
    """
    Sync all batches from blockchain to off-chain SQLite cache.
    """
    contract = get_contract_instance()
    if not contract:
        raise HTTPException(status_code=503, detail="Smart contract not deployed or Ethereum node unreachable.")
    
    try:
        batch_count = contract.functions.batchCount().call()
        synced_count = 0
        for i in range(1, batch_count + 1):
            batch_data = get_batch_from_blockchain(i)
            if batch_data:
                # Calculate current SQLite logs hash
                local_hash = get_sensor_logs_hash(i)
                # Map contract state to text
                status_mapping = ["CREATED", "SHIPPING", "DELIVERED", "COMPROMISED"]
                status_text = status_mapping[batch_data["status"]]
                
                save_batch_cache(
                    batch_id=batch_data["id"],
                    name=batch_data["name"],
                    manufacturer=batch_data["manufacturer"],
                    status=status_text,
                    excursion_count=batch_data["excursion_count"],
                    sensor_hash=batch_data["sensor_data_hash"]
                )
                synced_count += 1
        return {"status": "success", "synced_batches_count": synced_count}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to sync with blockchain: {str(e)}")

@app.get("/api/batches")
def get_all_batches():
    """
    Get all batches. Attempts to sync first, then returns list.
    """
    try:
        sync_batches()
    except Exception as e:
        print(f"Sync failed during fetch: {e}. Returning cached data only.")
    
    return get_cached_batches()

@app.get("/api/batches/{batch_id}")
def get_batch_detail(batch_id: int):
    """
    Get full detail of a specific batch including sensor logs.
    """
    try:
        # Sync this single batch
        batch_data = get_batch_from_blockchain(batch_id)
        if batch_data:
            status_mapping = ["CREATED", "SHIPPING", "DELIVERED", "COMPROMISED"]
            status_text = status_mapping[batch_data["status"]]
            save_batch_cache(
                batch_id=batch_data["id"],
                name=batch_data["name"],
                manufacturer=batch_data["manufacturer"],
                status=status_text,
                excursion_count=batch_data["excursion_count"],
                sensor_hash=batch_data["sensor_data_hash"]
            )
    except Exception as e:
        print(f"Sync failed for batch {batch_id}: {e}")

    batch = get_cached_batch(batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
        
    logs = get_sensor_logs(batch_id)
    computed_hash = get_sensor_logs_hash(batch_id)
    
    return {
        "metadata": batch,
        "logs": logs,
        "computed_hash": computed_hash,
        "on_chain_hash": batch["sensor_hash"]
    }

@app.get("/api/batches/{batch_id}/logs")
def get_batch_logs(batch_id: int):
    return get_sensor_logs(batch_id)

@app.get("/api/batches/{batch_id}/verify")
def verify_batch_integrity(batch_id: int):
    """
    Verifies off-chain sensor logs against on-chain hash.
    """
    batch = get_cached_batch(batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    
    on_chain_hash = batch.get("sensor_hash", "")
    computed_hash = get_sensor_logs_hash(batch_id)
    
    if not on_chain_hash:
        return {
            "batchId": batch_id,
            "status": "unverified",
            "message": "No on-chain sensor logs hash registered. Batch must be delivered to write hash on-chain.",
            "computed_hash": computed_hash,
            "on_chain_hash": ""
        }
        
    is_valid = (on_chain_hash == computed_hash)
    return {
        "batchId": batch_id,
        "status": "verified" if is_valid else "tampered",
        "message": "Data integrity verified successfully." if is_valid else "WARNING: Off-chain data hash does not match on-chain record! Data may have been tampered.",
        "computed_hash": computed_hash,
        "on_chain_hash": on_chain_hash
    }

@app.post("/api/simulate-log")
def simulate_sensor_log(data: SensorData):
    """
    Helper API endpoint to simulate incoming sensor logs without MQTT broker or hardware.
    """
    ts = data.timestamp if data.timestamp else int(time.time())
    insert_sensor_log(
        batch_id=data.batchId,
        device_id=data.deviceId,
        temperature=data.temperature,
        humidity=data.humidity,
        timestamp=ts
    )
    
    # Check thresholds
    MIN_TEMP = 2.0
    MAX_TEMP = 6.0
    if data.temperature < MIN_TEMP or data.temperature > MAX_TEMP:
        from .mqtt_client import handle_temperature_excursion
        handle_temperature_excursion(data.batchId, data.temperature, data.humidity)
        
    return {
        "status": "success", 
        "message": "Simulated log saved", 
        "data": {
            "batchId": data.batchId,
            "temperature": data.temperature,
            "humidity": data.humidity,
            "timestamp": ts
        }
    }

if __name__ == "__main__":
    uvicorn.run("src.main:app", host="0.0.0.0", port=8000, reload=True)
