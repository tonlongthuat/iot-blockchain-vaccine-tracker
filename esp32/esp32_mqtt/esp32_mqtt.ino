#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h> // Cần cài đặt thư viện ArduinoJson của Benoit Blanchon qua Library Manager

// ---------------- CẤU HÌNH HỆ THỐNG ----------------
// Cấu hình mạng WiFi
const char* ssid = "Vienkhoahoc";         // <-- Thay bằng tên WiFi nhà bạn
const char* password = "vienkhoahoc2025";       // <-- Thay bằng mật khẩu WiFi

// Cấu hình MQTT Broker (Địa chỉ IP máy tính đang chạy Backend/Hardhat hoặc Raspberry Pi)
const char* mqtt_server = "192.168.0.104";     // <-- Thay bằng IP cục bộ của PC/Raspberry Pi (Xem bằng cmd: ipconfig)
const int mqtt_port = 1883;
const char* mqtt_topic = "vaccine/sensor/4";   // Topic mặc định cho lô hàng số 1

// ID Thiết bị và ID Lô hàng giám sát
const char* device_id = "ESP32_ColdChain_01";
const int batch_id = 4;

// ---------------- KHỞI TẠO ĐỐI TƯỢNG ----------------
WiFiClient espClient;
PubSubClient client(espClient);

unsigned long lastMsg = 0;
#define MSG_INTERVAL 5000 // Gửi dữ liệu mỗi 5 giây (5000ms) để test nhanh

// Biến lưu trạng thái giả lập nhiệt độ
float mock_temperature = 4.0; 
float mock_humidity = 60.0;

void setup_wifi() {
  delay(10);
  Serial.println();
  Serial.print("Connecting to ");
  Serial.println(ssid);

  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  randomSeed(micros());

  Serial.println("");
  Serial.println("WiFi connected");
  Serial.println("IP address: ");
  Serial.println(WiFi.localIP());
}

void callback(char* topic, byte* payload, unsigned int length) {
  Serial.print("Message arrived [");
  Serial.print(topic);
  Serial.print("] ");
  for (int i = 0; i < length; i++) {
    Serial.print((char)payload[i]);
  }
  Serial.println();
}

void reconnect() {
  while (!client.connected()) {
    Serial.print("Attempting MQTT connection...");
    String clientId = "ESP32Client-";
    clientId += String(random(0xffff), HEX);
    
    if (client.connect(clientId.c_str())) {
      Serial.println("connected");
    } else {
      Serial.print("failed, rc=");
      Serial.print(client.state());
      Serial.println(" try again in 5 seconds");
      delay(5000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  setup_wifi();
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(callback);
  
  Serial.println("ESP32 MOCK Sensor & MQTT client initialized.");
  Serial.println("Ready to send mock temperature every 5 seconds.");
}

void loop() {
  if (!client.connected()) {
    reconnect();
  }
  client.loop();

  unsigned long now = millis();
  if (now - lastMsg > MSG_INTERVAL) {
    lastMsg = now;

    // GIẢ LẬP TỰ ĐỘNG THAY ĐỔI NHIỆT ĐỘ
    // Nhiệt độ ban đầu là 4.0°C. Mỗi 5 giây sẽ tăng/giảm nhẹ ngẫu nhiên trong khoảng [-0.3°C, 0.3°C]
    float temp_change = (random(-30, 31)) / 100.0;
    mock_temperature += temp_change;
    
    // Giới hạn nhiệt độ giả lập nằm trong khoảng từ 1.0°C đến 9.0°C để có lúc an toàn, có lúc vi phạm
    if (mock_temperature < 1.0) mock_temperature = 1.0;
    if (mock_temperature > 9.0) mock_temperature = 9.0;

    // Giả lập độ ẩm ngẫu nhiên từ 58% đến 65%
    mock_humidity = random(5800, 6500) / 100.0;

    Serial.print("Mock Temp: ");
    Serial.print(mock_temperature);
    Serial.print(" *C, Mock Humidity: ");
    Serial.print(mock_humidity);
    Serial.println(" %");

    // Tạo chuỗi JSON gửi đi
    StaticJsonDocument<200> doc;
    doc["batchId"] = batch_id;
    doc["deviceId"] = device_id;
    doc["temperature"] = serialized(String(mock_temperature, 2));
    doc["humidity"] = serialized(String(mock_humidity, 2));
    
    char jsonBuffer[256];
    serializeJson(doc, jsonBuffer);

    Serial.print("Publish to topic [");
    Serial.print(mqtt_topic);
    Serial.print("]: ");
    Serial.println(jsonBuffer);
    
    if (client.publish(mqtt_topic, jsonBuffer)) {
      Serial.println("Publish thanh cong.");
    } else {
      Serial.println("Publish that bai! Kiem tra ket noi MQTT Broker.");
    }
  }
}
