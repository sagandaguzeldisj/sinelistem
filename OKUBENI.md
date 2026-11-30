# SineListem

## GitHub'a yükleme
Bu klasördeki **tüm dosyaları** deponun köküne (eski `index.html`'in olduğu yere) yükle ve eskilerin üzerine yaz.
Eski `splash-empty.png` dosyasını depodan silebilirsin.

## Eşitlemeyi güvenli kurma (bir kez)
1. Supabase paneli > SQL Editor: `supabase-kurulum.sql` dosyasının tamamını yapıştırıp çalıştır.
2. Ana cihazında (listenin en güncel olduğu) uygulamayı aç > Ayarlar: proje adresi ve publishable anahtarı gir,
   **Yeni gizli kod üret**'e bas, kodu kopyala, **Kaydet ve Eşitle**'ye bas.
3. Diğer cihazlarda aynı üç bilgiyi gir.
4. Hepsi eşitlenince SQL dosyasının sonundaki `delete` satırıyla eski kaydı sil.

Adresi, anahtarı veya kodu hiçbir dosyaya yazma.
