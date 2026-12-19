# PEPPER Farm ürün ve sistem mimarisi

> Arşiv taslağı. Geçerli kurallar [kalıcı dünya incelemesinde](chiliz-kalici-dunya.md) yer alıyor. Takvim ve veritabanına bağlı oyun tasarımı yürürlükten kaldırıldı.

**19 Aralık 2026** · [Araştırma dizini](README.md)

Bu belge ilk araştırmanın önerilerini kaydeder. Güncel oyun uygulamasında arsa sahipliği, satın alınan geometri, ekim, hasat ve envanter için zincir esas alınır. Uygulanan konsol ve güncel sistem sınırları [oyun tasarımında](pepper-farm-oyun-tasarimi.md#komut-konsolu-ve-sistem-sınırları) yer alır.

## Mevcut prototipte üretime taşınmayacak ekonomik varsayımlar

| Kodda görülen | Üretim kararı |
| --- | --- |
| Hesap, arsalar, bakiye ve hazine `pepper_farm_chiliz_v1` anahtarıyla tarayıcıda saklanıyor. Başlangıçta 1.500 demo CHZ, 2,5 milyon demo PEPPER ve 50 milyon demo ödül havuzu geliyor. | Çevrimdışı demo etiketi göster. Üretimde hesap, hasat ve envanteri sunucu belirlesin. Yerel kayıt üretimde token, parsel veya hak yaratamaz. [App](../src/App.tsx), [ekonomi](../src/game/economy.ts) |
| Temel getiri 24 oyun saatinde yatırılan PEPPER’ın %2,5’i. Gübre üretimi 24 oyun saati ikiye katlıyor. Hasatta %10 demo havuza dönüyor. Hızlı modda bir gerçek saniye bir oyun saati ve elle 24 saat atlama komutu var. | Stake ve yüzde getiri akışını canlı üründen çıkar. Ekim zamanı, bakım ve hasat, sunucunun sabit ürün tarifelerine göre devredilemeyen biber ve deneyim puanı üretsin. [Ekonomi](../src/game/economy.ts), [App](../src/App.tsx) |
| `advanceSimulation` bakiyeyi aynı döngüde geçici azaltıyor, bekleyen ödülleri havuzdan kalıcı olarak ayırmıyor. Tekrarlanan döngüler toplam bekleyen ödülü havuzun üstüne çıkarabilir. Hasat anında müsait miktar ödeniyor. | Üretimde mali yükümlülük oluşturmayan ürün envanteri kullan. Gelecekte fonlu bir ödül programı değerlendirilirse hak ediş rezervasyonu ile kesinleşmiş ödeme ayrı tutulur. [Ekonomi](../src/game/economy.ts) |
| Gübre ve geliştirme bedelleri yerel sayacı artırıyor. “DEX Buyback” fonu %50 geri alım, %30 likidite ve %20 operasyon olarak yerel tablolara ayırıyor. Geri alım, sabit kurdan demo havuza PEPPER yazar. | Demo ve canlı ekranları ayır. Canlı panoda sadece doğrulanmış zincir olaylarına dayalı ürün kullanımını göster. [Ekonomi](../src/game/economy.ts), [hazine ekranı](../src/components/TreasuryModal.tsx) |
| Enjekte cüzdan bağlantısı uygulamadan Spicy ağına çağrılıyor. Okunan pozitif test CHZ bakiyesi oyun bakiyesine yazılabiliyor. Mevcut satın alma ve hasat bir zincir işlemi imzalamıyor. | Cüzdan oturumunu oyun bakiyesinden ayır. Spicy sadece test dağıtımında, 88888 yalnızca gerçek sözleşme akışında. Zincir veya hesap değişince bekleyen teklif yeniden doğrulanır. [Cüzdan](../src/game/wallet.ts), [App](../src/App.tsx) |
| Bölge fiyatı, teorik kara toplamını 1 milyon CHZ’ye eşitleyen modele göre 148.940.000 m²/CHZ. Bölge dışı parseller ayrı m² fiyatı kullanıyor. 1.124.875.870.162 m² için güncel bölge formülü yaklaşık 7.552,543778 CHZ çıkarır. | Bu demo kalibrasyonu, canlı ürün geliri veya gerçek arazi değeri olarak kullanılmasın. İl seçimi ilin tamamını gösterir ve oyuncuya o ilin ortak sezonuna katılma hakkı verir. Tek hesap il sınırını kapatmaz. [Arazi fiyatı](../src/game/landPricing.ts), [arsa yerleşimi](../src/game/farmPlacement.ts) |

## Oyuncu akışı

1. Misafir telefonda bir il seçer. Tam il sınırı ve takım hedefi görünür. Doluluk ve hasat verisi haritaya parsel boyutunda gelir.
2. Uygun boş hücrede **Ücretsiz başla**, kendi yetişen tarlasında **Yetişiyor** ve tamamlanan kendi tarlasında **Hasat et** görünür. Başkasının tarlasında **Tarlayı incele** açılır. Masaüstünde sol panel ve mobilde alt sayfa aynı durumları kullanır. Seçim kapatılınca panel kapanır.
3. İlk hasat öğretici akışında ilk oturumda yapılabilir. Sonraki ürünler gerçek zamanlı bakım ve hasat penceresi kullanır. Her hasat bir tarife göre biber, deneyim puanı ve haftalık görev katkısı üretir.
4. Bölgesel hasat şenliği tüm oyuncuların katılabildiği ortak hedeftir. İlk sezon için dört haftalık prototip, iki veya üç doğrulanmış il ve kişi başı bir başlangıç parseli yeterli. Kalabalık ilin otomatik kazanmasını engellemek için katılımcı başına katkı tavanı ve minimum katılımcı sayısı kullan. Şampiyonluk skoru, limitlenmiş katkıların katılımcı başına ortalaması olabilir.
5. Oyuncu kendi hasat kartını ve takım ilerlemesini isteğe bağlı paylaşır. İzinli pazarlardaki ilk PEPPER ürünü, sezon amblemi veya tarla görünümü. Aynı görünüm hasat hızı, ödül ihtimali, özel arsa ve sezon puanı sağlamaz. Temel sezon arması oyun katkısıyla herkes için ulaşılabilir.

**Bölge seçimi ve ölçü.** `provinceId` kanonik idari sınır kimliği, `boundaryVersion` geometri sürümü. Çok parçalı il sınırını ve adaları koru. Yan panelde ilin yüzölçümü ile oyuncuya ayrılan oyun parselinin m² değerini ayrı etiketle. Sunucu parseli, kara maskesini ve il üyeliğini doğrular. m² fiyatı denenen bir demo modunda oran açıkça gösterilebilir. Ücretli pilotta önerilen tek ürün, arsa büyüklüğünden bağımsız bir kozmetik ve sürümlü sabit katalog fiyatı. Bu ürünün fiyatı demo arazi formülünden türetilmez. [Yerleşim](../src/game/farmPlacement.ts), [bölge araması](../src/game/regionSearch.ts), [yüzey ve alan hesapları](../src/game/farmFootprint.ts).

**3B ve mobil.** Mevcut MapLibre, 3B biber katmanı ve worker altyapısını koru. Yakın ölçekte tür ve büyüme evresine göre tek referans yüksekliği, toprak temas noktası ve yeniden kullanılan geometri belirle. Tür farkı tasarım ölçüsüyle gelsin. Uzak ölçekte küme veya özet göster ve ekran dışındaki bitkileri çizme. Model hazırlığı mevcut worker’da, ortak mesh ve materyal instancing ile işlensin. Sunucu olayları sadece değişen parselleri güncellesin. Hareketsiz sahnede animasyon bütçesi ve düşük donanım sınırı uygula. Alt sayfa açıkken WebGL çizimini gereksiz yeniden tetikleme. Düşük ayrıntı düzeyi seçildiğinde aktif tarla ve hasat durumu her zaman okunabilmeli. [Harita](../src/components/WorldMapView.tsx), [3B katman](../src/game/cropModelLayer.ts), [model worker](../src/game/cropModelWorker.ts), [parsel paneli](../src/components/PlotInspector.tsx), [mobil CSS](../src/index.css).

## Sistem sınırı ve veri modeli

```mermaid
flowchart LR
    Player["React, MapLibre ve mobil alt sayfa"] --> API["TypeScript oyun API'si"]
    API --> DB["PostgreSQL ve sezon olayları"]
    API --> Tiles["CDN, harita sınırları ve 3B varlıklar"]
    Player -. "İsteğe bağlı cüzdan" .-> Wallet["Kullanıcı cüzdanı"]
    Wallet --> Chain["Chiliz mainnet"]
    Chain --> Indexer["Onay ve reorg izleyen işçi"]
    Indexer --> DB
    DB --> Public["Toplulaştırılmış sezon ve kullanım panosu"]
```

Önerilen ilk dağıtım tek TypeScript backend, PostgreSQL ve zincir işçisi. MapLibre görüntüleme ve kullanıcı seçimi istemcide, uygunluk ve işlem sonucu API’de. Coğrafi uzantı ancak il sınırı, hücre doğrulama ve görünür alan sorguları gerektirdiğinde PostGIS ile açılabilir. Sezon açılış ve kapanış zamanları sunucu UTC saati üzerinden çalışır. Oyun API’si zincir servisinden bağımsız çalışır.

| Veri | Tutarlılık kuralı |
| --- | --- |
| `players`, `wallet_links` | Sunucu oyuncu ID’si, doğrulanmış cüzdan bağı, misafirden hesaba geçiş. İki cihazın aynı misafir hakkını tekrar kazanması önlenir. |
| `seasons`, `regions`, `plots` | Sürümlü kural ve sınır. `season_id, cell_id` benzersiz. Aynı oyuncunun ücretsiz başlangıç hakkı aynı sezonda bir kez. Bölgeye ait parseller ve puan il seviyesinde toplanır. |
| `crops`, `inventory`, `game_events` | Sunucu `ready_at` hesaplar. Hasat, ürün ve olay kaydı tek DB işlemi. `crop_id, cycle` benzersiz. Yeniden deneme aynı sonucu getirir. |
| `catalog_versions`, `orders`, `chain_events`, `entitlements` | SKU, fiyat, süre ve ülke politikası sürümlü. Olay kimliği `chain_id, tx_hash, log_index`. Sipariş bir kez kesinleşir ve bir ürün hakkı açar. Paylaşılan etkinlikler kesinleşen olay kaydından oluşturulur. |
| `campaign_attribution`, `daily_metrics` | İlk edinim sinyali ve oyun olayları takma adlı veriler. Kamusal panoda kişi veya cüzdan düzeyinde davranış raporu yayımlanmaz. |

İlk uçlar `GET /regions/:id`, `GET /plots?bbox=…`, `POST /plots/claim`, `POST /crops/plant`, `POST /crops/harvest`, `GET /seasons/:id/leaderboard`. Oyuncu kaydına bağlı idempotency key ve benzersizlik kısıtları birlikte kullanılır. Eşzamanlı iki talep aynı hücre veya hasadı isterse biri kazanır, diğeri güncel durumu alır. Sayaç için her saniye her bitkiyi veritabanına yazma. İstemci `ready_at` üzerinden görüntüler, API işlem anında saati kontrol eder.

**Demo geçişi.** Yerel kayıtlar eski demo profilinde kalır. Canlı hesap, tüm oyuncular için aynı sezon koşuluyla başlar. Demo parseli, bakiye, sayaç ve NFT gibi görünen yerel `tokenId` zincir hakkına çevrilmez. İsteğe bağlı import, tarla ismi ve görsel tercih gibi ekonomiyi etkilemeyen verilerle sınırlı tutulabilir. Mevcut demo kodu ile canlı aktarımların arayüzünde ayrı ortam etiketi ve farklı dağıtım ayarları olmalı.

## Kanonik PEPPER entegrasyonu

**Aşama 1 — doğrulanmış cüzdan ve ücretsiz kullanım.** Birinci hasattan sonra isteğe bağlı cüzdan bağlantısı ve kullanıcı onayıyla hesap bağı. Giriş için EIP-4361 domain, zincir kimliği, tek kullanımlık nonce ve süre doğrulaması. Sosyal tarafta oyuncu hesabı kullanılmaya devam eder. Kanonik PEPPER okuması gerekiyorsa adres ve ondalık ağ yapılandırmasından sabitlenir. İzin verildiği ölçüde PEPPER topluluk görevine ve resmî DAO bağlantısına erişim eklenebilir. Token bakiyesine göre hasat puanı verilmez. [EIP-4361](https://eips.ethereum.org/EIPS/eip-4361), [Socios Connect](https://connect.socios.com/interact-with-chiliz-chain/prerequisites), [PEPPER kontrat kaydı](https://chiliscan.com/token/0x60F397acBCfB8f4e3234C659A3E10867e6fA6b67/info?type=erc20).

**Aşama 2 — isteğe bağlı tek kozmetik.** Önce Spicy’de ayrı demo token ile test. Uygun pazar ve güvenlik onayından sonra tek ürünü, belirli bir oyuncu ve sezon kotasıyla Chiliz mainnet’e aç. `chainId=88888` ve kanonik PEPPER kontratı sabit. Cüzdanda PEPPER miktarı, gas, alıcı, ürün ve süre kullanıcıya imzadan önce görünür. API, PEPPER bazında sürümlü ürün teklifi oluşturur. İnce havuzdan her saniye fiyat türetme. Fiyat miktarı ve para birimi açık şekilde gösterilir. Küçük bir örneklemde kullanım kanıtı oluşana kadar ek SKU veya NFT kontratı gerekmez.

Bir referans siparişiyle güvenilir eşleşme için dar kapsamlı bir checkout sözleşmesi değerlendirilebilir. Cüzdan onayından sonra sözleşme doğrulanmış sipariş kimliği, alıcı cüzdanı, sezon, fiyat, süre ve izinli alıcı ile tek kullanımlık ödemeyi işler. Token doğrudan tanımlı ürün hazinesine transfer edilir. Uygulamanın veya checkout sözleşmesinin kullanıcı adına tutulan nakde çevrilebilir bakiye havuzu yoktur. Katalog sürümü ve partner bazında ürün erişimi sunucu tarafından kontrol edilir, zincirdeki teklif de yetkili imza ve süreyle sınırlanır. Alıcı ve token değişebilen yönetici alanları yerine yayımlanmış dağıtım sabitleri veya sınırlı yetkiler kullanılır. Ürün hakkı, başarılı makbuz ve doğru olayla açılır. Sadece arayüze saklanan bir feature flag işlem yetkilendirmesi sayılmaz. Sadece gereken tutarda allowance istenir ve kullanıcının varlığına daha sonra erişebilen genel yöntem eklenmez.

Zincir işçisi, `status=1`, doğru checkout ve PEPPER adresleri, sipariş ID’si, ödeme yapan cüzdan, miktar ve alıcıyı olay ve token transferiyle doğrular. UI durumları **Cüzdan onayı**, **Zincirde bekliyor**, **Tamamlandı** ve **Başarısız**. Geçici olayla sipariş `observed` olur. `finalized` durumuna geçiş için sağlayıcıların desteklediği finality etiketi veya ölçülmüş güvenli blok eşiği kullanılır. Eşik Spicy ve mainnet’te ölçülüp gerekçelendirilir. Her tarama imleci blok hash’iyle kaydedilir. Reorg olursa geçici olaylar yeniden taranır ve çakışan haklar açılmaz. Kesinleşmiş kabul edilen bir aralıkta uyuşmazlık çıkarsa yeni checkout durur, oyun ve destek akışı sürer. Sipariş ile ürün hakkı tek DB işlemi ve outbox kaydında tamamlanır. İptal veya yeniden deneme aynı siparişin iki kere işlenmesine yol açmaz.

**Yetki ve mali kayıt.** Kullanıcı fonları ile ürün gelirini karıştırma. Operasyon kasası ve olası DAO desteği ayrı cüzdan ve raporlarda izlenir. Birden fazla imzacı ve açık harcama eşiği gerekir. Checkout durdurma yetkisi ürün satın alımını durdurur. Ekim, mevcut kozmetiğin kullanımı veya kullanıcının cüzdan varlığını etkilemez. İade gerektiren bir olay için ürün desteği hak kaydını, aynı işlemin iki kez iade edilmesini engelleyen kayıt ile yetkili transferi uzlaştırır. İade politikası pazar ve sözleşme biçimine göre satıştan önce yayımlanır. Bir adrese transfer etmek `totalSupply` düşüşü olarak gösterilmez. Farm’ın ilk sürümü için yakım bildirimi veya otomatik geri alım yok. [OpenZeppelin erişim kontrolü](https://docs.openzeppelin.com/contracts/5.x/access-control).

**Aşama 3 — isteğe bağlı taşınabilir sezon hatırası.** Oyuncular zincirde doğrulanabilen bir hatırayı gerçekten talep ederse, aynı tip ürünleri destekleyen ERC-1155 değerlendirilebilir. Oyun içi sezon puanı veya ekim hakkı bu varlığa bağlanmamalı. Sözleşme ve varlık lisansları ayrı denetlenir. İlk pilotta veritabanına bağlı kozmetik ve doğrulanabilir satın alma kaydı yeterli. [ERC-1155](https://eips.ethereum.org/EIPS/eip-1155).

## Ekonomi ve talep senaryosu

Satın alma gerekçesi bir görünüm, sezon hatırası veya toplulukla paylaşılabilir içerik. Takım puanını artıran satın alım, ödül olarak dağıtılacak yeni token ve yatırılan PEPPER’a günlük getiri, bu modelde yok. Ana varlığa etki, gönüllü ve tekrar eden oyun kullanımıyla ölçülür. Bir harcama eski bakiyeden gelebilir ve satışa dönen hazine geliri dolaşıma yeniden katılabilir. Bu yüzden brüt kullanım, net kullanım ve DEX talebi farklı sayılar.

| Örnek 30 günlük pilot | Varsayım veya sonuç |
| --- | --- |
| Aktif uygun oyuncu | 1.000, her biri sezonda en az bir oyun eylemi yapmış |
| Ödeme yapan ve ilk SKU | %10 dönüşüm × 1 kozmetik × 3 milyar PEPPER |
| Brüt gerçekleşen PEPPER kullanımı | 300 milyar PEPPER, gözlem anındaki fiyatla yaklaşık 104 USD |
| Örnek iade ve dolaşıma geri çıkan PEPPER | Toplamın %20’si varsayılırsa 60 milyar PEPPER |
| Dönem sonunda ürün hazinesinde kalan | Örnek varsayımla 240 milyar PEPPER, referans fiyatta yaklaşık 83 USD |
| Kur stres testi | PEPPER USD fiyatı yarıya inerse brütün referans değeri 52 USD, %50 yükselirse 156 USD. Katalogdaki PEPPER adedi sabit kaldığında dönüşüm de değişebilir. |

Pilot fiyatı, oyuncu testi ve maliyetler netleşince belirlenir. Katkı marjı, gerçekten tahsil edilen ve işletmede kullanılabilir gelir ile gas sübvansiyonu, iade, üretim, altyapı ve destek maliyetleri arasındaki fark. Sponsorluk ve hizmet geliri ancak imza veya tahsilat doğrulandığında bütçeye eklenir. Ücretsiz pilot için, PEPPER harcaması ve sponsor geliri sıfır, ana havuz rezervleri ise %50 düşükken işletme giderini karşılayan bütçe hazır olmalı. [Referans fiyat ve likidite hesabı](pepper-piyasa-ve-zincir-verisi.md).

## Pazar ve operasyon koşulları

Türkiye’de Ödemelerde Kripto Varlıkların Kullanılmamasına Dair Yönetmelik, kripto varlıkların ödemede doğrudan veya dolaylı kullanılmasını yasaklıyor. Farm’ın PEPPER veya CHZ karşılığında dijital ürün sunmasının kapsamı hukukça değerlendirilene kadar Türkiye’de kripto ödeme akışı kapalı kalmalı. Türkiye pilotu ücretsiz oyun, ücretsiz görev ve bölge sezonu ile yürür. Başka pazarlarda da checkout, tanıtım ve cüzdan akışı açılmadan ödeme, kripto hizmetleri, tüketici koruması, kişisel veriler ve oyun kuralları somut ürüne göre değerlendirilmeli. Avrupa Birliği’nde MiCA Madde 91, kapsamına giren kripto varlıklarda talep, arz veya fiyat hakkında yanıltıcı sinyaller ve yapay fiyat seviyeleri oluşturma gibi davranışları ele alır. Pazarlama, doğrulanabilir oynanış ve ürün kullanımı üzerinden yürütülür. [TCMB yönetmeliği](https://mevzuat.adalet.gov.tr/mevzuat/104645), [SPK başvuru ve tebliğler](https://www.spk.gov.tr/kurumlar/kripto-varlik-hizmet-saglayicilar/basvuru-surecleri), [MiCA Madde 91](https://eur-lex.europa.eu/eli/reg/2023/1114/oj/eng).

Pilot öncesi izin alımı, cihazlar arası misafir kurtarma, eşzamanlı hasat, hatalı zincir, değişen cüzdan, çift makbuz, yetersiz gas, RPC kesintisi, geciken kesinleşme ve reorg senaryoları test edilmeli. Çocuklara açık ücretsiz oyun ile yaş veya mevzuat gerektiren ücretli işlevlerin erişimi aynı kabul edilmemeli. Kötüye kullanım ölçüleri hesap ve görev sınırı, oyun eylemi doğrulaması ve itiraz kanalıyla yürüsün. Tasarım, kulüp arması, oyuncu benzerliği ve DAO markası için yayın izinleri partner tarafından doğrulanır.


## Önceki oyun ve pazar önerileri

## Harita ve haklar

| Katman | Oyuncu ne kazanır? | Süre ve sınır |
| --- | --- | --- |
| Ülke, il veya eyalet | Bölgeyi keşfetme, yerel görev ve sıralamaya katılma. Örneğin İzmir bir bölge ve topluluk kimliğidir. | Bölgeye dilediği zaman katılabilir. |
| Tarla hücresi | Biber ekme, hasat, geliştirme ve görsel özelleştirme hakkı. | İlk tarla ücretsiz. İlk sezon için oyuncu başına bir tarla. Sezon sonunda rozet ve tarla geçmişi cüzdanda kalabilir, sıralama yeni sezona sıfırdan başlar. |
| Tarihi veya kutsal alan | Ziyaret, koleksiyon görevi ve bölge çapında etkinlik. | Kamuya açık oyun alanı. Mekâna ait oyun tanıtımı üzerinde dini veya kültürel bağlama uygun ad ve görsel kullanılır. |
| Bölge pazarı | Sipariş panosu, ortak alım görevleri, sezonluk ve sınırlı işletme hakkı. | İlk sezon ortak yönetim. Sonraki pilotta en fazla bir pazar ve 28 günlük işletme süresi. |

Mevcut dünya kataloğu ülke ve eyalet sınırlarını sağlıyor. Efes ve Angkor Wat için ayrı etkinlik sınırları ve pazar noktaları tanımlanmalı. Tarla hücreleri ve pazar hakları farklı kaynaklar. Bir oyuncu pazarı işletirken diğer oyuncular hücrelerini ekmeye, hasat etmeye ve bölge görevlerine katılmaya devam eder.

## İlk oturumdan sezona

1. **İlk 60–90 saniye.** Haritada başlangıç bölgesini seç, bir biber türü belirle ve hızlı öğretici hasadını tamamla. Öğretici sonucu oturumda gösterir. Kalıcı farm ilerlemesi cüzdanın ilk başarılı işlemiyle kaydedilir. Oyuncunun ilk ekimi görmesi için bakiye ve ağ ayarları ekranından geçmesi gerekmez.
2. **İlk gerçek tarla.** Oyuncu ücretsiz hücresini zincirde alır ve bir ürün eker. İlk sürümde mevcut 24 saatlik yetişme süresi korunabilir. Mobilde panel boş hücrede **Tarlaya başla**, büyürken **Yetişiyor**, olgunlaştığında **Hasat et** gösterir. Ürün evresi 3B tarlada görünür. Olgunlaşan ürünü almak iş çıkışı veya ertesi gün giren oyuncu için mümkün kalır.
3. **Geri dönüş.** Hasat edilen biberi envanterde sakla, bir tarife kullan, bölgenin ortak hedefine teslim et ya da pazarda yayınla. Aynı hasat iki görevi eşzamanlı tamamlayamaz. Tarif ve bölge görevi ürünü tüketir. Pazar satışı ürünü alıcıya geçirir.
4. **Haftalık buluşma.** Her bölgede bir ortak sipariş açılır. Örneğin çiftçiler üç farklı biber çeşidi teslim ederek şenliğe ilişkin ortak bir görünüm açar. Kişi başı puan tavanı uygulanır. Sezon sıralaması benzersiz ve geçerli oyuncu katkılarını gösterir.
5. **Sezon kapanışı.** Tamamlanan bölge hedefleri, oyuncu koleksiyonları ve ilk kez etkinliğe katılan çiftçi sayısı yayımlanır. Yeni sezon, farklı ürün hedefi ve stratejisi sunar. Tarlan veya pazar hakkın, gerçek dünyadaki taşınmaz üzerinde bir hak vermez.

## Angkor Bölge Pazarı nasıl çalışır?

Angkor Wat oyuncular için ortak görev noktasıdır. Yakınındaki **Angkor Bölge Pazarı** bir işletme hakkıdır. Oyuncu, pazarın panosunda örneğin 30 küçük çiftçiyi ortak bir teslimat zincirine katabilir. Alıcılar bir sipariş açabilir. Çiftçiler de istedikleri pazar üzerinden satış veya ortak teslimat yapabilir.

| İşlem | Örnek sonuç |
| --- | --- |
| Bir çiftçi eker veya hasat eder | Bölgesel ücret 0. |
| Bir çiftçi Angkor’daki ortak etkinliğe katkı yapar | Etkinlik katkısı ve varsa sezon puanı işlenir. Pazar ücreti 0. |
| Bir çiftçi Angkor pazarı üzerinden ürününü 100 oyun kredisine satar | Çiftçi 95 kredi alır. 3 kredi bölgenin ortak kasa bütçesine, 2 kredi pazarın işletme bütçesine yazılır. |
| Bir çiftçi aynı ürünü başka bir kanalda satar | Angkor pazarı pay almaz. Her satış kendi seçilen kanalının koşullarıyla gerçekleşir. |

**%5 toplam kesinti bir pilot varsayımıdır.** Oyuncu işlemi onaylamadan net alacağı tutarı görür. İki bütçe de sezonda oyun içi hizmet alımlarına gider. Bölge kasası ortak görev kapasitesi ve şenlik görsellerini açar. İşletme bütçesi sipariş kotası veya pazar görünümü gibi hizmet iyileştirmelerine harcanır. Ücret ve harcama özetleri oyuncular tarafından okunabilir. Oyuncu kendi evinde bir tarlaya sahip olduğu için komşularından ödeme tahsil edemez.

**Hasat varlıkları** biber çeşitlerini temsil eder. **Oyun kredileri** görevlerden doğar ve pazar alışverişinden sonra sözleşmede satıcı ve ilgili bütçelere dağıtılır. **Sezon puanı** katkıyı ölçer ve alınıp satılamaz. Açık artırmanın teklif puanı yalnızca doğrulanmış sezon görevlerinden kazanılır, diğer oyunculara devredilemez ve pazar kredilerinden dönüştürülemez. Bir oyuncu dışarıdan biber edinip pazarda kullanabilir. Sezon puanına giren hasatlar, kendi parselinde gerçekleşen ve daha önce puanlanmamış hasat kayıtlarına bağlanır.

Kanonik PEPPER için ilk kullanım, ilgi oluşursa isteğe bağlı bölge bayrağı, sezonluk tarla stili veya süsleme gibi bir ürün olabilir. Hasat hızı, bölge oyuna ağırlığı ve pazar konumu oyun başarımıyla belirlenir. [Kanonik PEPPER ve piyasa bağlamı](pepper-piyasa-ve-zincir-verisi.md).

## Açık artırma ne zaman anlamlı?

Pazara tekrar dönen çiftçi ve gerçek sipariş akışı görüldüğünde **sezonluk pazar işletme hakkı** için tek bölgede açık artırma dene. İlan edilmeden önce süresi, ücret oranı, işletme görevleri ve bütçenin kullanılabileceği alanlar gösterilir.

- **Katılım.** En az üç ayrı günde oyun eylemi, bir normal hasat ve bir tamamlanmış ortak sipariş. Aynı doğrulanmış oyuncu bir sezonda bir pazarla sınırlı. Kredi için doğrudan para yatırma veya satın alma akışı açmadan test et.
- **Teklif.** 24 saatlik artan teklif. Son beş dakikadaki yeni en yüksek teklif süreye beş dakika ekler ve toplam uzatma 30 dakikayı geçmez. Önceki liderin kilidi açılır. Teklifler ve kapanış zincirde doğrulanır.
- **İşletme.** Kazanan oyuncu ilk yedi günde en az bir ortak sipariş açar. Belirlenen süre boyunca hizmet gerçekleşmezse pazar sezon sonuna kadar ortak işletime döner. Süre dolunca hak sona erer.
- **Koruma.** Pazar ücreti protokolde tavanlıdır ve sezon ortasında değişmez. İşletmeci çiftçinin tarlasını kapatamaz veya mahsulüne el koyamaz. Kendi hesapları arasındaki sahte döngüler puan, pazar sıralaması ve sezon ödülü üretmez. Gelir yoğunlaşması ve şüpheli siparişler pilot verisinde izlenir.

Açık artırma gelirini ürünün ana başarı ölçüsü yapma. Bir pazarın değerini ölçmek için eşleşen sipariş sayısı, geri gelen alıcılar, çiftçinin gördüğü net getirinin anlaşılabilirliği ve pazar dışı seçeneklerin kullanımı takip edilir.

## İlk oynanabilir sezon

| Dönem | Oyun kurgusu | Oyuncudan beklenen |
| --- | --- | --- |
| Gün 1–7 | **İlk Hasat.** İzmir çevresi ve Angkor temalı ikinci bölgede aynı başlangıç koşulları. Harita, ücretsiz tarla, 3B ekim ve hasat. | İlk gerçek hasada dön, bir biber türü tanı. |
| Gün 8–14 | **Bölge Siparişleri.** Her bölgeye bir ortak pazar ve haftalık teslimat hedefi. | Bir ortak siparişi tamamla veya bir siparişe katkı ver. |
| Gün 15–21 | **Hasat Şenliği.** Ortak hedef açıldığında bölge görseli, koleksiyon kartı ve paylaşılabilir sonuç panosu. | Komşu tarlaları ziyaret et, bölge hedefine ikinci kez katkı ver. |
| Gün 22–28 | **Sezon Finali.** Bölge sonuçları, kişi başı katkı ve ikinci sezon için tema oylaması. | Geçmişini gör, gelecek sezonun temasını seç. |

Başlangıç için **150–300 pilot oyuncu** ve iki bölge bir test varsayımıdır. Ölçüm eşikleri de başlangıç varsayımlarıdır. En az %60 ilk hasat, ilk hasadı yapanlarda %18 D7 dönüşü, pazarı kullananlarda ikinci işlem oranı ve bölge görevini tekrar tamamlama izlenir. Pazar açık artırmasına geçmeden önce, örnek eşik olarak dört haftada iki bölge toplamında **en az 50 benzersiz kullanıcı ve 100 tamamlanmış gönüllü sipariş** görülmeli. İlk hafta aktivasyonu düşükse ilk ekim akışı, pazar kullanımı düşükse sipariş ve eşleştirme kalitesi geliştirilir. [Mevcut pilot ölçüm planı](gelistirme-ve-lansman-plani.md).

## Mevcut oyundan bu tasarıma geçiş

1. Dünya kataloğunu gezinme ve bölgesel seçim için kullan. Tek tıkla bütün ili satın alma akışının yanına ücretsiz, sınırlı oyun hücresi alımını ekle. İlk pilot bölgelerde birden fazla oyuncu aynı ilde ayrı hücre edinir.
2. Hücre hakkı, hasat durumu, sahiplik, pazar bütçesi ve ilerleme zincirden yeniden oluşturulabilsin. Satın alınan sınır verisini koruyan mevcut temel kullanılır. Ücretsiz hücreler için hücre kimliği ve sahibi zincirde tutulur, hücre şekli sabit harita ızgarasından türetilir. Tarayıcı önizlemeleri oturum belleğinde çalışır. [Mevcut sözleşmeler](../contracts/README.md).
3. Hasat ve bölge görevi önce. Sonraki paket, ortak pazar ve sipariş. Açık artırma yalnızca pazar kullanımı doğrulanırsa eklenir. Hızlı ilk deneyim için ücretsiz demoda cüzdansız önizleme göster. Gerçek tarla, hasat ve pazar eylemleri doğrulanmış cüzdanla zincire işlenir.
4. Eğitim hasadının gerçek token basmamasını, aynı ürünün birden fazla yerde kullanılmamasını, kapsayan bölgenin hücre sahipliğiyle çakışan satışa dönüşmemesini ve sezon bitiminde pazar yetkisinin kapanmasını test et.

Bu oyun tasarımı, önceki araştırmadaki backend ve yerel demo önerileriyle ilgili güncel uygulama kararına öncelik verir. Kalıcı oyuncu verisinin kaynağı zincirdir. İlk yeni geliştirilecek özellik, **aynı ilde birden fazla oyuncunun ücretsiz hücre alıp ilk gerçek hasadını yapabilmesi**.

