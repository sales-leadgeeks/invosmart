# Tata kelola agen AI

Apa yang boleh dan tidak boleh dilakukan agen, bagaimana setiap tindakan dicatat, dan cara membatalkannya. Alasan rancangan ini ada di [ADR 018](../adr/018-agents-opt-in-ledger-postgres.md).

## Tidak ada akses ke data pelanggan

Agen hanya mempunyai satu jalan ke database: `agentDb` di [`lib/ai/agent-db.ts`](../../lib/ai/agent-db.ts). Klien ini mengenal tabel milik agen dan menolak semua yang lain, untuk membaca maupun menulis, termasuk SQL mentah. Invoice, pembayaran, nota kredit, penawaran, pengeluaran, klien, pengingat, pajak, dan penomoran tidak ada di dalamnya, begitu juga tabel baru yang belum terdaftar. Satu pengecualian: menambah baris ke `AuditLog`.

Dua test menjaga batas ini:

| Test | Gagal jika |
|---|---|
| `test/integration/db/agent-db.test.ts` | Sebuah tabel di luar daftar dapat dibaca atau ditulis, atau sebuah relasi keluar dari daftar |
| `lib/__tests__/agent-boundaries.test.ts` | Modul agen (`lib/ai`, `lib/federation`) atau rutenya mengimpor `lib/db.ts` atau layanan bisnis, langsung maupun lewat modul lain |

`test/integration/db/agents.test.ts` juga membandingkan semua tabel lain sebelum dan sesudah semua agen bertindak dan setiap tindakan dibatalkan.

## Yang ditulis setiap agen

| Agen | Yang ditulis | Jenis | Cara membatalkan |
|---|---|---|---|
| Optimizer | Rekomendasi baru (`OptimizationLog`, status `PENDING`) dan penjelasannya (`ExplanationLog`) | Saran, tidak mengubah apa pun | Operator mengabaikannya |
| Optimizer | Eksperimen diselesaikan dengan pemenang (`ContentExperiment`) | **Tindakan otomatis** `WINNER_SELECTED` | Halaman Tindakan otomatis |
| Learning | Dampak terukur sebuah rekomendasi (`deltaImpact`, `evaluatedAt`), satu kali | Hasil pengukuran | – |
| Recovery | Rekomendasi yang memperlambat halaman ditandai ditarik (`OptimizationLog`) | **Tindakan otomatis** `RECOMMENDATION_WITHDRAWN` | Halaman Tindakan otomatis |
| Governance | Keputusan kebijakan dan skor kepercayaan (`AgentEventLog`) | Catatan | – |
| Insight | Ringkasan hasil pengukuran (`AgentEventLog`) | Catatan | – |
| Federation | Laporan dari server lain (`FederationInboundEvent`) dan riwayat rata-rata (`FederationMetrics`) | Catatan | – |
| Loop | Kapan terakhir dan berikutnya berjalan (`AutonomyLoopState`) | Status | Tombol Jeda |

Rekomendasi hanyalah teks untuk developer. "Selesai" berarti seseorang sudah menerapkannya di kode; "ditarik" berarti dampaknya buruk dan perubahannya perlu dibatalkan di kode.

## Tindakan otomatis

[`lib/ai/auto-actions.ts`](../../lib/ai/auto-actions.ts) adalah satu-satunya cara agen mengubah sesuatu sendiri:

- `applyAutoAction()` mengunci datanya, meminta keputusan berdasarkan keadaan terkini, lalu menulis perubahan, baris `AiAutoAction` (agen, target, `previousState`, `newState`, `evidence`), dan baris `AuditLog` dalam satu transaksi. Tindakan yang tidak tercatat berarti tidak terjadi.
- Putaran yang tumpang tindih menemukan perubahan sudah dilakukan dan tidak mengulanginya.
- `setAutoActionStatus()` mengembalikan `previousState`, atau `newState` jika operator menerapkannya lagi. Memanggilnya dua kali tidak mengubah apa pun. Jika datanya sudah diubah setelah tindakan itu, jawabannya `409 AUTO_ACTION_CONFLICT`.
- Setelah operator membatalkan sebuah tindakan, agen tidak mengulanginya pada data yang sama.
- Baris lama tanpa `previousState` berasal dari versi yang hanya mencatat dan tidak mengubah apa pun, jadi tidak ada yang dapat dibatalkan.

Halamannya `/app/admin/auto-actions`; API-nya `PATCH /api/opt/auto-actions/[id]` dengan `{ "status": "reverted" | "applied", "reason"? }`. Keduanya hanya untuk administrator platform.

## Kebijakan

[`lib/ai/policy.ts`](../../lib/ai/policy.ts) menilai setiap rekomendasi:

| Hasil | Kapan | Akibat |
|---|---|---|
| `BLOCKED` | Rute di bawah `/auth`, `/api`, `/app/admin`, atau `/devtools` | Tidak dapat ditandai selesai; diperiksa sebelum ada yang ditulis |
| `REVIEW` | Rute di bawah `/app` (pelanggan mengelola uangnya), atau keyakinan model di bawah 70% | Operator diminta memeriksa dengan teliti |
| `ALLOWED` | Selain itu | – |

## Skor kepercayaan

[`lib/ai/trustScore.ts`](../../lib/ai/trustScore.ts) menghitung 0 sampai 100 dari rekomendasi 90 hari terakhir: 50% dikerjakan dan dipertahankan, 30% sedikit yang ditarik, 20% sedikit yang dilarang kebijakan. Selama belum ada rekomendasi yang diputuskan, skornya tidak ada (`null`), bukan 100.

## Penjelasan

`POST /api/ai/explain` dengan `{ "recommendationId" }` meminta model menjelaskan sebuah rekomendasi dan menyimpannya di `ExplanationLog`. Tanpa kunci AI atau jika model gagal, tidak ada yang disimpan dan jawabannya berisi kode galat.
