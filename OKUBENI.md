# SineListem

## Dosyalar
- `index.html` — sayfa
- `app.js` — uygulama kodu
- `data.js` — eski başlangıç listesi. Artık sayfayla birlikte yüklenmez; yalnızca eski düzendeki bir listeyi yeni düzene bir kez çevirmek için gerektiğinde açılır. Depoda kalsın.
- `fx.js` — efektler
- `app.css` — görünüm (derlenmiş Tailwind + kendi stiller)
- `sw.js`, `manifest.json`, `icon-*` — telefona kurulum ve internetsiz çalışma
- `supabase-kurulum.sql` — bulut eşitleme kurulumu (GitHub'da durması bir şey yapmaz; Supabase'de çalıştırılır)

`tailwind.js` artık kullanılmıyor; depodan silebilirsin.

## v55: yeni veri düzeni (otomatik)
- Her yapım artık kendi tam kaydıyla ve kalıcı bir kimlikle saklanır. Liste kodun içinde değil, senin verinde durur.
- Bir cihazda v55 ilk açıldığında listen kendiliğinden yeni düzene çevrilir; hiçbir bilgin değişmez.
  İki cihaz aynı kimlikleri üretir, eşitleme birbirini tanır.
- Yeni biri siteyi açarsa boş listeyle başlar.
- Ayarlar > "Konu, Afiş ve Oyuncuları TMDB'den Yenile": önce rapor gösterir, "Uygula"ya basmadan bir şey değişmez.
  Yıl, ad, durum, puan, not ve tarihlere dokunmaz; önce yedek indirir; "geri al" düğmesi vardır.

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

## v56
- Oyuncu listesi bulunamayan küçük yapımlarda (TMDB/TVmaze/Wikidata'da yoksa) OMDb'deki başrol oyuncularının adları gösterilir (fotoğrafsız, baş harfli).
- Daha önce "oyuncu yok" diye önbelleğe alınmış yapımlar bir kez daha denenir.
- Oyuncu fotoğrafları: TMDB numarası kayıtlı olmayan yapımlar IMDb numarasıyla TMDB'de bulunur; fotoğrafı eksik oyuncular için TMDB'de aynı isimde tek bir oyuncu varsa onun fotoğrafı kullanılır. Eski (fotoğrafsız) önbellekler bir kez yenilenir.
- Detay penceresindeki "IMDb özeti (İngilizce)" kutusu kaldırıldı.
