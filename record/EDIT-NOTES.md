# StockPilot demo video — edit notes (status 2026-12-11 ~23:50 WIB)

## Status: VISUAL SIAP, VOICEOVER TERTAHAN (butuh approval user)
Video visual selesai direkam dan diaudit. Voiceover Inggris (TTS Aria, 6 segmen)
GAGAL dibuat: edge-tts timeout lewat proxy, dan runtime menandai aksi itu
butuh approval user yang tidak terjawab (userConfirmation timed out).
JANGAN ulangi percobaan TTS sebelum user memberi go-ahead.
Yang tertinggal bila approval didapat: jalankan make_tts.py, ukur durasi tiap
segmen, mux ke video bisu dengan adelay sesuai tabel di bawah, export final.

## File visual (sudah jadi)
- `record/stockpilot-silent.mp4` — 106,04 detik, 1280x720, 25 fps, H.264,
  tanpa audio. Target final: `../stockpilot-demo.mp4` (path yang sama,
  H.264 + AAC, 1:30-2:30 terpenuhi).
- `record/frames/` — 696 frame JPG + manifest.json (timestamp per frame).
- `record/record-stockpilot2.mjs` — skrip rekam (screenshot loop, CDP-free).
- `record/cg-markets.json` — data CoinGecko asli yang tampil di video.

## Harga live yang tampil (CoinGecko asli, fetch curl 2026-12-11 16:26:52 UTC)
- NVDAx $127.12 (-0.51%), TSLAx $346.59 (-1.58%), AAPLX $341.36 (-1.66%),
  MSTRx $62.05 (-4.62%), SPYx $709.42 (-0.33%).
- Disajikan ke app via Playwright route interception atas
  api.coingecko.com (Chrome VM tidak punya internet langsung).
- Status feed di video: "Live feed: CoinGecko connected".

## Alur yang terekam (semua terverifikasi dari state log skrip rekam)
1. 0-12 dtk: dashboard, 5 harga live, klik kartu TSLAx (chart ikut Tesla).
2. 12-28 dtk: portfolio $10.000 virtual USDC.
3. ~31 dtk: rule DCA weekly TSLAx $100 dibuat ("Weekly TSLA DCA").
4. ~36-38 dtk: Simulate tick -> BUY 0.288525 TSLAx @ $346.59 = $100.00
   (mode "DCA tick"), USDC jadi $9.900. Histori baris 1 tampil.
5. ~52 dtk: Sim buy $100 NVDAx -> BUY 0.786658 NVDAx @ $127.12 = $100.00
   (mode "Manual"), USDC $9.800. Histori baris 2 tampil.
6. ~58 dtk: rule stop-loss NVDAx 8% dibuat ("NVDA stop-loss 8%",
   entry $127.12 = avg cost live).
7. ~66-68 dtk: Demo trigger rule stop-loss -> SELL 0.786658 NVDAx @ $127.12
   = $100.00 (mode "Demo trigger"), USDC kembali $9.900. Histori baris 3.
8. ~72-94 dtk: histori 3 eksekusi + portfolio (USDC $9.900, posisi TSLAx
   $100.00, total $10.000,00, P&L +$0.00).
9. ~94-106 dtk: ringkasan rule (DCA Active, stop-loss Triggered) + dashboard.
- Kursor: lingkaran merah mengikuti mouse, membesar saat klik (injeksi JS).

## Perbaikan bug app (1 baris, supaya alur demo README jalan)
- `../app.js`: `recordHistory({ name: "Manual sim buy" }, ...)` -> tambah
  `token: id`. Sebelumnya Sim buy $100 melempar PAGEERROR
  (tokenById(undefined).symbol), eksekusi jalan tapi tidak tercatat di
  histori dan tidak ada toast/feedback visual. Setelah fix, 3/3 eksekusi
  tercatat. Rekaman v1 (record-stockpilot.mjs) gagal di titik ini; v2 bersih.

## Jebakan timing yang sudah diatasi (v2)
- Auto-evaluasi 30 detikan app sempat mengeksekusi DCA sebelum tombol
  Simulate tick ditekan (v1). V2 menunggu refresh otomatis pertama
  (dihitung dari request CoinGecko yang di-intercept) sebelum membuat rule
  DCA, jadi eksekusi pertama benar-benar dari klik Simulate tick.

## Voiceover (siap, tinggal generate + mux bila approval didapat)
- Skrip: `record/make_tts.py` (edge-tts, suara en-US-AriaNeural).
- Teks 6 segmen ada di make_tts.py (segA-segF); semua angka cocok dengan
  layar: TSLAx $346.59 / 0.288525, NVDAx $127.12 / 0.786658, $100.00,
  USDC $9.900, total $10.000.
- Perkiraan penempatan (sesuaikan dari durasi hasil ukur ffprobe):
  segA ~0 dtk, segB ~14 dtk, segC ~28 dtk, segD ~50 dtk, segE ~66 dtk,
  segF ~78 dtk. Mux: ffmpeg adelay per segmen + amix + apad ke 106,04 dtk,
  AAC 48 kHz stereo, lalu mux dengan stockpilot-silent.mp4 ke
  ../stockpilot-demo.mp4.
- Audit sebelum selesai: cek transkrip vs visual per segmen, cek tidak ada
  bar hitam (frame sudah 1280x720 penuh), cek semua langkah ada.

## Server lokal
- `python3 -m http.server 8123` di folder app, dipakai saat rekam; matikan
  bila sudah tidak dipakai: `pkill -f "http.server 8123"`.
