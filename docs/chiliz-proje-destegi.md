# HABAFARM · Chiliz proje desteği ve sürdürülebilir üretim

20 Aralık 2026 · [Oyun mekanikleri](pepper-farm-oyun-tasarimi.md) · [Yerel sözleşmeler](../contracts/README.md) · [Maliyet ölçümleri](chiliz-kalici-dunya.md)

## Ekonominin sınırları

Önceki sürüm her olgun üründe yeniden jeton basıyordu. Artık aynı oyuncunun bölge, köylü ve toplu hasadı tek hesaptan geçiyor. [CropEconomy](../contracts/contracts/CropEconomy.sol) her çeşit için iki sayıyı izliyor. Birincisi oyuncu için bugüne kadar basılan adet, ikincisi teslim edilip geri alınmayı bekleyen adet. İlk üretim hakkı, bir bölge tarlası ile dört köy tarlasını birer kez karşılayacak şekilde çeşide ve satın alınmış bölgeye göre beşer adet seçildi. Bu başlangıç denge parametresidir.

1. Olgun ürün bir hasat ve 1 XP kazandırır. Tarla yeniden kullanılabilir ve koleksiyon güncellenir.
2. Aynı oyuncunun o çeşitten rezervi varsa sözleşme 1 adet geri verir. Yeni üretim hakkı kullanılmaz.
3. Rezerv boşsa ve o çeşit için üretim hakkı varsa bir adet basılır. Hak, jeton satılınca, ev yıkılınca veya tekrar ekilince yenilenmez.
4. İki kaynak da boşsa işlem yalnız XP ve hasat kaydı üretir. Sınırsız oyunda süreye bağlı reset yoktur.

**%100 geri dönüş birim bazındadır.** Örneğin 1 Kapia teslim eden oyuncunun rezervi 1 artar. Sonraki Kapia hasadında 1 Kapia geri gelir. Başka bir çeşit veya cüzdan bu rezervi kullanamaz. Teslimat doğrudan proje hesabına para aktarmıyor. Teslim edilen ürün, iadesine kadar Diamond’da tutuluyor. CHZ, PEPPER, alım bedeli, piyasa değeri veya gas geri ödeme vaadi yoktur. Hasat yapılmazsa rezervde kalır.

### Arz hesabı

Yeni dağıtımda, mülkiyetin tek seferlik ve devredilemez olduğu mevcut model için bir çeşidin toplam arzı en fazla 5 × satılmış bölge sayısıdır. On iki çeşit için toplam üst sınır 60 × satılmış bölge sayısıdır. Önceden basılmış bakiye varsa bu sınıra eklenir. Göçten önceki basımlar yeni sayaçlarda yoktur. Yeni arazi satıldığında tavan artar. Yeni arazi çıkmadan aynı bölgeden sonsuza kadar yeni ürün basılamaz. Kural, sözleşme güncellenerek değiştirilebilir. İleride bölge devri açılırsa üretim haklarının da bölgeyle devredilmesi gerekecek.

| Bir bölgede aynı beş tarlanın tek çeşitle işletilmesi | 1 gün | 30 gün | 365 gün |
| --- | ---: | ---: | ---: |
| Olgunlaşma anında tam hasat, birikimli XP | 5 | 150 | 1.825 |
| Eski uygulamada basılan jeton | 5 | 150 | 1.825 |
| Yeni uygulamada basılabilecek toplam jeton | 5 | 5 | 5 |
| Her gün beş ürün teslim edilirse sonraki hasatlarda rezervden iade edilen toplam | 0 | 145 | 1.820 |

İade toplamı aynı beş varlığın dolaşımıdır. Oyuncunun aynı anda elindeki adet bu sütunlar toplanarak hesaplanamaz. Teslimat puanları satış hacmi, benzersiz kullanıcı veya partner geliri olarak raporlanmamalıdır. XP ve destek puanı devredilemez. Bunlara paraya çevrilebilir ödül bağlanmadı.

## Ekosisteme bağlanma

Chiliz ana ağı 88888 üzerinde 40.314.817 numaralı blokta her aday için `symbol()` ve `decimals()` çağrısı yapıldı. [Resmî V2 geçiş tablosundaki](https://docs.chiliz.com/learn/about-fan-tokens/2026-migration-to-decimal-fan-tokens) 79 satırın ve [PEPPER](https://www.chiliz.com/pepper-a-spicy-new-community-token-on-chiliz-chain/) sözleşmesinin sembolleri beklenen kayıtlarla eşleşti, tamamında 18 basamak okundu. [Adres kataloğu](../src/game/chilizProjects.ts) bu sabit blok ölçümüdür. Geçmiş CAP-20 kayıtlarında basamak sayısı farklı olabildiğinden simgeyle eşleştirme yapılmamalı. V2 listesi oyun içindeki 69 stadyum temasıyla birebir örtüşmüyor. Futbol dışındaki proje ve takımlar da destek listesinde bulunuyor.

| Ekosistem alanı | Kullanıcıya sunulan veya önerilen mekanik | Durum |
| --- | --- | --- |
| PEPPER ve Fan Token toplulukları | Ambar üzerinden biberi rezerve koyup bir proje seçme. Kişisel ve toplam desteği görme | Yerel sözleşmede çalışıyor |
| Geliştiriciler, bağımsız uygulamalar ve topluluklar | Proje adresine göre katkı sayacı ve olay aboneliği. Proje kodunu çağırmaya gerek yok | Sözleşme her sıfır dışı anahtarı kabul ediyor, arayüz doğrulanan 80 kaydı sunuyor |
| [Socios](https://greenhousehub.chiliz.com/projects/socioscom) ve taraftar uygulamaları | İzinli partner bağlantısıyla koleksiyon rozeti veya stadyum koreografisi açma | Öneri. Hesap veya ürün entegrasyonu kurulmadı |
| [FanCup](https://www.chiliz.com/fan-tokens-gain-new-utility-with-ai-simulated-football-experience-fancup/) ve diğer oyunlar | Takımların farklı biberlere ihtiyacı olan ortak tribün görevleri, sonuçta kalıcı görsel ödül | Öneri |
| [Kayen](https://www.chiliz.com/kayen-finance-goes-live-bringing-a-full-defi-stack-to-fan-tokens/) ve pazarlar | Kullanıcının isteğiyle ayrı bir varlık inceleme bağlantısı. Oyuna girişte swap veya likidite şartı yok | Öneri. DEX fiyatına bağlı gelir yok |
| [Greenhouse dizini](https://greenhousehub.chiliz.com/) içindeki NFT, altyapı, veri ve diğer projeler | Proje adresi doğrulaması, görsel koleksiyon, salt okunur katkı panosu | Olay ve okuma arayüzü hazır. Her projeyle ticari ilişki kurulmuş değil |

### Bir proje nasıl okur?

`projectSupport(project, farmer)` proje toplamını ve kişinin teslimat toplamını verir. `ProjectSupplied(project, farmer, variety, units)` olayında ilk üç alan indekslidir. Yerel testte proje anahtarı ana ağ adresidir, varlıklar yerel ürün jetonlarıdır. Bir projenin listelenmesi onay veya resmî ortaklık anlamına gelmez. Özel proje anahtarının o projeye ait olup olmadığını isteyen herkes doğrulamalıdır. Oyun bu anahtara çağrı yapmaz.

Ambar, yalnız seçilen oyun ERC-20'si için Diamond'a 1 adet harcama izni ister. Aynı yetki önceden varsa teslimata geçer. İzin verilmesi tek başına teslimat değildir. Kullanıcı vazgeçerse harcanmayan izin kalabilir. Otomatik ana PEPPER, Fan Token veya CHZ transferi yapılmaz. [ERC-20 standardı](https://eips.ethereum.org/EIPS/eip-20).

### İşlem maliyeti ve lansman testi

Yeni sayaçlarla izole Hardhat makbuzlarında dört tarlayı toplamak ve yeniden ekmek tek seferde 545.647, dört ayrı işlemde 696.432 gas tuttu. Tasarruf %21,65 oldu. İlk ürün izni ve ilk teslimat ayrı ayrı 46.267 ve 157.159 gas tuttu. Örnek 2.501 Gwei fiyatında iki işlem toplamı yaklaşık 0,509 CHZ. Gerçek ücret cüzdanda değişir. [Chiliz gas hesabı](https://docs.chiliz.com/develop/advanced/estimate-gas-fees).

Öncelik, zincir işlem sayısını tek başına artırmak yerine oyuncunun kendi isteğiyle geri dönüp ekim ve teslimat yapmasıdır. Zincirden yedi ve otuz gün sonra dönen üreticileri, birbirinden farklı destekçileri, ikinci teslimata kadar geçen süreyi, iade edilen ürün oranını, gaz maliyetini ve proje yoğunlaşmasını ayrı izle. Bir cüzdanın birden fazla kişiyi veya tek kişinin birçok cüzdanı temsil edebileceğini hesaba kat. Botlar için tekrar puanını nakde çevirecek yol açma.

Canlıya çıkmadan önce Spicy üzerinde emir iptali, izin sonrası vazgeçme, çoklu cüzdan, RPC gecikmesi, küçük bölgelerin yüksek üretim avantajı ve rezerv muhasebesi sınanmalı. Ödeme gerektiren proje tekliflerinde önce bağımsız ve tam fonlanmış bir bütçe, üst sınır ve ayrı denetim gerekir. Mevcut tasarım proje adreslerine para dağıtmıyor. Olası sonraki adım, teslimatları toplu hale getirmek ve aynı biberi tekrar tekrar göndermek yerine çeşitlilik isteyen tek seferlik topluluk hedefleri eklemektir.
