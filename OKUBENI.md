# SineListem

## Dosyalar
- `index.html` — sayfa
- `app.js` — uygulama kodu
- `data.js` — başlangıç listesi ve "daha önce izlediklerim"
- `fx.js` — efektler
- `app.css` — görünüm (derlenmiş Tailwind + kendi stiller)
- `sw.js`, `manifest.json`, `icon-*` — telefona kurulum ve internetsiz çalışma
- `supabase-kurulum.sql` — bulut eşitleme kurulumu (GitHub'da durması bir şey yapmaz; Supabase'de çalıştırılır)

`tailwind.js` artık kullanılmıyor; depodan silebilirsin.

## v38 güncellemesi (bir kez)
1. Bu klasördeki dosyaları GitHub'a tek seferde yükle (eskilerin üzerine yaz), `tailwind.js`'i sil.
2. Supabase > SQL Editor: `supabase-kurulum.sql` dosyasının tamamını yapıştırıp çalıştır. Verin silinmez.
   Bu adım eski sürümleri saklamayı, kayıt sınırını ve çakışma kontrolünü açar.
   Çalıştırmazsan uygulama eskisi gibi çalışır, sadece bu üç koruma devreye girmez.

## Yapım bilgileri (IMDb puanı, süre, sezon, afiş)
1. https://www.omdbapi.com/apikey.aspx adresinden ücretsiz (FREE) anahtar al, e-postadaki onay bağlantısına tıkla.
2. Uygulama > Ayarlar > Yapım Bilgileri: anahtarı yapıştır, Kaydet.
3. "Bütün Yapımların Bilgilerini Güncelle". Son 7 günde kontrol edilenler atlanır.
Yanlış eşleşen bir yapımın IMDb linkini Düzenle > IMDb linki kutusuna yapıştırarak düzeltebilirsin.

## Benzer yapım önerileri (TMDB)
themoviedb.org → Settings → API → "API Key" (32 karakter) değerini Ayarlar > Yapım Bilgileri > TMDB kutusuna yapıştır, Kaydet.
Bir yapımın detayını açınca en altta "Listende Olmayan Benzer Yapımlar" çıkar; "+ Ekle" ile İzleyeceklerim'e eklenir.

## Eşitlemeyi güvenli kurma (ilk kurulum)
1. Supabase > SQL Editor: `supabase-kurulum.sql` dosyasının tamamını çalıştır.
2. Ana cihazda Ayarlar: proje adresi ve publishable anahtarı gir, "Yeni kod üret", kodu kopyala, "Kaydet ve Eşitle".
3. Diğer cihazlarda aynı üç bilgiyi gir.
4. Eski bir eşitleme kaydın varsa SQL dosyasının sonundaki `delete` satırıyla sil.

Adresi, anahtarları veya eşitleme kodunu hiçbir dosyaya yazma, kimseyle paylaşma.
Bir cihazı başkasına verirsen önce Ayarlar > "Anahtarları Sil".
