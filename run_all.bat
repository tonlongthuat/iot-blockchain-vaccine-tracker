@echo off
title He thong Giam sat Chuoi Lanh Vaccine - KHOI DONG TOAN BO
echo =====================================================================
echo    KHOI DONG HE THONG TRUY XUAT NGUON GOC CHUOI LANH VACCINE
echo =====================================================================
echo.

:: Buoc 1: Khoi dong Mosquitto MQTT Broker cho phep ESP32 ket noi
echo [1/6] Dang tat cac tien trinh Mosquitto cu de tranh tranh chap...
taskkill /F /IM mosquitto.exe 2>nul

echo [2/6] Dang khoi dong Mosquitto Broker voi cau hinh cho phep ket noi ngoai...
:: Tao nhanh file config neu chua co o thu muc goc
echo listener 1883 0.0.0.0 > mosquitto.conf
echo allow_anonymous true >> mosquitto.conf
start "0. Mosquitto Broker" cmd /k "mosquitto -c mosquitto.conf -v"

:: Buoc 2: Khoi dong Hardhat Blockchain Node
echo [3/6] Dang khoi dong Hardhat Blockchain Node...
start "1. Blockchain Node (Hardhat)" cmd /k "cd blockchain && npx hardhat node"

:: Cho 5 giay de Blockchain Node khoi dong on dinh truoc khi deploy
echo Cho 5 giay de Blockchain Node khoi dong...
timeout /t 5 /nobreak > nul

:: Buoc 3: Deploy Smart Contract
echo [4/6] Dang deploy Smart Contract len Blockchain Local...
cd blockchain
call npx hardhat run scripts/deploy.js --network localhost
cd ..
echo Deploy hoan tat!
echo.

:: Buoc 4: Khoi dong Python Backend (FastAPI)
echo [5/6] Dang khoi dong Python Backend (FastAPI)...
start "2. Backend API (FastAPI)" cmd /k "cd backend && venv\Scripts\python -m src.main"

:: Buoc 5: Khoi dong React Frontend (Vite)
echo [6/6] Dang khoi dong Frontend React (Vite)...
start "3. Frontend Web App (Vite)" cmd /k "cd frontend && npm run dev"

echo.
echo =====================================================================
echo   DA KHOI DONG XONG! Vui loong kiem tra cac cua so lenh moi mo.
echo   - Web App chạy tại: http://localhost:5173
echo   - Backend chạy tại: http://localhost:8000
echo   - Smart Contract da deploy thanh cong.
echo =====================================================================
echo.
pause
