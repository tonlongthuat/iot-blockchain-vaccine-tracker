import json
import os
import time
import threading
import paho.mqtt.client as mqtt
from dotenv import load_dotenv
from .db import insert_sensor_log, get_db_connection
from .web3_service import log_temperature_excursion_on_chain, get_batch_from_blockchain

load_dotenv()

MQTT_BROKER = os.getenv("MQTT_BROKER", "127.0.0.1")
MQTT_PORT = int(os.getenv("MQTT_PORT", 1883))
MQTT_TOPIC = os.getenv("MQTT_TOPIC", "vaccine/sensor/#")

MIN_TEMP = float(os.getenv("MIN_TEMP", 2.0))
MAX_TEMP = float(os.getenv("MAX_TEMP", 6.0))

client = mqtt.Client()

def on_connect(client, userdata, flags, rc):
    print(f"Connected to MQTT Broker with result code {rc}")
    client.subscribe(MQTT_TOPIC)
    print(f"Subscribed to topic: {MQTT_TOPIC}")

def on_message(client, userdata, msg):
    try:
        payload = json.loads(msg.payload.decode('utf-8'))
        
        # Expecting JSON: {"batchId": 1, "deviceId": "ESP32_01", "temperature": 4.5, "humidity": 60.5, "timestamp": 169000000}
        batch_id = int(payload.get("batchId", 1))
        device_id = payload.get("deviceId", "ESP32")
        temperature = float(payload.get("temperature"))
        humidity = float(payload.get("humidity", 0.0))
        timestamp = int(payload.get("timestamp", int(time.time())))
        
        print(f"Received sensor data - Batch: {batch_id}, Temp: {temperature}°C, Hum: {humidity}%, Device: {device_id}")
        
        # 1. Save sensor logs locally in SQLite database
        insert_sensor_log(batch_id, device_id, temperature, humidity, timestamp)
        
        # 2. Check temperature thresholds (2°C - 6°C)
        if temperature < MIN_TEMP or temperature > MAX_TEMP:
            print(f"WARNING: Temperature violation detected! Temp: {temperature}°C (Limit: {MIN_TEMP}C - {MAX_TEMP}C)")
            handle_temperature_excursion(batch_id, temperature, humidity)
            
    except Exception as e:
        print(f"Error processing MQTT message: {e}")

def handle_temperature_excursion(batch_id: int, temperature: float, humidity: float):
    """
    Handles temperature excursions. Checks if an excursion was recently logged to prevent spamming transactions.
    """
    # 1. Fetch batch state from blockchain to verify it is currently in shipping status
    batch_info = get_batch_from_blockchain(batch_id)
    if not batch_info:
        print(f"Batch {batch_id} not found or blockchain not accessible. Skipping on-chain excursion log.")
        return
        
    # Status: 1 = SHIPPING (only log when in transit)
    # Status: 3 = COMPROMISED (already compromised, no need to log another excursion on-chain)
    if batch_info["status"] != 1:
        print(f"Batch {batch_id} status is {batch_info['status']}. Will not log excursion (must be in SHIPPING status).")
        return
        
    # 2. Log excursion to blockchain
    message = f"Temperature violation: {temperature} C (Threshold: {MIN_TEMP}C - {MAX_TEMP}C)"
    print(f"Triggering on-chain transaction to log excursion for batch {batch_id}...")
    success = log_temperature_excursion_on_chain(batch_id, temperature, humidity, message)
    if success:
        print(f"Successfully logged excursion on-chain for batch {batch_id}.")
    else:
        print(f"Failed to log excursion on-chain for batch {batch_id}.")

def start_mqtt_listener():
    client.on_connect = on_connect
    client.on_message = on_message
    
    def loop_runner():
        while True:
            try:
                print(f"Connecting to MQTT Broker {MQTT_BROKER}:{MQTT_PORT}...")
                client.connect(MQTT_BROKER, MQTT_PORT, 60)
                client.loop_forever()
            except Exception as e:
                print(f"MQTT client disconnected or failed to connect: {e}. Retrying in 5 seconds...")
                time.sleep(5)
                
    t = threading.Thread(target=loop_runner, daemon=True)
    t.start()
    return t
