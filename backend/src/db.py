import sqlite3
import os
import json
import hashlib
from dotenv import load_dotenv

load_dotenv()

DB_PATH = os.getenv("DB_PATH", "coldchain.db")

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Table to store temperature/humidity sensor logs
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sensor_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            batch_id INTEGER NOT NULL,
            device_id TEXT NOT NULL,
            temperature REAL NOT NULL,
            humidity REAL NOT NULL,
            timestamp INTEGER NOT NULL
        )
    """)
    
    # Table to cache batch info locally (off-chain metadata)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS batches (
            batch_id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            manufacturer TEXT NOT NULL,
            status TEXT NOT NULL,
            excursion_count INTEGER DEFAULT 0,
            sensor_hash TEXT
        )
    """)
    
    # Table to track if an excursion is already logged for a batch to prevent duplicate transactions
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS active_excursions (
            batch_id INTEGER PRIMARY KEY,
            last_excursion_time INTEGER
        )
    """)
    
    conn.commit()
    conn.close()
    print("SQLite database initialized successfully.")

def insert_sensor_log(batch_id: int, device_id: str, temperature: float, humidity: float, timestamp: int):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO sensor_logs (batch_id, device_id, temperature, humidity, timestamp)
        VALUES (?, ?, ?, ?, ?)
    """, (batch_id, device_id, temperature, humidity, timestamp))
    conn.commit()
    conn.close()

def get_sensor_logs(batch_id: int):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT device_id, temperature, humidity, timestamp 
        FROM sensor_logs 
        WHERE batch_id = ? 
        ORDER BY timestamp ASC
    """, (batch_id,))
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]

def get_sensor_logs_hash(batch_id: int) -> str:
    """
    Computes SHA-256 hash of sensor logs for validation against Blockchain.
    We serialize the list of logs as a JSON string with sorted keys to ensure consistency.
    """
    logs = get_sensor_logs(batch_id)
    if not logs:
        return ""
    
    # Sort keys and dump to string
    serialized = json.dumps(logs, sort_keys=True)
    return hashlib.sha256(serialized.encode('utf-8')).hexdigest()

def save_batch_cache(batch_id: int, name: str, manufacturer: str, status: str, excursion_count: int, sensor_hash: str = ""):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO batches (batch_id, name, manufacturer, status, excursion_count, sensor_hash)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(batch_id) DO UPDATE SET
            name=excluded.name,
            manufacturer=excluded.manufacturer,
            status=excluded.status,
            excursion_count=excluded.excursion_count,
            sensor_hash=excluded.sensor_hash
    """, (batch_id, name, manufacturer, status, excursion_count, sensor_hash))
    conn.commit()
    conn.close()

def get_cached_batches():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM batches ORDER BY batch_id DESC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]

def get_cached_batch(batch_id: int):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM batches WHERE batch_id = ?", (batch_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None
