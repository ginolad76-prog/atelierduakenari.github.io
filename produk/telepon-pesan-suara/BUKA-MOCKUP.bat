@echo off
rem Klik dua kali file ini untuk membuka mockup Telepon Pesan Suara di browser.
rem Jendela kecil "python" yang muncul adalah server lokal; tutup jendela itu kalau sudah selesai mencoba.
rem Data acara diambil dari undangan-digital/events/ (satu sumber untuk semua produk).
cd /d "%~dp0.."
start "Server mockup Telepon (tutup kalau selesai)" /min python -m http.server 8085 --bind 127.0.0.1
timeout /t 2 /nobreak >nul
start "" "http://localhost:8085/telepon-pesan-suara/?e=contoh-rumah-kenari"
