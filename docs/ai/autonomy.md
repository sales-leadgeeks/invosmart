# Loop otonom

Cron `/api/cron/autonomy` memanggil `runScheduledTick()` di [`lib/ai/loop.ts`](../../lib/ai/loop.ts) setiap lima menit. Satu putaran:

1. **Learning** mengukur perubahan yang sudah tayang minimal sehari ([learning.md](./learning.md)).
2. **Recovery** menarik perubahan yang memperlambat halamannya 5% atau lebih.
3. **Optimizer** menyelesaikan eksperimen yang pemenangnya jelas, paling banyak `AI_SA_MAX_AUTOPUBLISH_PER_DAY` per hari UTC ([experiments.md](./experiments.md)).
4. **Governance** menghitung skor kepercayaan dan mencatatnya. Jika skor turun sepersepuluh atau lebih sejak putaran sebelumnya, Recovery memperingatkan operator (Discord/Slack jika diatur).

Langkah 2 dan 3 adalah [tindakan otomatis](./governance.md#tindakan-otomatis): dicatat, dapat dibatalkan, dan terjadi satu kali walaupun dua cron tumpang tindih. Jika PostHog tidak menjawab, langkah 1 dilewati dan sisanya tetap berjalan.

## Mengaktifkan

1. Isi `ENABLE_AI_AUTONOMY=true` dan sakelar agen yang diinginkan.
2. Tekan **Lanjutkan** di `/devtools/ai-autonomy`. Loop selalu dimulai dalam keadaan dijeda, jadi deploy tidak pernah memulai apa pun.

**Jeda** berlaku untuk semua instance. **Jalankan sekarang** memakai jalan yang sama dengan cron. API-nya `POST /api/devtools/autonomy` dengan `{ "action": "pause" | "resume" | "run" }`, khusus administrator platform; jeda dan lanjutkan tercatat di log audit.

## Status dan tumpang tindih

Semua yang perlu diketahui putaran berikutnya ada di satu baris `AutonomyLoopState`: `paused`, `lastRunAt`, `nextRunAt`, skor kepercayaan terakhir (`lastTelemetry`), dan hasil terakhir (`lastResult`). Sebelum berjalan, sebuah putaran mengklaim baris itu (`claimedUntil`, 4 menit) dengan satu `UPDATE` bersyarat yang memeriksa lagi jeda dan waktu berikutnya.

| Jawaban cron | Arti |
|---|---|
| `{"skipped":"disabled"}` | `ENABLE_AI_AUTONOMY` bukan `true` |
| `{"skipped":"paused"}` | Belum dilanjutkan di DevTools |
| `{"skipped":"not_due"}` | Sudah berjalan kurang dari lima menit lalu; `?force=1` melewati pemeriksaan ini |
| `{"skipped":"locked"}` | Putaran lain sedang berjalan |
| `{"ran":true, ...}` | Jumlah yang diukur, ditarik, dan diselesaikan |

Pada pengembangan lokal tidak ada cron: pakai tombol **Jalankan sekarang** atau panggil rutenya dengan `CRON_SECRET`.

## Pengujian

`test/integration/db/autonomy-cron.test.ts`, `test/integration/db/agents.test.ts`, dan `test/e2e/specs/devtools/devtools.spec.ts`.
