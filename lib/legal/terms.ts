import type { LegalDocument } from "./document";

export const TERMS_OF_SERVICE: LegalDocument = {
  en: {
    title: "Terms of service",
    summary: "The agreement between you and the company that runs InvoSmart.",
    sections: [
      {
        id: "agreement",
        title: "The agreement",
        body: [
          "InvoSmart is run by {company}, {address}. By creating an account you agree to these terms. If you do so for a business, you confirm that you may act for it.",
        ],
      },
      {
        id: "service",
        title: "What the service does",
        body: [
          "InvoSmart helps you create and send invoices and related documents, remind clients, and record payments.",
          "It does not file taxes, issue e-Faktur or give legal, tax or accounting advice. Tax rates are settings that you check and choose. You are responsible for the content of your documents and for your own tax reporting.",
        ],
      },
      {
        id: "account",
        title: "Your account and team",
        body: [
          [
            "Give correct details and keep your password and API keys secret.",
            "You are responsible for what people you invite do in your workspace. Remove members who no longer need access.",
            "Tell us at {email} as soon as you suspect that someone else has access to your account.",
          ],
        ],
      },
      {
        id: "your-data",
        title: "Your data",
        body: [
          "Your documents and client data remain yours. We use them only to provide the service, as described in the privacy policy.",
          "Only enter client data that you are allowed to use, and only send invoices and reminders to people you do business with.",
        ],
      },
      {
        id: "acceptable-use",
        title: "What is not allowed",
        body: [
          [
            "Fake or misleading invoices, unlawful goods or services, and unsolicited bulk email.",
            "Trying to reach other people's data, disturbing the service or getting around its limits.",
            "Infringing someone else's rights, such as trademarks or privacy.",
          ],
          "We can suspend an account that breaks these rules or puts others at risk. We say why, unless the law forbids it.",
        ],
      },
      {
        id: "payments",
        title: "Online payments",
        body: [
          "Online payments are carried out by Midtrans or Stripe under their own terms. {company} is not a bank and does not store card details. Fees, refunds and disputes follow the rules of the provider.",
          "[Who receives the money clients pay online, and how and when it is paid out]",
        ],
      },
      {
        id: "ai",
        title: "AI features",
        body: [
          "AI drafts and summaries can be wrong. Check them before you use them. What you submit to an AI feature is sent to the AI provider named in the privacy policy.",
        ],
      },
      {
        id: "availability",
        title: "Availability and changes",
        body: [
          "We work to keep the service running, but do not promise that it is always available or free of errors. We can change or end features and announce important changes in advance.",
          "Export your invoices regularly and keep a copy of documents you must keep by law.",
        ],
      },
      {
        id: "ending",
        title: "Ending the agreement",
        body: [
          "You can stop at any time: close a workspace or delete your account in the settings, and export your data before you do. We erase the data then, except the financial records the privacy policy names.",
        ],
      },
      {
        id: "liability",
        title: "Liability",
        body: [
          "Nothing in these terms limits liability that cannot be limited by law. Within those limits we are not liable for indirect losses such as lost profit. [Liability cap]",
        ],
      },
      {
        id: "law",
        title: "Law and disputes",
        body: ["Indonesian law applies. We first try to solve a dispute together. If that fails, it goes to [court or arbitration body and city]."],
      },
      {
        id: "changes",
        title: "Changes and contact",
        body: ["We can change these terms and show the new date at the top. We announce important changes by email or in the app before they apply. Questions: {email}."],
      },
    ],
  },
  id: {
    title: "Ketentuan layanan",
    summary: "Perjanjian antara Anda dan perusahaan yang menjalankan InvoSmart.",
    sections: [
      {
        id: "agreement",
        title: "Perjanjian ini",
        body: [
          "InvoSmart dijalankan oleh {company}, {address}. Dengan membuat akun, Anda menyetujui ketentuan ini. Jika Anda mendaftar untuk sebuah usaha, Anda menyatakan berwenang mewakilinya.",
        ],
      },
      {
        id: "service",
        title: "Apa yang dilakukan layanan ini",
        body: [
          "InvoSmart membantu Anda membuat dan mengirim invoice beserta dokumen terkait, mengingatkan klien, dan mencatat pembayaran.",
          "InvoSmart tidak melaporkan pajak, tidak menerbitkan e-Faktur, dan tidak memberi nasihat hukum, pajak, atau akuntansi. Tarif pajak adalah pengaturan yang Anda periksa dan pilih sendiri. Anda bertanggung jawab atas isi dokumen dan pelaporan pajak Anda.",
        ],
      },
      {
        id: "account",
        title: "Akun dan tim Anda",
        body: [
          [
            "Berikan data yang benar serta jaga kerahasiaan kata sandi dan kunci API Anda.",
            "Anda bertanggung jawab atas tindakan orang yang Anda undang ke workspace. Hapus anggota yang tidak lagi memerlukan akses.",
            "Segera beri tahu kami di {email} jika Anda menduga orang lain memiliki akses ke akun Anda.",
          ],
        ],
      },
      {
        id: "your-data",
        title: "Data Anda",
        body: [
          "Dokumen dan data klien tetap milik Anda. Kami memakainya hanya untuk menyediakan layanan, seperti dijelaskan dalam kebijakan privasi.",
          "Masukkan hanya data klien yang boleh Anda gunakan, dan kirim invoice serta pengingat hanya kepada orang yang berbisnis dengan Anda.",
        ],
      },
      {
        id: "acceptable-use",
        title: "Yang tidak diperbolehkan",
        body: [
          [
            "Invoice palsu atau menyesatkan, barang atau jasa yang melanggar hukum, dan email massal yang tidak diminta.",
            "Mencoba mengakses data orang lain, mengganggu layanan, atau melewati batasannya.",
            "Melanggar hak orang lain, misalnya merek dagang atau privasi.",
          ],
          "Kami dapat menangguhkan akun yang melanggar aturan ini atau membahayakan pihak lain. Kami menjelaskan alasannya, kecuali dilarang oleh hukum.",
        ],
      },
      {
        id: "payments",
        title: "Pembayaran online",
        body: [
          "Pembayaran online dijalankan oleh Midtrans atau Stripe berdasarkan ketentuan mereka sendiri. {company} bukan bank dan tidak menyimpan data kartu. Biaya, pengembalian dana, dan sengketa mengikuti aturan penyedia.",
          "[Siapa yang menerima uang yang dibayar klien secara online, serta cara dan waktu pencairannya]",
        ],
      },
      {
        id: "ai",
        title: "Fitur AI",
        body: [
          "Draf dan ringkasan dari AI bisa keliru. Periksa sebelum memakainya. Isi yang Anda kirim ke fitur AI diteruskan ke penyedia AI yang disebut dalam kebijakan privasi.",
        ],
      },
      {
        id: "availability",
        title: "Ketersediaan dan perubahan",
        body: [
          "Kami berusaha menjaga layanan tetap berjalan, tetapi tidak menjanjikan bahwa layanan selalu tersedia atau bebas kesalahan. Kami dapat mengubah atau menghentikan fitur dan mengumumkan perubahan penting lebih dulu.",
          "Ekspor invoice Anda secara berkala dan simpan salinan dokumen yang wajib Anda simpan menurut hukum.",
        ],
      },
      {
        id: "ending",
        title: "Mengakhiri perjanjian",
        body: [
          "Anda bisa berhenti kapan saja: tutup workspace atau hapus akun Anda di pengaturan, dan ekspor data Anda sebelum itu. Setelahnya kami menghapus data tersebut, kecuali catatan keuangan yang disebut dalam kebijakan privasi.",
        ],
      },
      {
        id: "liability",
        title: "Tanggung jawab",
        body: [
          "Ketentuan ini tidak membatasi tanggung jawab yang menurut hukum tidak boleh dibatasi. Dalam batas itu, kami tidak bertanggung jawab atas kerugian tidak langsung seperti kehilangan keuntungan. [Batas nilai tanggung jawab]",
        ],
      },
      {
        id: "law",
        title: "Hukum dan sengketa",
        body: ["Hukum Indonesia berlaku. Kami lebih dulu berusaha menyelesaikan sengketa bersama Anda. Jika tidak berhasil, sengketa diselesaikan melalui [pengadilan atau lembaga arbitrase dan kotanya]."],
      },
      {
        id: "changes",
        title: "Perubahan dan kontak",
        body: ["Kami dapat mengubah ketentuan ini dan menampilkan tanggal barunya di bagian atas. Perubahan penting kami umumkan lewat email atau di aplikasi sebelum berlaku. Pertanyaan: {email}."],
      },
    ],
  },
};
