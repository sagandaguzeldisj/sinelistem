# SineListem

## GitHub'a yükleme
Bu klasördeki **tüm dosyaları** deponun köküne (eski `index.html`'in olduğu yere) yükle ve eskilerin üzerine yaz.
`fx.js`, `fx.css` ve `splash-empty.png` kullanılmıyor (efektler `index.html`'in içinde); istersen depodan silebilirsin.

## Yapım bilgileri (IMDb puanı, süre, sezon, afiş)
Bilgiler yapımın IMDb numarasıyla birebir eşleşen kaynaklardan gelir: OMDb (IMDb verisi) ve TVmaze (dizi sezon/bölüm).
1. https://www.omdbapi.com/apikey.aspx adresinden ücretsiz (FREE) anahtar al, e-postadaki onay bağlantısına tıkla.
2. Uygulama > Ayarlar > Yapım Bilgileri: anahtarı yapıştır, Kaydet.
3. "Bütün Yapımların Bilgilerini Güncelle"ye bas. Bitince ne değiştiği ve kontrol etmen gerekenler listelenir.
Anahtarı da hiçbir dosyaya yazma. Yeni eklediğin yapımların bilgileri kendiliğinden dolar.

## v35 güncellemesi sonrası (bir kez)
Supabase paneli > SQL Editor: `supabase-kurulum.sql` dosyasının tamamını yapıştırıp tekrar çalıştır.
Verin silinmez. Bu adım eşitlemenin her seferinde tüm listeyi indirmesini önler.
Çalıştırmazsan da uygulama eskisi gibi çalışmaya devam eder, sadece daha çok veri harcar.

## Eşitlemeyi güvenli kurma (ilk kurulum)
1. Supabase paneli > SQL Editor: `supabase-kurulum.sql` dosyasının tamamını yapıştırıp çalıştır.
2. Ana cihazında (listenin en güncel olduğu) uygulamayı aç > Ayarlar: proje adresi ve publishable anahtarı gir,
   **Yeni gizli kod üret**'e bas, kodu kopyala, **Kaydet ve Eşitle**'ye bas.
3. Diğer cihazlarda aynı üç bilgiyi gir.
4. Hepsi eşitlenince SQL dosyasının sonundaki `delete` satırıyla eski kaydı sil.

Adresi, anahtarı veya kodu hiçbir dosyaya yazma.
