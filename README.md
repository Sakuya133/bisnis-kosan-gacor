# Struktur dan Fungsi File

## 1. `player.js`
Mengatur fungsi-fungsi yang berkaitan dengan pemain (*player*), meliputi:
- Mengatur kontrol pemain menggunakan keyboard dan mouse.
- Mengatur pergerakan dan posisi pemain.
- Mengatur camera, termasuk mode first-person dan third-person.
- Mengatur animasi karakter.
- Mengatur interaksi pemain dengan lingkungan permainan.

## 2. `sceneSetup.js`
Mengatur konfigurasi awal scene setelah proses loading, meliputi:
- Membuat dan mengatur scene.
- Mengatur camera dan perspektif tampilan.
- Mengatur pencahayaan (*lighting*).
- Mengatur renderer untuk menampilkan objek 3D ke layar.
- Mengatur background dan fog.

## 3. `physics.js`
Mengatur logika fisika dalam permainan, meliputi:
- Mengatur gravitasi dan pergerakan objek.
- Mengatur collision atau tabrakan antarobjek.
- Mengatur sistem fisika pemain dan bola.
- Mengatur Octree untuk mendeteksi tabrakan dengan lingkungan permainan.
- Memperbarui posisi dan kecepatan objek berdasarkan simulasi fisika.

## 4. `loader.js`
Mengatur proses loading aset permainan, meliputi:
- Memuat model 3D dari file GLB.
- Memasukkan model ke dalam scene.
- Mengatur aset yang digunakan dalam permainan.
- Membuat Octree berdasarkan model lingkungan untuk kebutuhan collision.
- Mengatur konfigurasi visibilitas objek dalam permainan.

---
