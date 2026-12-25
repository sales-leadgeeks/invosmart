# RUNBOOK — Agen AI

Untuk administrator platform (`ADMIN_USER_IDS`). Cara kerja dan batasnya ada di [docs/ai/](../ai/governance.md).

## Mengaktifkan

1. Isi sakelar di server ([`.env.example`](../../.env.example), bagian "AI agents") lalu deploy ulang.
   - `ENABLE_AI_OPTIMIZER`: butuh `POSTHOG_API_KEY`, `POSTHOG_PROJECT_ID`, dan kunci Gemini atau OpenAI.
   - `ENABLE_AI_LEARNING`: butuh PostHog.
   - `ENABLE_AI_AUTONOMY`: menjalankan keduanya setiap lima menit.
2. Buka `/app/admin`. Setiap agen menunjukkan **Aktif** atau apa yang masih kurang.
3. Buka `/devtools/ai-autonomy` dan tekan **Lanjutkan**, lalu **Jalankan sekarang**.

## Pekerjaan rutin

| Pekerjaan | Di mana |
|---|---|
| Mencari halaman lambat dan memutuskan saran | `/devtools/ai-tuning` |
| Melihat dampak perubahan | `/devtools/ai-learning` |
| Memeriksa apa yang diubah agen dan membatalkannya | `/app/admin/auto-actions` |
| Menjeda semua tindakan otomatis | `/devtools/ai-autonomy`, **Jeda** |
| Melihat kecepatan halaman dan API | `/devtools/perf` |

## Pemecahan masalah

**Tidak ada rekomendasi baru.** Rute yang masih punya saran terbuka dilewati, dan model hanya menyarankan rute yang lambat (LCP di atas 2,5 detik atau INP di atas 200 ms). Periksa `/devtools/perf`: tanpa pengukuran di sana, tidak ada yang dapat disarankan.

**"PostHog tidak menjawab."** Cari baris log `Performance data could not be read`. Status 401 atau 403 berarti kunci personal salah atau tidak punya cakupan "Query Read"; 404 berarti `POSTHOG_PROJECT_ID` atau wilayah di `POSTHOG_API_HOST` salah; 429 berarti batas kueri proyek terlampaui.

**Perubahan tidak diukur.** Perlu sehari sejak ditandai selesai dan 50 pemuatan halaman sebelum dan sesudahnya. Hanya `NEXT_PUBLIC_RUM_SAMPLE_RATE` dari kunjungan yang diukur (bawaan 20%).

**Eksperimen tidak diselesaikan otomatis.** Syaratnya ada di [experiments.md](../ai/experiments.md#kapan-sebuah-varian-menang). Batas harian dihitung per hari UTC, dan eksperimen yang tindakannya pernah dibatalkan tidak diselesaikan lagi oleh agen.

**Tindakan tidak dapat dibatalkan (`AUTO_ACTION_CONFLICT`).** Datanya sudah diubah orang lain setelah tindakan itu. Ubah langsung di halaman eksperimen atau rekomendasi.

**Loop tidak berjalan.** Panggil `GET /api/cron/autonomy` dengan `Authorization: Bearer $CRON_SECRET`; arti jawabannya ada di [autonomy.md](../ai/autonomy.md#status-dan-tumpang-tindih). Putaran yang mati di tengah jalan menahan putaran berikutnya paling lama empat menit.
