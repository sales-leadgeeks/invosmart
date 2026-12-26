# Panduan Pengerjaan Proyek: InvoSmart

Instruksi untuk developer dan agen AI (Claude Code, Codex, Cursor) yang bekerja di repo ini: perintah, struktur, konvensi, dan cara memverifikasi pekerjaan. Detail arsitektur ada di [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md); indeks semua dokumen ada di [docs/README.md](./docs/README.md).

---

## 1. Ringkasan Sistem Agen AI

InvoSmart memiliki enam agen AI untuk operator platform. Semuanya **nonaktif** kecuali sakelar `ENABLE_AI_*` diisi `true`. Peristiwanya mengikuti **Multi-Agent Protocol (MAP)** dengan skema Zod di [lib/ai/protocol.ts](./lib/ai/protocol.ts) dan disimpan di PostgreSQL oleh [lib/ai/orchestrator.ts](./lib/ai/orchestrator.ts). Dokumentasi lengkap: [docs/ai/](./docs/ai/).

Aturan yang tidak boleh dilanggar ([docs/ai/governance.md](./docs/ai/governance.md), [ADR 018](./docs/adr/018-agents-opt-in-ledger-postgres.md)):

- Agen hanya memakai database lewat [lib/ai/agent-db.ts](./lib/ai/agent-db.ts), yang menolak semua tabel di luar tabel agen. Invoice, pembayaran, klien, dan data pelanggan lain tidak dapat dibaca maupun ditulis.
- Agen hanya mengubah sesuatu sendiri lewat [lib/ai/auto-actions.ts](./lib/ai/auto-actions.ts): tercatat, dapat dibatalkan, dan tidak terulang.
- Tidak ada status di memori proses dan tidak ada angka tanpa data.

| Agen | Peran | Berkas utama |
|---|---|---|
| Optimizer | Menyarankan perbaikan halaman lambat dari metrik PostHog; menyelesaikan eksperimen yang pemenangnya jelas | `lib/ai/optimizer.ts`, `lib/ai/experiments.ts` |
| Learning | Mengukur dampak rekomendasi yang sudah dikerjakan, sebelum dan sesudah | `lib/ai/learning.ts` |
| Governance | Kebijakan rute yang dilindungi, skor kepercayaan, penjelasan | `lib/ai/policy.ts`, `lib/ai/trustScore.ts`, `lib/ai/explain.ts` |
| Insight | Merangkum hasil pengukuran dengan kata-kata | `lib/ai/insightAgent.ts` |
| Recovery | Menarik perubahan yang memperlambat halaman ≥5%; memperingatkan operator saat skor turun ≥10% | `lib/ai/recoveryAgent.ts` |
| Federation | Membagikan skor kepercayaan dengan server InvoSmart lain, ditandatangani | `lib/federation/sync.ts`, `lib/federation/bus.ts` |

Urutan wewenang (`agentPriority` di `lib/ai/protocol.ts`): **Governance (90) > Recovery (85) > Optimizer (75) > Learning (60) > Insight (45) > Federation (35)**.

Loop otonom (`runScheduledTick()` di [lib/ai/loop.ts](./lib/ai/loop.ts), cron 5 menit, dimulai dijeda): ukur → tarik yang merugikan → selesaikan eksperimen → skor kepercayaan. Detail: [docs/ai/autonomy.md](./docs/ai/autonomy.md).

### Menambahkan Agen Baru
1. Tambahkan peran dan urutannya di `agentRoleSchema` dan `agentPriority`, dan skema peristiwanya di `agentEventSchema` ([lib/ai/protocol.ts](./lib/ai/protocol.ts)).
2. Beri sakelar di [lib/ai/flags.ts](./lib/ai/flags.ts) dan `.env.example`; bawaannya nonaktif.
3. Buat modulnya di `lib/ai/`. Baca dan tulis lewat `agentDb`; tabel baru hanya ditambahkan ke daftarnya jika tidak berisi data pelanggan.
4. Setiap perubahan otomatis memakai `applyAutoAction()` dengan jenis target baru di `TARGETS` dan nilai baru di enum `AutoActionType`.
5. Tampilkan di `/app/admin` (nama dan tugas di `operator.overview`), dalam kedua bahasa.
6. Tambahkan test di `test/integration/db/agents.test.ts`: tercatat, dibatalkan, tidak terulang, dan tidak menyentuh tabel lain.
7. Perbarui [docs/ai/](./docs/ai/) dan tabel di atas.

---

## 2. Verifikasi Sebelum Menyatakan Selesai

Jalankan gate yang sama dengan CI (`build-and-test` di `.github/workflows/release.yml`) sebelum commit atau sebelum menyatakan pekerjaan selesai:
```bash
npm run lint              # ESLint
npm run typecheck         # tsc --noEmit (aplikasi)
npm run typecheck:tests   # tsc untuk test/integration/db
npm run typecheck:e2e     # tsc untuk test/e2e dan playwright.config.ts
npm run test              # Unit tests (Vitest)
npm run test:coverage     # Unit + integration tests dengan ambang cakupan (vitest.coverage.config.mts)
npm run docs:env-check    # setiap process.env yang dibaca kode tercantum di .env.example
npm run docs:route-check  # setiap prefiks app/api/<nama> tercantum di indeks rute (README.md, docs/README.md, docs/API.md)
npm run docs:link-check   # setiap tautan relatif di berkas Markdown mengarah ke berkas yang ada
npm run build             # Build produksi Next.js
```

Jika menyentuh database atau alur pengguna, jalankan juga pengujian integrasi dan end-to-end (Playwright dengan PGlite in-memory dan provider stub lokal; butuh Node 26 dan `npx playwright install chromium`):
```bash
npm run test:integration   # lapisan integrasi DB (Vitest)
npm run e2e:build          # build e2e (wajib sebelum Playwright; `npm run build` biasa menghapus stamp-nya)
npm run test:e2e:smoke     # tier @smoke (gate PR)
npm run test:e2e           # tier penuh (tanpa @staging)
node scripts/e2e-coverage-check.mjs   # setiap halaman dan rute API punya skenario atau waiver
```
Arsitektur, variabel lingkungan, tier, dan cara menambah skenario: [docs/E2E_TESTING.md](./docs/E2E_TESTING.md).

---

## 3. Variabel Lingkungan

[`.env.example`](./.env.example) adalah satu-satunya referensi variabel lingkungan (termasuk flag `ENABLE_AI_*` dan `AI_SA_MAX_AUTOPUBLISH_PER_DAY`). Jangan menduplikasi daftar variabel di dokumen lain; tautkan ke `.env.example`.

---

## 4. Saat mengubah X, perbarui Y

| Jika Anda… | Perbarui |
|---|---|
| Menambah atau mengganti nama variabel lingkungan | `.env.example` (dengan komentar; `npm run docs:env-check` akan gagal jika lupa) |
| Menambah teks yang dilihat pengguna, atau kode error baru | `lib/i18n/locales/en.json` dan `id.json` (`lib/__tests__/i18n-coverage.test.ts` akan gagal jika lupa) |
| Menambah grup rute API baru | Indeks API di `README.md` dan [docs/README.md](./docs/README.md); untuk `/api/v1` juga [docs/API.md](./docs/API.md) dan `lib/openapi.ts` (`npm run docs:route-check` akan gagal jika lupa) |
| Menambah migrasi Prisma | Model data di [docs/DATABASE.md](./docs/DATABASE.md) |
| Menambah penyedia eksternal atau webhook | [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md) |
| Mengubah peran atau izin | [docs/WORKSPACE_RBAC.md](./docs/WORKSPACE_RBAC.md) |
| Mengubah autentikasi, CSRF/CSP, rahasia, atau data pribadi | [SECURITY.md](./SECURITY.md) |
| Membalik keputusan yang tercatat di ADR | ADR baru di [docs/adr/](./docs/adr/) yang men-*supersede* ADR lama |
| Mengubah alur rilis, cron, atau langkah migrasi produksi | [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) |
| Menyelesaikan fitur atau fase | [docs/ROADMAP.md](./docs/ROADMAP.md) (CHANGELOG dibuat oleh semantic-release dari pesan commit) |

---

## 5. Status Proyek

[docs/ROADMAP.md](./docs/ROADMAP.md) adalah satu-satunya pelacak status fase dan fitur. Jangan menambah checklist status di berkas ini atau berkas lain. Riwayat perencanaan lama ada di [docs/archive/](./docs/archive/).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
