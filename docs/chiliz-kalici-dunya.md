# HABAFARM · Kalıcı dünya ve Chiliz incelemesi

20 Aralık 2026 · [Ürün döngüsü](chiliz-proje-destegi.md) · [Oyun tasarımı](pepper-farm-oyun-tasarimi.md) · [Sözleşmeler](../contracts/README.md)

## Temel karar

Dünya kalıcı. Satın alma bir kez yapılır. Bölgenin kaydı, köy, hasat sayacı ve ustalık için kapanış ya da yenileme tarihi yok. Ürün bir kez olgunlaşır, alınana kadar bekler. Tekrar yetiştirmek için yeniden ekmek gerekir. Süreli olan tek tarım kuralı, her ürünün 86.400 saniyelik büyüme süresidir. Yönetici acil durumda yazma işlemlerini duraklatabilir. Bu işlem kayıtları silmez ve zaman geçişini durdurmaz.

Oyuncu başarısını üç ayrı ölçüyle izliyoruz. Satın alınan bölge sayısı mülkiyeti, ambar güncel ERC-20 bakiyesini, ustalık oyuncunun bizzat hasat ettiği farklı çeşitleri gösterir. Biber devredildiğinde alıcıya ustalık verilmez. 3, 6 ve 12 farklı çeşitte Yetiştirici, Bahçıvan ve Hasat ustası unvanları açılır. Bunlar ilk denge eşikleridir ve ekonomik çarpanları yoktur.

## Chiliz üzerinde ölçüm

Chiliz, EVM uyumlu bir PoSA ağı. Gas varlığı CHZ. Oyunun SolidState Diamond ve 12 ayrı ürün sözleşmesi bu ortamda kullanılabilir. Mevcut derleme Solidity 0.8.24 ve Shanghai hedefini kullanıyor. Spicy doğrulamasından önce ana ağ uyumluluğu kesinleşmiş sayılmaz. [Ağ mimarisi](https://docs.chiliz.com/learn/about-chiliz-chain), [ağlar ve sözleşmeler](https://docs.chiliz.com/quick-start/smart-contract-addresses), [doğrulama kılavuzu](https://docs.chiliz.com/develop/basics/verify-a-smart-contract/verification-best-practices.md).

19 Aralık 2026 saat 20.00 UTC civarında salt okunur RPC ile alınan örnekler aşağıdadır. Her satır için son blok ve 300 blok önceki zaman damgasının farkı 300'e bölündü. Ücretler anlık `eth_gasPrice` yanıtıdır. Blok aralığı, nihai kesinleşme süresini ölçmez.

| Ağ | Zincir | Örnek blok | Ortalama aralık | Blok gas limiti | Gas fiyatı |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Chiliz](https://rpc.chiliz.com) | 88888 | 40.313.352 | 3 sn | 54.999.843 | 2.501 gwei |
| [Spicy](https://spicy-rpc.chiliz.com) | 88882 | 41.356.857 | 3 sn | 55.000.000 | 2.500,05 gwei |

İki ağda da bu örnekte `finalized` sorgusundan kullanılabilir bir güncel blok yüksekliği alınamadı. Oyunun beklediği bir işlem makbuzu kullanıcıya ilk onayı verir. Zincir dışı bir teslimat veya ödül köprüsü eklenecekse RPC sağlayıcılarının kesinleşme davranışı ikinci bir uçta ayrıca doğrulanmalı. [Chiliz gas tahmini](https://docs.chiliz.com/develop/advanced/estimate-gas-fees).

Fan Token entegrasyonunda eski tam sayı varsayımı kullanılmamalı. [2026 geçiş belgesi](https://docs.chiliz.com/learn/about-fan-tokens/2026-migration-to-decimal-fan-tokens) 18 ondalığı tanımlıyor. Her harici varlık için zincir, adres ve `decimals()` eşleştirilmeli. Ana ağdaki `0x60F397acBCfB8f4e3234C659A3E10867e6fA6b67` adresinde 40.313.352 numaralı blokta `symbol()` PEPPER, `decimals()` 18 döndü. [PEPPER sözleşmesi](https://chiliscan.com/token/0x60F397acBCfB8f4e3234C659A3E10867e6fA6b67/info?type=erc20) ve [PEPPER/wCHZ havuzu](https://www.geckoterminal.com/tr/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37) ayrı adreslerdir. Oyun bu havuzun anlık fiyatını kullanmıyor.

## İşlem bütçesi

Aynı yerel Hardhat durumuna geri dönülerek ölçülen makbuzlar kullanıldı. Dört ayrı çeşidin ilk hasadı karşılaştırıldı. Son sütun, `gasUsed × 2.501 / 10^9` hesabıyla örnek ana ağ maliyetidir. Bunlar gerçek Chiliz işlemleri veya sabit fiyatlar değildir.

| Eylem | Ölçülen gas | Örnek CHZ |
| --- | ---: | ---: |
| İstanbul sınırının kaydı ve bölge ekimi | 2.394.491 | 5,988622 |
| Köyde bir tarla kur ve ek, bitişik hücreler | 156.075–170.566 | 0,390344–0,426586 |
| Dört tarlayı tek işlemde topla | 513.451 | 1,284141 |
| Dört tarlayı tek işlemde topla ve aynı çeşitleri ek | 545.647 | 1,364663 |
| Aynı dört tarlayı ayrı ayrı topla ve yeniden ek | 696.432 | 1,741776 |

Tek işlem 150.785 gas ve üç cüzdan onayı tasarruf ettirdi. Azalma yaklaşık %21,65. Fark, ilk yazım, ürün çeşidi ve bakiyeye bağlı. Köy hasadında ve ilk yapıyla tek bölge alımında istemci seçilen çağrı için `eth_estimateGas × eth_gasPrice` hesaplıyor. Cüzdanın uyguladığı son ücret değişebilir. Bir tarlayı boş kurmak ve biberle kurmak farklı çağrı verileri üretir. Birden fazla bölgeyi satın alan eski toplu akışın kesin ücretini cüzdandan kontrol et.

Üretim için ilk optimizasyon, ayrı yürüyüş işlemi gerektirmeyen birleşik emirleri öne çıkarmak. Uzun vadede ücret desteği verilecekse sadece belirlenmiş oyun çağrıları, cüzdan başına bütçe ve toplam CHZ limiti ile Spicy'de deney yapılmalı. Şu an oyuncunun işlemlerini ödeyen bir sponsor yok.

## Hesap kuralları ve arz

- Satışta alan tamsayı m². Bölgenin mikro CHZ bedeli `ceil(alan × 1.000.000 / 148.940.000)`. Wei değeri bunun `10^12` katı. Toplu işlemde her öğe önce yuvarlanır, ardından tamsayı bedeller toplanır. Örneğin 5.455.280.608 m² için 36,627371 CHZ. [Fiyat kodu](../src/game/landPricing.ts), [sözleşme](../contracts/contracts/facets/LandSaleFacet.sol).
- 148.940.000.000.000 m² varsayımı tam 1.000.000 CHZ verir. Satış kataloğu bu referans alanı kusursuz bölmüyor. 4.826 kayıtta sadece 258 üst kaydı toplarsak 984.572,193028 CHZ, alt kaydı olmayan 4.600 satırı toplarsak 902.340,540323 CHZ elde edilir. İki alternatifin toplamları birleştirilemez. Üst sınır satıldığında alt satışlar kapanır, tersi de geçerli. Geometri kapsamı ve idari seviyeler aynı olmadığından kesin bir tek satış toplamı vaat edilemez.
- Yaprak kayıtların 830 tanesi 1 CHZ'den ucuz. Eşit üretim kapasitesi küçük yerleri avantajlı kılıyor. Alan ve ödülü doğrusal bağlamak büyük alıcıya kalıcı üretim üstünlüğü verirdi. Daha sağlam tasarım, farklı büyüklükteki bölgelerde aynı yapım hakları ve cüzdan başına tek çeşit koleksiyonu. Bire bir milyon hedefi için ileride birbirini tam kapsayan bir satış kataloğu gerekir. Mevcut satış bedelleri değişmedi.
- Bir bölge ürün alanı ve en fazla dört köy tarlası var. Bir yerde tek seferde bir ürün bulunur. Ev ve stadyum otomatik ekim yapmaz. `readyAt = plantedAt + 86.400`. Köylü yoldaysa ekim varıştan itibaren sayılır. Olgunluk testi `block.timestamp >= readyAt`. Rezervden veya ilk üretimden alınan jetonun taban miktarı `10^18`, yani çeşide ait 1 adet ERC-20. [Ürün sözleşmesi](../contracts/contracts/PepperCropToken.sol), [ERC-20](https://eips.ethereum.org/EIPS/eip-20).
- Boş başlayıp tam zamanında toplanan ve hemen yeniden ekilen N alanın T saniyedeki teorik XP üretimi en çok `N × floor(T / 86.400)`. Beş alan için 30 günde 150 adet, 365 günde 1.825 adet. Gerçek süreler işlem gecikmesiyle uzar. 30 gün ara veren oyuncu dolu beş alanından yalnızca beş ürün toplar. Geriye dönük faiz veya bileşik birikim yoktur.
- Basım, satın alınmış bölge başına çeşit başına 5 adetle sınırlı. Projeye destek olarak teslim edilen ürünler aynı çeşidin sonraki hasadında rezervden geri döner. İki kaynak da boşsa yalnızca XP verilir. Bugün hasat karşılığında ana PEPPER veya CHZ ödenmiyor. Ürün jetonlarının geri alım taahhüdü yok. Gelecekte ana PEPPER ödülü düşünülürse yalnızca önceden fonlanmış bağımsız bir bütçe dağıtılmalı. Örneğin fonlu bir görev için `ödül = floor(bütçe × oyuncuKatkısı / toplamKatkı)`. Sıfır katkıda ödeme yapılmaz. Aynı katkı ikinci kez kullanılamamalı ve küsurat bütçede kalmalı. Bu bir öneri, çalışan bir ödeme sözleşmesi değil.

## Oyun araştırmasından kararlar

[Sunflower Land](https://docs.sunflower-land.com/) üretimi görevler ve oyuncu ticaretiyle birleştiriyor. [Stardew Valley](https://www.stardewvalley.net/about/) ilerlemeyi beceri ve tariflerle görünür kılıyor. [Axie'nin ekonomi incelemesi](https://blog.axieinfinity.com/p/dev-journal-economic-balancing) ödül üretimi ve harcama arasındaki dengenin düzenli takip gerektirdiğini gösteriyor. Bu oyunlardan çıkan tasarım hipotezi, geri dönüş için zaman baskısı yerine bir sonraki ustalık basamağını ve ürünün nerede kullanılacağını görünür kılmak. HABAFARM'da geri dönüş artışı henüz ölçülmedi.

| Sıra | Değişiklik | Başarı ölçüsü |
| --- | --- | --- |
| Uygulandı | Tek inşa çarkı, süre, seçilebilir hasat listesi, isteğe bağlı yeniden ekim ve kalıcı koleksiyon | Ekimden hasada hiç takvim engeli yok. Dört tarla tek cüzdan işlemiyle yönetiliyor. |
| Sonraki | Evde farklı biberleri kullanarak tarif tamamlama ve stadyuma takım renkli tribün süslemesi | Üretilen ürünün ne kadarı bir tarifte tüketiliyor, farklı kaç çeşit ekiliyor? |
| Sonraki | Stadyumda kalıcı takım katkısı ve isteğe bağlı PEPPER kozmetikleri | Gerçekten kullanılan kozmetik sayısı ve geri gelen farklı üreticiler. Harcamaya bağlı verim artışı yok. |
| Ana ağ öncesi | Farklı boyutlarda geometri, hatalı ağ, reddedilen imza, kesinti ve eşzamanlı satın alma için Spicy denemeleri | İşlem başına ücret yüzdelikleri, başarısız işlem oranı ve tekrar denemede mükerrer ödeme sayısı. |

## Sözleşme ve istemci sınırları

[Diamond](https://eips.ethereum.org/EIPS/eip-2535) üzerindeki eski tarihli yazma yolları tek güncellemede kaldırıldı. Daha önce satılmış bölgeler mevcut kayıt anahtarları ile okunur, yeni satışlar varsayılan tek kaydı kullanır. Bölge başına paralel ürün defteri açılamaz. Doğrudan yönetici ataması kaldırıldı. Sahiplik katalog kanıtlı satıştan gelir. Eski alım kayıtları, token adresleri ve köyler taşınmadan kullanılır. Ustalık kaydı bu sürümün hasatlarıyla başlar.

Oyuncu kayıtlarının kaynağı zincir. Satılmamış alanların verisi ve kanıtları katalogdan gelir. [Atlas](../contracts/contracts/facets/AtlasFacet.sol) sadece satın alınmış sınırları tutar. Katalog ulaşılamazsa yeni bölge alımı aksayabilir. Kayıt sayısı arttığında her yenilemede bütün satılmış bölgeleri sorgulamak pahalıdır. Bir sonraki ölçek adımı, görünür alan ve sahip olunan bölge sayfalarını blok numarasına göre okumak ve güncellemeleri zincir olaylarıyla sınırlamaktır. Kalıcı oyuncu veritabanı gerekmiyor.

Bugün stadyumun dikdörtgeni zincirde bölgenin sınırlayıcı kutusuyla karşılaştırılır. Girintiler ve iç boşlukların doğrulaması istemcidedir. Güvenilir konum zorunluysa sıkıştırılmış sınırı doğrudan okumadan doğrulanabilen bir yerleşim hücresi kanıtı tasarlanmalı. Ana ağ için ayrıca Diamond yetkileri, kasa işlemleri, değişiklik prosedürü ve yükseltme denetimi bağımsız inceleme gerektirir. Yerel Hardhat düğümü bellekte çalışır. Düğüm yeniden oluşturulursa zincir geçmişi kaybolabilir. Süresiz oyun kuralı bir ağın verisini yedeklemez.
