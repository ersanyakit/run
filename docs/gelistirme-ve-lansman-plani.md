# PEPPER Farm geliştirme ve lansman planı

> Arşiv taslağı. Geçerli kurallar [kalıcı dünya incelemesinde](chiliz-kalici-dunya.md) yer alıyor. Takvim ve veritabanına bağlı oyun tasarımı yürürlükten kaldırıldı.

**19 Aralık 2026** · [Araştırma dizini](README.md)

İlk karar, oyuncuların ücretsiz bir tarla açıp ilk hasattan sonra geri dönüp dönmediğini görmek. Cüzdan, DeFi ve kozmetik satışı bu ilk deneyin koşulu olmamalı. Yedi günlük ana havuz örneklemi, DEX hacminin birkaç göndericide yoğunlaşabildiğini gösteriyor. Dağıtım ve ürün geliştirme bütçesini swap sayısı veya token fiyatı üzerine kurma. [PEPPER zincir verisi](pepper-piyasa-ve-zincir-verisi.md).

## Geliştirme sırası

Takvim, bir ürün sorumlusu, harita/frontend ve backend sorumlularının paralel çalışabildiği bir pilot için **12 haftalık tahmin**. Güvenlik, lisans ve pazar onayları koşullu. Her aşamada önce ilgili kabul ölçütü karşılanır.

| Hafta | Öncelik ve teslimat | Sorumlu | Kabul ölçütü |
| --- | --- | --- | --- |
| 1–2 | 3B biber ölçeğini ve görünürlüğünü sabitle. Tam il sınırı seçimi, parsel durumları ve mobil alt sayfayı doğrula. İlk hasat öğreticisi, olay ölçümü ve özellik anahtarları. | Harita/frontend + ürün | Ücretsiz başlayabilen, hasat yapabilen demoda ilk tarla akışı. En az iki farklı il geometrisinde il ve parsel alanı ayrı gösterilir. Aşağıdaki mobil bütçe test edilir. |
| 2–4 | Sunucuda parsel, ekim, zaman ve hasat. Misafir profili, oturum kurtarma, sezona bağlı envanter. Uygulama verisi ve demo alanı ayrılır. | Backend + frontend | Çift harcama, çift hasat ve aynı parseli iki kişinin alması testlerinde tek sonuç oluşur. Cihaz değişimiyle aynı hesap ve ilerleme geri yüklenir. |
| 4–8 | Ücretsiz dört haftalık **İller Hasat Ligi**. 150–300 davetliyle iki veya üç il, ilk hafta hasat hedefi, ikinci hafta ortak görev, üçüncü hafta oylama ve son hafta sergi. Başlangıç grubunda erken başlayan en az 100 oyuncu ile D30 ölçümünü mümkün kıl. | Ürün + topluluk + veri | Oyuncu kohortları, performans ve geri dönüş sayıları kayıtlı. Son katılımcının D30’u henüz dolmadıysa bu grup D30 paydasına girmez. |
| 5–8 | Paralel Spicy cüzdan testi, cüzdan kapalı oyun akışı, tek kozmetik tasarımı, pazar ve marka ön incelemesi. | Zincir/backend + güvenlik + hukuk | Testnet sözleşmesi, kesinleşme/yeniden deneme matrisi ve hatalı işlem desteği çalışır. Varlık ve sözleşme adresleri doğrulanır. |
| 9–12 | Ücretsiz sezon verisine göre iyileştirme. Uygunluk, güvenlik ve ürün ölçüleri karşılanırsa tek SKU ile küçük mainnet pilotu. | Ürün + güvenlik + operasyon | Açık bir destek kanalı, günlük mutabakat ve durdurma yetkisi test edilmiş. Uygun pazar onayı yoksa ücretsiz sezon ve cüzdan testleri üzerinden ilerlenir. |

### İlk teknik sprint

- **Harita durumu.** Seçilen il için tüm poligonlar yüklenir. Boş parsel, büyüyen tarla, hasada hazır tarla ve komşu tarla için dört durum aynı panel modelinden türetilir. iOS Safari ve Android Chrome’da seçim, alt sayfa, güvenli ekran alanı ve geri hareketi kontrol edilir.
- **3B regresyon.** Aynı biber türü ve büyüme evresi için ölçek, toprak temas noktası ve kamera mesafesi testleri. Yakın görünümde 3B biberler her parselde görünür. Uzak görünümde render bütçesi dolduğunda kümeler ve hasat durumu okunur. Gerçek cihazda 50 görünür parsel ve kalabalık il merkezi senaryoları ölçülür.
- **Oyun olayları.** `region_selected`, `plot_claimed`, `crop_planted`, `harvest_completed`, `team_task_completed`, `share_card_opened`. Cüzdan ve sipariş olayları, açık izinli ayrı akış başladığında eklenir. İstemci tıklaması ile sunucunun başarılı kaydı farklı olaylardır. Tutundurmada doğrulanmış oyun olayı kullanılır.
- **Ürün metni.** İlk ücretsiz ekim ve hasat bir dakika içinde anlaşılır. “Stake”, “buyback”, gerçek portföy ve satın alma izlenimi veren bakiye, ücretsiz sezon ekranından çıkar. Seçilen il ile parsel büyüklüğü ayrı tutulur. [Mimari ve kod değerlendirmesi](pepper-farm-mimarisi.md).

## Lansman ve topluluk deneyleri

| Deney | Tasarım | Karar verdiren sonuç |
| --- | --- | --- |
| **PEPPER topluluğu ve normal oyuncular** | Farm, iki katılımcı grubuna aynı ücretsiz başlangıcı sunar. Geldikleri davet kanalı kayıtlıdır. Kampanyada alım-satım çağrısı, token ödülü veya yatırımla açılan görev yok. | Hangi kitlede D7, ilk hasat ve davetten gelen gerçek ikinci oyuncu daha yüksek? Buna göre organik duyuru ve onboarding sırası. |
| **Bölge rekabeti** | İki benzer grup. Birine il ortak hedefi ve paylaşım kartı ver, diğerinde aynı tarla döngüsü ve kişisel hedef. İlk gün hasat süresi aynı. | Takım katılımlı grupta D7 ve haftalık görev dönüşü artıyor mu? Artış yanında ilk hasat oranı düşüyorsa paneli sadeleştir. |
| **Sezon oylaması** | İkinci hafta oyuncular üç biber temasından birini seçer. Seçilen tema sonraki hafta haritada görünür. Sonuç ve katılım açıkça yayımlanır. | Oy kullanan oyuncuların dönüşü veya içerik paylaşımı artıyor mu? Oylamaya katılmayanlarla farkı nedensellik iddiası olmadan raporla. |
| **Arzulanan kozmetik** | Ücretsiz pilotta seçenekleri görselleştir ve gösterimleri rastgeleleştir. Satış yapmadan “görünümü isterim” ilgisini ve seçilen temayı ölç. Ardından uygun pazarda tek sabit fiyatlı SKU’yu ayrı küçük kohortta yayınla. | İlgi, gerçek satın alma ve sonraki yedi günde görünümü kullanma arasındaki kayıp. Kullanılmayan kozmetik için katalog genişletme yok. |
| **Partner dağıtımı** | Önce PEPPER topluluğu, sonra Greenhouse ve ayrı bir Socios/yerel taraftar pilotu. İzinli spor markası veya logo yalnızca yazılı ön koşul tamamlandıysa kullanılır. | Partner başına ilk hasat, D7 ve destek maliyeti. Trafik ile gerçek oyuncu dönüşü birlikte ölçülür. [Greenhouse](https://docs.chiliz.com/learn/about-chiliz-chain/chiliz-greenhouse), [Fan Token Network](https://www.chiliz.com/fan-token-network/) |

Sezon takvimi, haftalık hasat şenliği, bölge hedefindeki değişim ve oyuncu vitrinleri etrafında duyurulur. Lider tablosu değişiminde kullanıcı seçtiği takma adla görünür. Paylaşım kartı maç skoru gibi net bir oyun sonucu gösterir. Ücretli yayın veya içerik üreticisi iş birliği etiketlenir. Topluluğa “30 bölgede 642 doğrulanmış hasat” gibi sayılar, yalnızca ölçülüp yayımlanma kapsamı belirlendikten sonra duyurulur. Piyasa hacmi veya fiyat grafiği sezon başarısı olarak pazarlanmaz. [MiCA Madde 91](https://eur-lex.europa.eu/eli/reg/2023/1114/oj/eng).

**DAO ve Greenhouse pilot teklifi.** İstenen katkı, bir topluluk test duyurusu, bir temas kişisi, ilk haftalık tema için geri bildirim ve pilot sonuçlarının ortak değerlendirilmesi. Ürün ekibi bir oynanabilir demo, iki dilde tanıtım, 28 günlük sezon planı ve haftalık anonim ölçüm tablosu sunar. Finansman konuşulursa ödemeler oynanabilir sürüm, pilot katılımı ve sezon ölçümüyle ilişkilendirilir. Dört haftalık pilot raporu iki tarafa da gönderilebilecek veri kapsamıyla hazırlanır. Ortak duyuru için karşılıklı onay alınır.

## Önerilen ölçüm ve geçiş eşikleri

Eşikler Farm için ilk pilot varsayımlarıdır. Analize başlamadan sabitle, her oranın pay ve paydasını göster. D1, D7, D30, ilk hasat tarihi UTC olan kullanıcılar arasında belirtilen gün yeniden en az bir gerçek oyun eylemi yapanların oranı. Bildirim, sayfa ziyareti veya yalnızca cüzdan bağlantısı geri dönüş sayılmaz. Elde tutma oranının yanında mümkünse %95 güven aralığını yayımla. Küçük gruplarda gözlem yön gösterir, deneyin etkisini tek başına ispatlamaz.

| Ölçü | İlk geçiş hedefi | Ölçüm ve karar |
| --- | ---: | --- |
| Aktivasyon | ≥ %60 | İlk kez oyunu açan uygun misafirlerden ilk oturumda başarılı hasada ulaşanlar. En az 150 davetli oyuncu, mobil ve masaüstü oranları ayrı. Altında kalırsa ilk parsel seçimi ve öğretici kısaltılır. |
| D1, D7, D30 | ≥ %30 / %18 / %8 | İlk hasat kohortu. D30 için 30 günü doldurmuş en az 100 oyuncu. Altında kalırsa yeni sezon görevleri ve takım döngüsü revize edilir. Mainnet kozmetik büyütülmez. |
| Mobil etkileşim | p95 panel geri bildirimi ≤ 250 ms ve ilk etkileşim ≤ 3,5 sn | Orta seviye Android ve iOS Safari, 4G senaryosu. Soğuk ve sıcak açılış ayrı ölçülür. En az 30 örnek/cihaz. |
| 3B harita | p95 kare süresi ≤ 33 ms | 50 görünür parsel, 20 sn pan ve zoom, Materyal/worker hazırlığı dahil cihaz kaydı. Alt kalite modunda hasat ve parsel seçimi hâlâ çalışmalı. |
| Oyun tutarlılığı | 0 çift hasat, 0 çift parsel | Normal ve eşzamanlı istek testleri. Başarısız komutun aynı oyuncu için güvenli yeniden çağrılması doğrulanır. |
| Kozmetiğe ilgi / ödeme | ≥ %15 ilgi, izinli mainnet örneğinde ≥ %5 gönüllü satın alma | İlgi, teklifi gören ücretsiz pilot kullanıcıları. Ödeme, en az 100 uygun aktif kullanıcıya gösterilen gerçek teklif. Ürün puanı veya ücretsiz erişimi etkilemez. Rapor ödeme yapan kişi adedini de içerir. |
| Teslimat ve mutabakat | ≥ %98 otomatik teslim, 0 açıklanamayan fark | Ürün, kesinleşmiş işlemlerde kesinleşme sonrasındaki 2 dakika içinde açılır. Küçük pilotta ayrıca her başarılı transferi tek tek mutabakat et. Başarısız cüzdan imzalarını ayrı ölç. |
| Ekonomi | Pozitif kaynak kullanımı ve karşılanmış işletme gideri | Brüt PEPPER kullanımı, iade, hazine dışına giden PEPPER, tekil kullanıcı ve ilk 5 ödeyenin payı. Birinci kullanıcı veya küçük bir grup hacmi domine ediyorsa yayılımı tekrar test et. |

**Kullanım göstergeleri.** Aylık uygun aktif oyuncu, ücretliye ilk dönüşüm, en az iki farklı gün oyun oynayan ödeyen, SKU kullanım oranı, davetle gelen ilk hasat, ücretli partner edinim maliyeti, cüzdan bağlantısında bırakma, iade sayısı ve başarılı ödeme başına destek maliyeti. PEPPER kullanım panosu brüt checkout tutarını, iade ve yeniden dağıtımları, elde kalan PEPPER’ı ve tekil ödeyenleri günlük kesinleşmiş zincir kayıtlarından üretir. Hazine dışına çıkan tutarı hangi amaçla çıktığıyla gösterir. PEPPER fiyatı ve DEX hacmi risk izleme verisidir.

## Durma koşulları ve sahiplik

| Durum | Karar |
| --- | --- |
| Ücretsiz oyuncular ilk hasadı tamamlamıyor veya D7 zayıf | Ücretli katmanı büyütme. Kısa öğretici, tarla görünürlüğü ve ilk hafta ortak hedefi üzerinde bir sonraki deneyi çalıştır. |
| Bir oyuncu farklı cihazlarda hak kazanıyor, aynı parsel iki hesaba ait veya haritada aynı noktada hayalet tarla oluşuyor | Yeni parsel alma ve ilgili bölge yarışmasını dondur. DB olayları ve harita imleçlerini uzlaştır. Mevcut hasat uygunluğunu sunucu kayıtlarından doğrula. |
| Ödeme ve ürün hakkı arasında fark, hatalı adres, çift ödeme, reorg veya RPC anlaşmazlığı | Yeni checkout’u durdur. Log, makbuz ve sipariş kayıtlarını karşılaştır. Destek ve ücretsiz oyun çalışmaya devam eder. |
| Regülasyon incelemesi veya marka izni bekleniyor | Pilot ücretsiz tarla döngüsü ve özgün görsellerle ilerler. İlgili checkout veya marka işlevi onaydan sonra değerlendirilir. [TCMB yönetmeliği](https://mevzuat.adalet.gov.tr/mevzuat/104645) |
| PEPPER likiditesi yarıya iniyor, büyük çıkış oluyor veya gelir sıfırlanıyor | Oyun faaliyetini önceden bütçelenmiş ücretsiz modda sürdür. Yeni ücretli teklifleri ve hazine riskini incele. Skor veya ürün haklarını piyasa verisine göre değiştirme. [Pazar ölçümü](pepper-piyasa-ve-zincir-verisi.md) |
| Tek ödeyenin hacmi yüksek, yeni ödeyen ve ikinci hafta görünüm kullanımı düşük | İlave arz ve ücretli erişim açmadan daha küçük teklif gruplarıyla test et. Brüt PEPPER kullanımının yanında kişi sayısı ve kullanım oranını yayımla. |

İlk sprintte harita ve oyun testleri başlar. İlk pilotun çıktısı, yatırımcı kitlesinin varsayılan ilgisi yerine kimlerin oynadığını ve hangi ürün için geri geldiğini gösteren bir kohort raporu olmalı. Bu sonuçlar ile kanonik PEPPER’a açılacak kullanım biçimi, partner görüşmesi ve ikinci sezon bütçesi belirlenir.
