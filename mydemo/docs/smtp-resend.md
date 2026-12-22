# Email pelanggan lewat Resend (SMTP Supabase)

Keputusan pemilik (2026-12-22):
- layanan **Resend**
- pengirim **noreply@shorttail.id**
- **konfirmasi email saat daftar dinyalakan**

## Email yang dikirim

| Email | Kapan | Template |
|---|---|---|
| Konfirmasi daftar | Pelanggan daftar dengan email dan kata sandi | `email-templates/konfirmasi-daftar.html` |
| Buat kata sandi baru | Pelanggan menekan "Lupa kata sandi" | `email-templates/reset-kata-sandi.html` |

Undangan admin dan reset sandi admin **tidak** memakai email. Master Admin membuat link di halaman Admin & role lalu membagikannya sendiri. Login Google juga tidak mengirim email.

Kenapa perlu SMTP: pengirim bawaan Supabase hanya mengirim ke alamat anggota tim proyek Supabase dan dibatasi beberapa email per jam. Pelanggan sungguhan tidak menerima email "Lupa kata sandi" sampai SMTP sendiri dipasang.

## Langkah pemasangan (dikerjakan pemilik)

Rahasia (API key) hanya dimasukkan di Resend dan Supabase, jangan dikirim ke chat.

### 1. Daftarkan domain di Resend
1. Buat akun di resend.com.
2. Buka **Domains → Add Domain**. Isi `shorttail.id` dan pilih region **Tokyo (ap-northeast-1)**, yang terdekat dengan Indonesia.
3. Resend menampilkan beberapa catatan DNS, biasanya:
   - TXT `resend._domainkey` (DKIM)
   - MX `send`
   - TXT `send` (SPF)

### 2. Tambahkan catatan DNS di Vercel
DNS shorttail.id dikelola Vercel (`ns1/ns2.vercel-dns.com`).
1. Buka Vercel → **Domains** → `shorttail.id` → **DNS Records**.
2. Tambahkan setiap catatan dari Resend persis sama: Type, Name, Value, dan Priority untuk MX. Kolom Name di Vercel cukup bagian depannya, misalnya `resend._domainkey` atau `send`, tanpa `.shorttail.id`.
3. Tambahkan juga catatan DMARC supaya email tidak masuk spam di Gmail:
   - Type `TXT`, Name `_dmarc`, Value `v=DMARC1; p=none;`
4. Kembali ke Resend dan klik **Verify DNS Records**. Tunggu sampai statusnya **Verified**. Biasanya beberapa menit.

### 3. Buat API key Resend
1. Buka **API Keys → Create API Key**.
2. Beri nama `supabase-smtp`, pilih permission **Sending access**, dan domain `shorttail.id`.
3. Salin key-nya (diawali `re_`). Key ini hanya ditampilkan sekali.

### 4. Pasang SMTP di Supabase
Buka Supabase → **Authentication → Emails → SMTP Settings** → nyalakan **Enable Custom SMTP**:

| Kolom | Isi |
|---|---|
| Sender email | `noreply@shorttail.id` |
| Sender name | `ShortTail.id` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | API key dari langkah 3 |
| Minimum interval | biarkan bawaan (60 detik) |

Klik **Save**.

### 5. Template email
Buka **Authentication → Emails → Templates**.

**Confirm sign up**
- Subject: `Konfirmasi email Anda di ShortTail.id`
- Body: seluruh isi `docs/email-templates/konfirmasi-daftar.html`

**Reset password**
- Subject: `Buat kata sandi baru ShortTail.id`
- Body: seluruh isi `docs/email-templates/reset-kata-sandi.html`

Simpan tiap template. Template menyebut "berlaku 1 jam", jadi biarkan **Email OTP Expiration** di 3600 detik.

### 6. Nyalakan konfirmasi email
Buka **Authentication → Sign In / Providers → Email**, nyalakan **Confirm email**, lalu simpan.
- Akun lama tetap bisa masuk, karena sudah dianggap terkonfirmasi.
- Akun Google tidak terpengaruh.

### 7. Periksa alamat kembali
Buka **Authentication → URL Configuration**:
- Site URL: `https://www.shorttail.id/mydemo`
- Redirect URLs harus memuat `https://www.shorttail.id/mydemo/**`

Login Google sudah jalan, jadi kemungkinan besar keduanya sudah benar.

### 8. Batas kirim
Setelah SMTP sendiri dipasang, Supabase membatasi email Auth sekitar 30 per jam. Atur di **Authentication → Rate Limits** bila perlu. Paket gratis Resend: 100 email per hari, 3.000 per bulan.

## Uji setelah pemasangan

Dikerjakan pemilik, memakai email sendiri:
1. Di www.shorttail.id/mydemo, daftar akun baru dengan email kedua milik Anda. Halaman harus menampilkan "Kami mengirim tautan konfirmasi ke email Anda".
2. Coba masuk sebelum membuka email. Harus muncul "Email belum dikonfirmasi".
3. Buka email "Konfirmasi email Anda di ShortTail.id" dan tekan tombolnya. Anda harus masuk otomatis. Periksa pengirimnya `ShortTail.id <noreply@shorttail.id>` dan pastikan email tidak masuk folder spam.
4. Keluar, pilih "Lupa kata sandi", lalu isi email yang sama. Buka email "Buat kata sandi baru", tekan tombolnya, buat kata sandi baru, lalu masuk dengan kata sandi itu.

Claude bisa memeriksa dari luar bahwa konfirmasi email aktif dan catatan DNS (DKIM, SPF, DMARC) sudah terpasang.
