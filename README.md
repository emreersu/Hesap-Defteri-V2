# Hesap Defteri v2

Kişisel gelir, gider ve yatırım defteri. Eski **Bütçe Defteri** uygulamasının
([Hesap-Defteri](https://github.com/emreersu/Hesap-Defteri)) geliştirilmiş, ayrı
çalışan ikinci sürümü.

Adres: https://emreersu.github.io/Hesap-Defteri-V2/

## Eski uygulamayla ilişkisi

- Eski depo ve eski uygulama hiç değiştirilmedi. Telefondaki eski uygulama aynen çalışmaya devam eder.
- İki uygulama aynı alan adında (`emreersu.github.io`) olduğu için tarayıcı deposunu paylaşır. Çakışmasınlar diye:
  - v2'nin tüm kayıtları `hd2_` ile başlayan anahtarlarda durur (eskisi `butce_` kullanır).
  - v2 eski uygulamanın kayıtlarına hiç yazmaz ve onları silmez. Yalnızca Ayarlar → **Eski Uygulamadan Kopyala** seçilirse okur.
  - v2'nin service worker'ı yalnızca `/Hesap-Defteri-V2/` klasörünü kapsar ve yalnızca `hesap-defteri-v2-` ile başlayan önbellekleri temizler.
- Verileri taşımak için: v2'de Ayarlar → **Eski Uygulamadan Kopyala**. iPhone'da ana ekrana eklenmiş uygulamalar verilerini ayrı tuttuğu için bu bulamazsa, eski uygulamada Ayarlar → Dışa Aktar ile yedek al, v2'de **Yedekten Geri Yükle** ile yükle.

## v1'e göre neler değişti

| # | Sorun (analiz) | v2'deki çözüm |
|---|---|---|
| 1 | Kur ve fiyatlar önbellekte donuyordu | Service worker dış adreslere (kur, altın, hisse) hiç karışmaz; yalnızca başarılı yanıtlar önbelleğe girer |
| 2 | Veri tek tarayıcıda, kayıt hataları sessiz | Her kayıt hatasında görünür uyarı; kalıcı depolama izni; Özet'te yedek hatırlatması; paylaş menüsüyle yedek (Drive/iCloud/e-posta); günlük otomatik kopyalar (IndexedDB, son 12) |
| 3 | Yedek yükleme doğrulamasız | Her kayıt kontrol edilir (tutar sayıya çevrilir, tarih, tür, para birimi), hatalılar listelenir; sürüm kontrolü; yüklemeden önce otomatik kopya ve "Geri al" |
| 4 | Tarih saat dilimine göre kayıyordu | Tüm tarihler yerel saatle `YYYY-AA-GG` metni olarak; ay/yıl karşılaştırmaları metinle (Türkiye dışında da doğru) |
| 5 | Kategori adları kaçışsız, `onclick` kesme işaretinde bozuluyordu | Her metin kaçışlanır; satır içi `onclick` yok, tek olay dinleyicisi; İçerik Güvenlik Politikası (CSP) |
| 6 | Kur yoksa yatırım kaydı deftere yazılmıyordu | Kur yoksa ₺ tutarı sorulur; geçmiş tarihli işlemde o günün kuru kullanılır ve kayda yazılır; istenirse kendi para biriminde yazılır |
| 7 | Silme onaysız ve geri alınamaz | Her silmede "Geri al"; yatırım silerken bağlı defter kayıtları sorulur; döviz/altın için satış akışı |
| 8 | Tekrarlayan giderler açılmayan ayları atlıyordu | Kaçan aylar da eklenir; gelir, EUR/USD, düzenleme, bitiş ayı, "ayın son günü" |
| 9 | İki farklı euro kuru | Tek kur kaynağı (canlı/elle düzeltilmiş, yoksa yedek kur); bütçe limitleri tüm para birimlerini ₺ karşılığıyla sayar |
| 10 | Ondalıklı para hesapları | Toplamlar kuruş cinsinden tam sayıyla |
| 11 | Hisse fiyatları sırayla, yazı tipleri Google'dan | Fiyatlar paralel çekilir, son güncelleme zamanı ve "eski olabilir" uyarısı; otomatik çekme kapatılabilir; yazı tipleri depoda |
| 12 | Tek dosya, test yok, `pickedYear` tanımsız | Kod `js/` altında modüllere bölündü; `tests/core.test.js` |
| 13 | Erişilebilirlik | Yakınlaştırma açık, etiketler kutulara bağlı, `aria-pressed`, ekran okuyucu metinleri, klavye ile gezinme |
| 14 | `prompt()` kutuları | Uygulamanın kendi formları, tarih seçici, hatalı girişte uyarı |
| 15 | Güncellemeler geç geliyordu | Sayfa önce ağdan gelir, dosyalar sürümlü; çevrimdışı göstergesi |
| 16 | Ziynet altın işçiliksiz | Çeyrek/yarım/tam/Ata için kuyumcu fiyatı girilebilir |
| 17 | Takvim birikimi defterden bağımsız, ay 30 gün | Birikim isteğe bağlı olarak "Tasarruf" gideri yazılır; ay hesabı takvim ayıyla |

Eklenen özellikler: hareketlerde arama ve filtre, Excel için CSV dışa aktarma, defterde USD,
taksitli gider, PIN ile uygulama kilidi, koyu tema.

## 2.3.5

- Uygulama gibi sabit ekran: iki parmakla ve çift dokunmayla yakınlaştırma kapalı; yazı alanına dokununca iPhone ekranı büyütüp kaydırmıyor (tüm alanlar en az 16px); yana kayma ve esneme yok.

## 2.3.4

- Ana ekran simgesinin adı "Hesap Defteri" oldu (önce "Hesap v2").

## 2.3.3

- Üst başlıktaki "v2" etiketi kaldırıldı.

## 2.3.2: € ve $ bakiyesi düzeltmesi

- Bugünkü kurlar artık uygulama açılınca (ve € ya da $ seçilince) alınıyor; önceden yalnızca Yatırım ekranı açılınca alındığı için bakiye "—" ya da yanlış görünebiliyordu. Kur gelince Özet kendiliğinden yenilenir.
- Eksi tutarlar −€45,00 biçiminde yazılır (€-45,00 değil); bakiye dökümünde "+ −" yerine "−".

## 2.3.1: Daha açık arka plan

- Açık temada krem/bej zemin yerine neredeyse beyaz, nötr bir zemin; kartlar beyaz. Koyu tema aynı.

## 2.3.0: Gösterim para birimi

- Ayarlar → Gösterim para birimi ya da Özet'teki ₺ € $ düğmeleriyle bütün tutarlar, grafikler, bütçeler ve toplamlar seçilen para biriminde gösterilir.
- Kayıtlar girildiği para biriminde saklanır, hiçbiri değişmez. Harcama ve gelirler kendi günlerinin kuruyla çevrilir (o günün kuru internetten bir kez alınıp saklanır; yeni kayıtlarda kayda yazılır). Bakiye, birikim, altın ve hisseler bugünkü kurla çevrilir.
- O günün kuru alınamazsa şimdilik bugünkü kur kullanılır ve Özet'te not düşülür.
- Bütçe limitleri ₺ olarak girilir, başka para biriminde bugünkü kurla gösterilir.

## 2.2.0: Sade düzen

Eski uygulamanın görünümü korunarak kullanım kolaylaştırıldı. Grafiklerin hepsi yerinde.

- Alt menü: Özet, Hareketler, ortada + (yeni kayıt), Yatırım, Ayarlar.
- Özet: tüm bakiyelerin ₺ karşılığı tek büyük rakamda; Gelir, Gider, Kalan yan yana. Uyarılar tek satırda toplanır, dokununca açılır. "Grafikler" düğmeleriyle istenen grafiğe tek dokunuşla gidilir.
- Hareketler ayrı ekranda: arama, tür düğmeleri, kategori filtresi; kayıtlar güne göre gruplu, günün toplamıyla.
- Kayıt ekleme: tutarın yanında para birimi, en sık kullanılan kategoriler düğme olarak, açıklama isteğe bağlı; tarih, ödeme yöntemi, harcama türü ve taksit tek satırda özetlenir ("Değiştir").
- Yatırım: "Genel" sekmesinde tüm varlıklar tek listede; kurlar katlanır bir kutuda; varlık ve hisse alımı alttan açılan pencerede.
- Ayarlar: üç grupta kısa liste, her satırda ayarın durumu.

## 2.1.0: Alımlarda otomatik fiyat

- Döviz, altın ve hisse alırken yalnızca ne aldığını ve ne kadar aldığını yazman yeterli. Kur, altın fiyatı ya da hisse fiyatı o anda internetten alınır ve tutar formun altında önceden gösterilir.
- Geçmiş tarihli alımlarda döviz için o günün kuru, hisse için o günün kapanış fiyatı kullanılır.
- Farklı bir fiyattan aldıysan "Farklı bir fiyattan aldım" bölümünden kendi tutarını girebilirsin.
- Fiyat alınamazsa (bağlantı yok, sembol yanlış, fon) eklerken sorulur.
- Hisse fiyatı için birden fazla aracı servis sırayla denenir.

## Geliştirme

Derleme adımı yok; dosyalar olduğu gibi yayınlanır.

```
node tests/core.test.js
TZ=America/New_York node tests/core.test.js
```

Yeni sürüm yayınlarken `service-worker.js` içindeki `VERSION`, `index.html` içindeki `?v=` değerleri
ve `js/app.js` içindeki `APP_VERSION` birlikte artırılmalı.
