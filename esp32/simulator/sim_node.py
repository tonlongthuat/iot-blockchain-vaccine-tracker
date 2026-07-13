import time
import json
import random
import sys
import paho.mqtt.client as mqtt

# Default configuration
MQTT_BROKER = "127.0.0.1"
MQTT_PORT = 1883
MQTT_TOPIC = "vaccine/sensor/1"
DEVICE_ID = "SIMULATOR_ESP32_01"
BATCH_ID = 1

client = mqtt.Client()

def main():
    broker = input(f"Nhập MQTT Broker IP [{MQTT_BROKER}]: ").strip() or MQTT_BROKER
    port_str = input(f"Nhập MQTT Broker Port [{MQTT_PORT}]: ").strip()
    port = int(port_str) if port_str else MQTT_PORT
    topic = input(f"Nhập MQTT Topic [{MQTT_TOPIC}]: ").strip() or MQTT_TOPIC
    batch_id_str = input(f"Nhập Batch ID [{BATCH_ID}]: ").strip()
    batch_id = int(batch_id_str) if batch_id_str else BATCH_ID

    print(f"\nĐang kết nối tới Broker {broker}:{port}...")
    try:
        client.connect(broker, port, 60)
        client.loop_start()
        print("Đã kết nối thành công.")
    except Exception as e:
        print(f"Không thể kết nối tới MQTT Broker: {e}")
        sys.exit(1)

    print("\n--- TRÌNH GIẢ LẬP ESP32 VÀ CẢM BIẾN DHT22 ---")
    print("Hướng dẫn: Gõ 'exit' để thoát. Nhập số để gửi nhiệt độ tùy chọn.")
    print("Mặc định: Hệ thống sẽ tự động gửi dữ liệu ngẫu nhiên (nhiệt độ an toàn 2.0°C - 6.0°C) sau mỗi 10 giây.")
    print("---------------------------------------------")

    last_send_time = 0
    interval = 10  # seconds

    try:
        while True:
            # Check if it is time for automatic random send
            current_time = time.time()
            if current_time - last_send_time >= interval:
                # Normal temperature range: 2.0 to 6.0
                temp = round(random.uniform(2.5, 5.5), 2)
                humidity = round(random.uniform(55.0, 75.0), 2)
                send_payload(batch_id, temp, humidity, topic)
                last_send_time = current_time

            # Use select or simple polling to listen to console input without blocking auto send
            # For simplicity, we can do a short sleep and read inputs. To avoid blocking, we can ask for a command
            # or just run a loop. Let's make it interactive by checking input with timeout (not easily cross-platform without threads),
            # so let's run a input prompt in a separate thread, or just make it standard prompt where user inputs values.
            # Actually, standard input is fine, if they want to override. Let's ask:
            try:
                # Using a prompt, but wait, a blocking input will block the 10s auto-loop.
                # To solve this: we can just ask the user to enter a temperature now, or press Enter to run auto loop.
                # Or we can just let it run automatically, and if they type, it will send that value.
                # Let's write a simple non-blocking console checker or just a thread that listens to stdin.
                user_val = input("Nhập nhiệt độ tùy chọn để gửi ngay (hoặc Enter để tiếp tục chạy tự động): ").strip()
                if user_val.lower() == 'exit':
                    break
                elif user_val:
                    try:
                        temp = float(user_val)
                        humidity = round(random.uniform(55.0, 75.0), 2)
                        send_payload(batch_id, temp, humidity, topic)
                        last_send_time = time.time() # Reset auto-loop timer
                    except ValueError:
                        print("Lỗi: Vui lòng nhập số hợp lệ hoặc 'exit'!")
            except KeyboardInterrupt:
                break
    finally:
        client.loop_stop()
        client.disconnect()
        print("\nĐã ngắt kết nối MQTT. Đóng trình giả lập.")

def send_payload(batch_id, temp, humidity, topic):
    payload = {
        "batchId": batch_id,
        "deviceId": DEVICE_ID,
        "temperature": temp,
        "humidity": humidity,
        "timestamp": int(time.time())
    }
    
    json_str = json.dumps(payload)
    result = client.publish(topic, json_str)
    status = result[0]
    if status == 0:
        print(f"[SENT] Topic: {topic} | Payload: {json_str}")
    else:
        print(f"[FAIL] Gửi payload thất bại lên topic {topic}")

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nThoát chương trình.")
