# Agen dan peristiwanya

Enam agen berbagi satu catatan peristiwa di PostgreSQL. Tidak ada proses yang berjalan terus dan tidak ada status di memori, sehingga semua instance melihat hal yang sama dan restart tidak menghilangkan apa pun.

| Agen | Sakelar (`.env.example`) | Butuh | Berkas |
|---|---|---|---|
| Optimizer | `ENABLE_AI_OPTIMIZER` | PostHog dan kunci AI untuk rekomendasi; tidak ada untuk eksperimen | `lib/ai/optimizer.ts`, `lib/ai/experiments.ts` |
| Governance | ikut Optimizer | – | `lib/ai/policy.ts`, `lib/ai/trustScore.ts` |
| Learning | `ENABLE_AI_LEARNING` | PostHog | `lib/ai/learning.ts` |
| Recovery | ikut Learning | – | `lib/ai/recoveryAgent.ts` |
| Insight | ikut Learning | Kunci AI | `lib/ai/insightAgent.ts` |
| Federation | `ENABLE_AI_FEDERATION` | Token dan kunci tanda tangan | `lib/federation/` |

Semua sakelar **nonaktif** kecuali diisi `true`. [Loop otonom](./autonomy.md) punya sakelarnya sendiri, `ENABLE_AI_AUTONOMY`, dan selalu dimulai dalam keadaan dijeda.

## Protokol MAP

[`lib/ai/protocol.ts`](../../lib/ai/protocol.ts) mendefinisikan setiap peristiwa dengan skema Zod: jenis, agen pengirim, `traceId`, dan isi. `dispatchEvent()` di [`lib/ai/orchestrator.ts`](../../lib/ai/orchestrator.ts) memeriksa lalu menyimpannya di `AgentEventLog`; `listEvents()` membacanya kembali.

| Jenis | Dari | Arti |
|---|---|---|
| `recommendation` | optimizer | Menyarankan perubahan untuk sebuah rute |
| `policy_update` | governance | Hasil kebijakan untuk saran itu |
| `evaluation` | learning | Dampak terukur |
| `recovery_action` | recovery | Perubahan ditarik, atau skor kepercayaan turun tajam |
| `insight_report` | insight | Ringkasan dengan kata-kata |
| `trust_report` | governance | Skor kepercayaan, satu per putaran loop; dihapus setelah 30 hari |
| `federation_sync` | federation | Laporan dikirim ke atau diterima dari server lain |

`traceId` menyatukan peristiwa tentang hal yang sama; untuk rekomendasi nilainya adalah id rekomendasi. Peristiwa adalah catatan untuk operator. Tidak ada agen yang bertindak karena membacanya, jadi urutan atau pengiriman ganda tidak dapat menyebabkan perubahan.

`agentPriority` disimpan bersama setiap peristiwa: Governance (90) > Recovery (85) > Optimizer (75) > Learning (60) > Insight (45) > Federation (35). Urutan ini berlaku karena susunannya: saran yang dilarang tidak dapat dikerjakan, dan penarikan oleh Recovery mengalahkan status "selesai".

## Halaman

`/app/admin` menampilkan keadaan setiap agen dan aktivitas terakhirnya. `/devtools/ai-autonomy` menampilkan peristiwa terbaru.
