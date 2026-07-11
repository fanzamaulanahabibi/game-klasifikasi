# 🪞 Mood Mirror — Klasifikasi Ekspresi Wajah via Kamera

Aplikasi web sederhana yang mendeteksi **mood/ekspresi wajah** secara real-time dari webcam, lalu menampilkannya sebagai emoji + bar probabilitas, dan bisa mencatat "mood check-in" harian.

Dibuat pakai [face-api.js](https://github.com/justadudewhohacks/face-api.js) — model AI berjalan **100% di browser**, tidak ada foto yang dikirim ke server mana pun. 🔒

## ✨ Fitur

### 🪞 Mode Cermin
- 📷 Deteksi 7 ekspresi real-time: Senang, Sedih, Marah, Kaget, Takut, Jijik, Netral.
- 😄 Emoji besar yang berubah mengikuti mood + animasi pop.
- 🎉 Confetti otomatis saat kamu tersenyum (mood "Senang").
- 📊 Bar probabilitas tiap ekspresi (persentase keyakinan AI).
- 📝 "Mood Check-in" — catat mood + jam ke penyimpanan lokal (localStorage), lengkap dengan ringkasan "mood paling sering hari ini".

### 🎮 Mode Game — "Mood Challenge"
- 🎯 Emoji target muncul acak, pemain harus **menirukan ekspresinya** sebelum waktu habis (5 ronde).
- 👤 **1 Pemain:** kejar skor setinggi mungkin.
- 👥 **2 Pemain dalam 1 device (satu kamera):** dua orang duduk berdampingan, AI mendeteksi **kedua wajah sekaligus** (`detectAllFaces`). Tiap pemain dapat kotak berwarna (ungu = P1, pink = P2) + panel skor sendiri. Siapa duluan menirukan target, menang ronde.
- 🎚️ **Tingkat kesulitan:** 😀 Mudah (4 emosi jelas) atau 🔥 Susah (semua 7 emosi, termasuk Sedih/Takut/Jijik yang lebih menantang — ambang deteksinya diturunkan otomatis biar tetap adil).
- 🔊 Efek suara + confetti + papan skor real-time.

> Catatan multiplayer: mode 2 pemain bekerja paling baik bila pencahayaan cukup dan kedua wajah jelas terlihat di frame kamera.

## ▶️ Cara Menjalankan

Kamera butuh `localhost` atau `https` — **tidak bisa** dibuka langsung lewat `file://`. Jalankan lewat server lokal sederhana:

**Opsi A — Node (npx):**
```bash
cd mood-mirror
npx serve
```
Lalu buka URL yang muncul (biasanya http://localhost:3000).

**Opsi B — Python:**
```bash
cd mood-mirror
python -m http.server 8000
```
Lalu buka http://localhost:8000

**Opsi C — VS Code:** klik kanan `index.html` → **Open with Live Server**.

> Saat pertama kali dibuka, izinkan akses kamera. Model AI (~1-2 MB) diunduh sekali dari CDN, jadi butuh koneksi internet saat load pertama.

## 🧠 Cara Kerja Singkat
1. `face-api.js` memuat 2 model pretrained: `tinyFaceDetector` (cari wajah) + `faceExpressionNet` (klasifikasi ekspresi).
2. Tiap ~300 ms, frame video dianalisis → keluar skor 0–1 untuk tiap ekspresi.
3. Ekspresi skor tertinggi dipetakan ke label Indonesia + emoji + warna, lalu ditampilkan.

## 🗂️ Struktur
```
mood-mirror/
├── index.html   # tampilan + elemen video/canvas
├── style.css    # gaya UI
├── app.js       # logika deteksi mood, bar, histori, confetti
└── README.md
```

## 🎤 Ide untuk Presentasi ke Atasan
- **Seru/lucu:** emoji real-time + confetti bikin demo hidup dan mudah menarik perhatian.
- **Bermanfaat:** framing sebagai *tools cek kondisi/mood tim* — misal check-in mood sebelum mulai shift, atau data sederhana untuk memantau suasana hati karyawan.
- **Teknis:** menunjukkan konsep *image classification* & *machine learning di browser* tanpa perlu training model dari nol maupun backend.

## 🔧 Ide Pengembangan Lanjutan
- Export histori mood ke CSV / Google Sheets.
- Grafik tren mood mingguan (pakai Chart.js).
- Mode "Mood Challenge": tampilkan emoji target, user harus menirukan ekspresinya untuk dapat skor.
