# Eksperimen konten

Alat operator untuk membandingkan beberapa versi teks atau waktu terbit milik platform sendiri: kalimat pembuka (`HOOK`), caption (`CAPTION`), ajakan bertindak (`CTA`), atau waktu terbit (`SCHEDULE`). Kodenya [`lib/ai/experiments.ts`](../../lib/ai/experiments.ts); halamannya `/app/admin/experiments`, khusus administrator platform.

## Alur

1. **Eksperimen baru** dengan nomor konten dan versi yang dipakai sekarang (`baseline`).
2. **Tambah varian**: ditulis sendiri, atau **Tulis dengan AI** jika kunci AI ada. Waktu terbit selalu dipilih sendiri.
3. **Masukkan hasil** per varian: tayangan, klik, konversi, dan waktu dilihat. Setiap laporan disimpan sebagai baris sendiri dan dijumlahkan saat dibaca, jadi laporan yang masuk bersamaan semuanya terhitung.
4. Pemenang dipilih oleh operator kapan saja, atau oleh Optimizer.

InvoSmart tidak menerbitkan apa pun: hasil eksperimen adalah keputusan yang dipakai di sistem lain.

## Kapan sebuah varian menang

[`lib/ai/bayesian-ab.ts`](../../lib/ai/bayesian-ab.ts) memakai model Beta-Binomial dengan prior seragam. Halaman menampilkan tingkat konversi, kisaran 95%, dan peluang menjadi yang terbaik (dapat disembunyikan dengan feature flag `bayesian_ab_overlay`).

Optimizer menyelesaikan eksperimen di dalam [loop](./autonomy.md) hanya jika:

- setiap varian punya minimal 100 tayangan,
- satu varian punya konversi dan peluang minimal 95% menjadi yang terbaik,
- batas harian `AI_SA_MAX_AUTOPUBLISH_PER_DAY` belum tercapai,
- operator belum pernah membatalkan tindakan ini untuk eksperimen tersebut.

Ini [tindakan otomatis](./governance.md#tindakan-otomatis) `WINNER_SELECTED`. Membatalkannya membuka eksperimen lagi tanpa pemenang.

## API

| Rute | Isi |
|---|---|
| `POST /api/opt/experiments` | `{ contentId, axis, content }` |
| `POST /api/opt/experiments/[id]/variants` | `{ content }`, atau `{}` untuk meminta model menulisnya |
| `POST /api/opt/variants/[id]/results` | `{ impressions, clicks, conversions, dwellMs }` |
| `POST /api/opt/experiments/[id]/winner` | `{ variantId }` |
| `PATCH /api/opt/auto-actions/[id]` | `{ status, reason? }` |

`content` mengikuti jenis eksperimen: `{ "hook": "..." }`, `{ "caption": "..." }`, `{ "cta": "..." }`, atau `{ "schedule": { "day": "monday", "hour": 9 } }`.
