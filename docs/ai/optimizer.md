# Optimizer

Mencari halaman yang lambat bagi pengunjung sungguhan dan meminta model menyarankan perbaikan. Saran adalah teks untuk developer; optimizer tidak mengubah kode, konfigurasi, atau data.

1. Operator menekan **Cari halaman lambat** di `/devtools/ai-tuning` (`POST /api/devtools/recommendations`).
2. `loadRoutePerformance()` ([`lib/monitoring/performance.ts`](../../lib/monitoring/performance.ts)) membaca p95 LCP, INP, dan FCP per rute selama 7 hari dari PostHog. Sumbernya peristiwa `web_vital` dari `lib/rum.ts`.
3. `collectRecommendations()` ([`lib/ai/optimizer.ts`](../../lib/ai/optimizer.ts)) mengirim angka itu ke model. Rute yang tidak ada di data atau yang masih punya saran terbuka dibuang.
4. Keyakinan model digeser paling banyak 10 poin oleh hasil terukur sebelumnya di rute yang sama.
5. [Kebijakan](./governance.md#kebijakan) menilai saran, lalu saran disimpan sebagai `PENDING`.
6. Operator menandainya **selesai** setelah perubahannya tayang, atau mengabaikannya (`PATCH /api/devtools/recommendations/[id]`). Setelah selesai, [Learning](./learning.md) mengukur dampaknya.

Tanpa PostHog, tanpa kunci AI, atau jika salah satunya gagal, tidak ada saran yang disimpan dan halaman menyebutkan penyebabnya. Tidak ada saran cadangan.

Daftarnya dapat disaring dan diunduh sebagai Excel atau CSV (`GET /api/devtools/recommendations/export`).

Optimizer juga menyelesaikan [eksperimen](./experiments.md) yang pemenangnya jelas.
