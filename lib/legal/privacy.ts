import type { LegalDocument } from "./document";

/** Describes what the code does: SECURITY.md, prisma/schema.prisma and docs/INTEGRATIONS.md. */
export const PRIVACY_POLICY: LegalDocument = {
  en: {
    title: "Privacy policy",
    summary: "What InvoSmart stores, why, who else receives it and what you can ask us to do with it.",
    sections: [
      {
        id: "who-we-are",
        title: "Who is responsible",
        body: [
          "InvoSmart is run by {company}, {address}. Write to {email} with any question about personal data.",
          "For your own account data we decide how it is used, which makes us the data controller (pengendali data pribadi). For the data about your clients that you enter, you decide, and we process it on your behalf as a data processor (prosesor data pribadi).",
        ],
      },
      {
        id: "what-we-store",
        title: "What we store",
        body: [
          [
            "Account: name, email address, password (stored only as a bcrypt hash), and your language and theme. If you sign in with Google we receive your name, your email address and whether Google verified it.",
            "Workspace: business name, logo, address, tax ID, contact details, time zone, currency, tax rates, members and their roles, and email addresses you invite.",
            "Clients you add: name, company, email address, phone number, address, tax ID and notes.",
            "Documents: invoices, quotes, credit notes, payments, receipts, expenses and their history.",
            "Payments made online: amount, currency, status, reference numbers and the notification the payment provider sends us. That notification can contain the payer's name, email address, bank and a masked card number. We never receive a full card number.",
            "Security records: sign-ins, sign-outs and changes, with the user, the email address used to sign in, the time and the IP address.",
          ],
        ],
      },
      {
        id: "why",
        title: "Why we use it",
        body: [
          [
            "To provide the service you signed up for: creating, sending and tracking documents and payments.",
            "To keep accounts and data secure, and to find and fix errors.",
            "To meet legal obligations that apply to us.",
          ],
          "We do not sell personal data and do not use it for advertising.",
        ],
      },
      {
        id: "who-receives-it",
        title: "Who else receives data",
        body: [
          "We use other companies to run parts of the service. Each one receives only what its task needs, and only when that feature is used.",
          [
            "[Hosting and database provider]: runs the application and stores its database.",
            "Midtrans and Stripe, when a client pays online: invoice number, item descriptions, amount, currency and, for Midtrans, the client's name. The payer enters payment details on the provider's own page.",
            "Resend, when you send an invoice or a reminder: the recipient's address and the content of the email.",
            "Google, when you choose to sign in with Google.",
            "Google Gemini or an OpenAI-compatible provider, when you use an AI feature: the text or photo you submit for the business summary, totals with the names of your largest clients, and for the assistant, your questions with the records needed to answer them.",
            "Slack, when a workspace connects it: invoice number, client name and amount of a reminder.",
            "Upstash, when customers use the API: request counters and, for up to 24 hours, the answer to a request so that a repeat is not carried out twice.",
            "Sentry, when an error occurs: technical details of the error. Request contents, cookies and addresses are removed first.",
            "PostHog, when usage statistics are on: which features are used and how fast pages load, without names or email addresses.",
          ],
          "People in your workspace see its data according to their role. Anyone you send a link to an invoice or receipt can open it.",
        ],
      },
      {
        id: "outside-indonesia",
        title: "Data outside Indonesia",
        body: [
          "Some of these companies store or process data outside Indonesia. Law No. 27 of 2022 on Personal Data Protection (UU PDP) sets conditions for such transfers. [Countries and safeguards per provider]",
        ],
      },
      {
        id: "how-long",
        title: "How long we keep it",
        body: [
          [
            "Security records: 12 months. The IP address in them is removed after 90 days.",
            "Records of sent reminders: 12 months.",
            "Conversations with the assistant: 90 days, or until you clear them.",
            "Documents, payments and expenses: as long as the workspace is in use. After it is closed we keep issued invoices, payments, receipts and expenses locked for ten years, because Indonesian tax rules require records to be kept that long, and then erase them.",
            "Everything else in a closed workspace, and the personal details of a deleted account: erased at once.",
            "Links to an invoice in an email stop working 30 days after its due date.",
          ],
          "You can download your data, close a workspace and delete your account in the settings. Export your invoices first: you may have to keep them yourself.",
        ],
      },
      {
        id: "security",
        title: "How we protect it",
        body: [
          "Connections are encrypted. Passwords and API keys are stored as hashes, connected Slack addresses are stored encrypted, every request is checked against the workspace it belongs to, and secrets and addresses are kept out of technical logs. No system is completely secure. If a breach affects your personal data, we notify you and the authority in writing within the period the UU PDP sets.",
        ],
      },
      {
        id: "cookies",
        title: "Cookies and storage in your browser",
        body: [
          [
            "Sign-in and security cookies keep you signed in and protect forms. The service does not work without them.",
            "Two cookies remember your language and theme for a year.",
            "PostHog stores a random identifier when usage statistics are on.",
            "The installable app keeps public files such as icons for offline use. It never stores your invoices or other account data.",
          ],
          "There are no advertising cookies.",
        ],
      },
      {
        id: "your-rights",
        title: "Your rights",
        body: [
          "Under the UU PDP you can ask who uses your personal data and why, get a copy of it, have it corrected or completed, withdraw consent, object to or limit processing, and have it deleted.",
          "Write to {email}. If you are a client of a business that uses InvoSmart, contact that business first: it decides about your data and we help it to answer.",
        ],
      },
      {
        id: "changes",
        title: "Changes",
        body: ["We update this page when the service changes and show the new date at the top. We announce important changes by email or in the app before they apply."],
      },
    ],
  },
  id: {
    title: "Kebijakan privasi",
    summary: "Data apa yang disimpan InvoSmart, untuk apa, siapa lagi yang menerimanya, dan apa yang bisa Anda minta.",
    sections: [
      {
        id: "who-we-are",
        title: "Siapa yang bertanggung jawab",
        body: [
          "InvoSmart dijalankan oleh {company}, {address}. Kirim pertanyaan tentang data pribadi ke {email}.",
          "Untuk data akun Anda, kami yang menentukan penggunaannya sehingga kami adalah pengendali data pribadi. Untuk data klien yang Anda masukkan, Anda yang menentukan, dan kami memprosesnya atas nama Anda sebagai prosesor data pribadi.",
        ],
      },
      {
        id: "what-we-store",
        title: "Data yang kami simpan",
        body: [
          [
            "Akun: nama, alamat email, kata sandi (hanya disimpan sebagai hash bcrypt), serta bahasa dan tema Anda. Jika Anda masuk dengan Google, kami menerima nama, alamat email, dan status verifikasi email dari Google.",
            "Workspace: nama usaha, logo, alamat, NPWP, kontak, zona waktu, mata uang, tarif pajak, anggota beserta perannya, dan alamat email yang Anda undang.",
            "Klien yang Anda tambahkan: nama, perusahaan, alamat email, nomor telepon, alamat, NPWP, dan catatan.",
            "Dokumen: invoice, penawaran, nota kredit, pembayaran, kuitansi, pengeluaran, dan riwayatnya.",
            "Pembayaran online: jumlah, mata uang, status, nomor referensi, dan notifikasi dari penyedia pembayaran. Notifikasi itu bisa memuat nama, alamat email, bank, dan nomor kartu pembayar yang disamarkan. Kami tidak pernah menerima nomor kartu lengkap.",
            "Catatan keamanan: masuk, keluar, dan perubahan, beserta pengguna, alamat email yang dipakai untuk masuk, waktu, dan alamat IP.",
          ],
        ],
      },
      {
        id: "why",
        title: "Untuk apa kami menggunakannya",
        body: [
          [
            "Untuk menyediakan layanan yang Anda daftarkan: membuat, mengirim, serta memantau dokumen dan pembayaran.",
            "Untuk menjaga keamanan akun dan data, serta menemukan dan memperbaiki kesalahan.",
            "Untuk memenuhi kewajiban hukum yang berlaku bagi kami.",
          ],
          "Kami tidak menjual data pribadi dan tidak memakainya untuk iklan.",
        ],
      },
      {
        id: "who-receives-it",
        title: "Siapa lagi yang menerima data",
        body: [
          "Kami memakai perusahaan lain untuk menjalankan sebagian layanan. Masing-masing hanya menerima data yang diperlukan untuk tugasnya, dan hanya saat fitur itu dipakai.",
          [
            "[Penyedia hosting dan database]: menjalankan aplikasi dan menyimpan databasenya.",
            "Midtrans dan Stripe, saat klien membayar online: nomor invoice, deskripsi item, jumlah, mata uang, dan nama klien untuk Midtrans. Pembayar mengisi rincian pembayaran di halaman penyedia.",
            "Resend, saat Anda mengirim invoice atau pengingat: alamat penerima dan isi email.",
            "Google, jika Anda memilih masuk dengan Google.",
            "Google Gemini atau penyedia yang kompatibel dengan OpenAI, saat Anda memakai fitur AI: teks atau foto yang Anda kirim untuk ringkasan bisnis, angka total beserta nama klien terbesar Anda, dan untuk asisten, pertanyaan Anda beserta data yang diperlukan untuk menjawabnya.",
            "Slack, jika workspace menghubungkannya: nomor invoice, nama klien, dan jumlah pada pengingat.",
            "Upstash, saat pelanggan memakai API: penghitung permintaan dan, hingga 24 jam, jawaban atas permintaan supaya pengulangan tidak dijalankan dua kali.",
            "Sentry, saat terjadi kesalahan: rincian teknis kesalahan itu. Isi permintaan, cookie, dan alamat dihapus lebih dulu.",
            "PostHog, jika statistik penggunaan aktif: fitur yang dipakai dan kecepatan halaman, tanpa nama atau alamat email.",
          ],
          "Anggota workspace melihat data sesuai perannya. Siapa pun yang Anda kirimi tautan invoice atau kuitansi bisa membukanya.",
        ],
      },
      {
        id: "outside-indonesia",
        title: "Data di luar Indonesia",
        body: [
          "Sebagian perusahaan tersebut menyimpan atau memproses data di luar Indonesia. Undang-Undang No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP) mengatur syarat pengiriman data seperti ini. [Negara dan perlindungan untuk setiap penyedia]",
        ],
      },
      {
        id: "how-long",
        title: "Berapa lama kami menyimpannya",
        body: [
          [
            "Catatan keamanan: 12 bulan. Alamat IP di dalamnya dihapus setelah 90 hari.",
            "Catatan pengingat yang terkirim: 12 bulan.",
            "Percakapan dengan asisten: 90 hari, atau sampai Anda menghapusnya.",
            "Dokumen, pembayaran, dan pengeluaran: selama workspace dipakai. Setelah workspace ditutup, invoice yang sudah terbit, pembayaran, kuitansi, dan pengeluaran kami simpan terkunci selama sepuluh tahun, karena aturan pajak Indonesia mewajibkan catatan disimpan selama itu, lalu kami hapus.",
            "Data lain di workspace yang ditutup, dan data pribadi dari akun yang dihapus: langsung dihapus.",
            "Tautan invoice di email tidak berlaku lagi 30 hari setelah jatuh tempo.",
          ],
          "Anda bisa mengunduh data, menutup workspace, dan menghapus akun di pengaturan. Ekspor invoice Anda lebih dulu: Anda mungkin wajib menyimpannya sendiri.",
        ],
      },
      {
        id: "security",
        title: "Cara kami melindunginya",
        body: [
          "Koneksi dienkripsi. Kata sandi dan kunci API disimpan sebagai hash, alamat Slack yang terhubung disimpan terenkripsi, setiap permintaan diperiksa terhadap workspace pemiliknya, serta rahasia dan alamat tidak ditulis ke log teknis. Tidak ada sistem yang sepenuhnya aman. Jika terjadi kebocoran yang menyangkut data pribadi Anda, kami memberi tahu Anda dan lembaga terkait secara tertulis dalam jangka waktu yang ditetapkan UU PDP.",
        ],
      },
      {
        id: "cookies",
        title: "Cookie dan penyimpanan di browser",
        body: [
          [
            "Cookie masuk dan keamanan menjaga Anda tetap masuk dan melindungi formulir. Layanan tidak berjalan tanpanya.",
            "Dua cookie mengingat bahasa dan tema Anda selama satu tahun.",
            "PostHog menyimpan pengenal acak jika statistik penggunaan aktif.",
            "Aplikasi yang dipasang menyimpan berkas publik seperti ikon untuk dipakai offline. Invoice dan data akun Anda tidak pernah disimpan di sana.",
          ],
          "Tidak ada cookie iklan.",
        ],
      },
      {
        id: "your-rights",
        title: "Hak Anda",
        body: [
          "Berdasarkan UU PDP, Anda bisa menanyakan siapa yang memakai data pribadi Anda dan untuk apa, mendapatkan salinannya, meminta perbaikan atau pelengkapan, menarik persetujuan, menolak atau membatasi pemrosesan, dan meminta penghapusan.",
          "Tulis ke {email}. Jika Anda klien dari usaha yang memakai InvoSmart, hubungi usaha itu lebih dulu: usaha itu yang menentukan penggunaan data Anda dan kami membantunya menjawab.",
        ],
      },
      {
        id: "changes",
        title: "Perubahan",
        body: ["Kami memperbarui halaman ini saat layanan berubah dan menampilkan tanggal barunya di bagian atas. Perubahan penting kami umumkan lewat email atau di aplikasi sebelum berlaku."],
      },
    ],
  },
};
