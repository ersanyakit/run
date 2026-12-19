# PEPPER piyasa ve zincir verisi

**19 Aralık 2026, yaklaşık 10.49–10.52 UTC** · [Araştırma dizini](README.md)

## Varlık ve seçilen havuz

| Veri | Ölçüm |
| --- | --- |
| Ağ | Chiliz mainnet, zincir kimliği 88888 |
| Kanonik PEPPER | `0x60F397acBCfB8f4e3234C659A3E10867e6fA6b67`, 18 ondalık |
| wCHZ | `0x677f7e16c7dd57be1d4c8ad1244883214953dc47` |
| Ana PEPPER/wCHZ havuzu | `0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37`. GeckoTerminal’de FanX Protocol, DEX kimliği `kayen` |
| Havuz yaşı | GeckoTerminal’e göre 10 Ekim 2024’te oluşturuldu |
| PEPPER fiyatı | 0,000000000346383 USD |
| wCHZ fiyatı | 0,0068787 USD |
| Havuz rezerv oranı | 1 wCHZ ≈ 19.838.729 PEPPER |
| Havuz rezervleri | Yaklaşık 134,896 trilyon PEPPER ve 6.799.631 wCHZ |
| Havuz likiditesi | 93.475,07 USD, iki tarafın toplamı |
| Takas hacmi | Son 24 saatte 5.106,26 USD, işlem başına medyan 20,15 USD, en büyük işlem 341,82 USD |
| GeckoTerminal değerleme göstergeleri | Yaklaşık 3,03 milyon USD, hem FDV hem piyasa değeri sağlayıcı tahmini |
| PEPPER arzı | Sitenin yayımladığı üst sınır 8.888.888.888.000.000. RPC `totalSupply()` ölçümü **8.745.680.309.696.632,451 PEPPER** |

Fiyat, USD hacmi ve likidite için [havuz sayfası](https://www.geckoterminal.com/tr/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37), [havuz API yanıtı](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37?include=base_token,quote_token,dex) ve [işlemler API’si](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37/trades) kullanıldı. Kontrat kimliği [lansman duyurusuyla](https://www.chiliz.com/pepper-a-spicy-new-community-token-on-chiliz-chain/) eşleşiyor. Arz tavanı [PEPPER sitesinden](https://www.peppercoin.com/), ondalık, arz ve rezervler [Chiliz RPC](https://chiliz-rpc.publicnode.com/) üzerinden yaklaşık **40.302.409** numaralı blokta okundu. [Havuz explorer kaydı](https://chiliscan.com/pool/0x5F3efAB95224dBb5490E8DDc8D2C1dAAd4c0db37).

Arz tavanı, kontratın toplam arzı, dışarıdaki dolaşım ve havuzun likiditesi farklı ölçüler. Örneğin, ana havuz toplam on-chain arzın yaklaşık %1,54’ünü PEPPER rezervi olarak taşıyor. Rezervin teminat veya kilit durumu bu hesapla belirlenemez. Kaynak, havuz için likidite kilidi yüzdesi döndürmedi. Canlı holder dökümü ve LP sahipliği doğrulanamadı. Dolayısıyla piyasa değeri ve dolaşım tahminlerinden erişilebilir talep, el değiştirebilen miktar veya satılabilir değer çıkarılmadı. [Token explorer kaydı](https://chiliscan.com/token/0x60F397acBCfB8f4e3234C659A3E10867e6fA6b67/info?type=erc20), [havuz API yanıtı](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37).

## Kim, nasıl işlem yapıyor?

**Yedi gün:** 12 Aralık 10.44.19–19 Aralık 10.44.18 UTC, blok **40.100.645–40.302.237**, iki sınır dahil. **24 saat:** Aynı bitiş bloğuna göre geriye kayan pencere. Hesap, işlem imzasındaki kök `from` adresini kullanıyor. Router adresi, işlemi gönderen adres ve nihai faydalanıcı farklı olabilir. Kaynaklar [Chiliz RPC](https://chiliz-rpc.publicnode.com/), [Chiliz bağlantı belgeleri](https://docs.chiliz.com/develop/basics/connect-to-chiliz-chain/connect-using-rpc), [GeckoTerminal işlem karşılaştırması](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37/trades).

| Havuz ölçüsü | 24 saat | 7 gün |
| --- | ---: | ---: |
| Swap ve benzersiz işlem | 131 | 1.210 |
| Kök gönderici adresi | 11 | 36 |
| PEPPER alış / satış | 70 / 61 | 631 / 579 |
| Sadece alan / sadece satan / iki yönlü adres | 3 / 3 / 5 | 10 / 12 / 14 |
| Brüt wCHZ hacmi | 765.581 | 11.633.237 |
| PEPPER alımlarında havuza giren wCHZ | 396.297 | 5.508.295 |
| PEPPER satışlarında havuzdan çıkan wCHZ | 369.284 | 6.124.943 |
| Takaslardan havuza net wCHZ akışı | +27.014 | −616.648 |
| Takaslardan kullanıcılara net PEPPER akışı | +492,38 milyar | −11,82 trilyon |
| En yüksek hacimli bir / üç / beş adresin hacim payı | %66,87 / %97,25 / %99,79 | %53,07 / %75,55 / %88,43 |
| En çok işlem başlatan adresin işlem payı | %42,75 | %33,14 |
| Tek takasın wCHZ hacmi, medyan / maksimum | 3.018 / 51.540 | 3.086 / 269.591 |

Üç bulgu Farm tasarımını etkiliyor.

1. **Alış sayısı akış yönünü tek başına anlatmıyor.** Yedi günde 631 alışa karşı 579 satış var, ancak satışların wCHZ hacmi daha yüksek. Piyasadaki görünür aktiviteyi alıcı sayısı veya birikim diye kullanmak hatalı olur.
2. **Hacim az sayıda göndericiye bağlı.** Son 24 saatte sayılan 11 adresin tamamı önceki altı günde de aynı havuzda işlem yaptı. Yedi günlük en yüksek hacimli adres 264 işlemle %53,07 hacim üretti ve havuzdan net yaklaşık 1,26 milyon wCHZ çıkardı. Bu adresin PEPPER’ı nereden edindiği, başka havuzlardaki işlemleri ve nihai faydalanıcısı bu verinin dışında.
3. **Havuz aktivitesi, edinim kitlesini ölçmek için sınırlı.** İki yönlü işlemler router, arbitraj, piyasa yapıcılığı veya bireysel alış ve satışla uyumlu. Sahte işlem ve bot faaliyeti hakkında hüküm vermek için ek kanıt gerekir. Farm’ın dönüşümü davet, hasat ve takip eden gün oturumları üzerinden ölçülmeli.

## Günlük seri ve sıra dışı gün

Tam UTC günleri kullanıldı. Getiri, ilk gün açılışından son gün kapanışına USD cinsinden fiyat değişimi. Bu değişim hem PEPPER/wCHZ kurunu hem CHZ/USD hareketini içeriyor. [GeckoTerminal günlük OHLCV API’si](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37/ohlcv/day?aggregate=1&limit=60).

| Tam gün penceresi | Toplam USD hacmi | Günlük medyan | Açılıştan kapanışa fiyat değişimi |
| --- | ---: | ---: | ---: |
| 12–18 Aralık, 7 gün | 77.415 | 10.638 | −%17,34 |
| 19 Kasım–18 Aralık, 30 gün | 530.917 | 10.693 | −%42,44 |
| 21 Ekim–18 Aralık, 59 gün | 820.395 | 9.222 | −%32,29 |

**9 Aralık tek başına 30 günlük hacmin %30,16’sı.** GeckoTerminal yaklaşık 160.098 USD hacim ve olağan aralığın çok altında bir gün içi dip bildirdi. Zincirde aynı UTC gününde, blok **40.001.359–40.030.158** arasında, **744 takas**, yaklaşık **22,28 milyon wCHZ brüt hacim** ve **617.389 wCHZ net çıkış** görüldü. En büyük tek takas 300 trilyon PEPPER karşılığı yaklaşık 5,96 milyon wCHZ çıkışıyla o günkü wCHZ hacminin %26,77’sini oluşturdu. Yüksek hacmin ekonomik karşılığı için aylık toplam kadar günlük medyan ve işlem büyüklüğü dağılımı da izlenmeli. Neden, taraf kimliği veya ilgili başka pazar hareketleri bu incelemede belirlenmedi. [Zincir işlemi](https://chiliscan.com/tx/0x4c7b0e8630750cd4fc07ba42a763396f8a8a5f40fc25c3b290a977fae6a1dbf1), [OHLCV](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37/ohlcv/day?aggregate=1&limit=60).

17 ve 18 Aralık tam UTC günlerinde ana havuz sırasıyla 8.598 ve 10.638 USD gösteriyor. DeFiLlama aynı günler için Chiliz DEX toplamını 33.585 ve 43.698 USD veriyor. İki kaynak bölündüğünde yaklaşık %25,60 ve %24,34 çıkıyor. Adaptör kapsamları ve fiyatlama farklı olduğu için bu oranları zincirdeki kesin pazar payı olarak kullanma. [GeckoTerminal OHLCV](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37/ohlcv/day?aggregate=1&limit=60), [DeFiLlama Chiliz DEX serisi](https://api.llama.fi/overview/dexs/Chiliz?excludeTotalDataChart=false&excludeTotalDataChartBreakdown=true&dataType=dailyVolume).

## Alternatif pazarlar

| Kanal | Örnek anında görülen ölçek veya durum |
| --- | --- |
| Chiliz’de aynı varlığın endekslenen havuzları | İlk API sayfasındaki 20 havuzun toplamı yaklaşık 94.055 USD, ana havuz bunun **%99,38**’i. Diğer PEPPER/wCHZ %0,3 havuzu yaklaşık 296 USD likidite ve 4,32 USD 24 saatlik hacim. PEPPER/ChzInu yaklaşık 266 USD likidite. [GeckoTerminal token havuzları](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/tokens/0x60f397acbcfb8f4e3234c659a3e10867e6fa6b67/pools) |
| MEXC PEPPER/USDT | 24 saat alanında yaklaşık 2.290 USDT hacim, son fiyat 0,0000000003469 USDT. Örnek alım ve satım kotasyonunun arası orta fiyata göre yaklaşık %1,49. Hacim, emrin yapılabileceği derinliği göstermez. [MEXC API](https://api.mexc.com/api/v3/ticker/24hr?symbol=PEPPERUSDT) |
| Base | CoinGecko, Aero Slipstream kaydında yaklaşık 708 USD dönüştürülmüş 24 saatlik hacim bildirdi. Farm’da ağ desteği için token ve köprü adresi birincil kaynaktan ayrıca doğrulanmalı. [CoinGecko pazarları](https://api.coingecko.com/api/v3/coins/pepper/tickers) |
| Solana | CoinGecko’daki iki Meteora kaydı bayattı. Hacim kıyasına eklenmedi. [CoinGecko pazarları](https://api.coingecko.com/api/v3/coins/pepper/tickers) |
| Paribu | Varlık [1000Pepper adıyla yayımlanıyor](https://www.paribu.com/blog/sozluk/1000pepper-pepper-nedir/). Aynı zaman penceresinde birimi doğrulanmış işlem derinliği alınamadı ve toplam hesaplanmadı. |

Bu tablo, piyasalara ait örnek anlarını gösteriyor. Ağlar arası pozisyon, toplam yatırımcı, DEX ve CEX ortak hacmi, aktif cüzdan sayısı veya küresel piyasa payı için kullanılmamalı.

## Fiyat, derinlik ve mevcut oyun parametreleri

Bir V2 sabit çarpım örneğinde wCHZ girişi `x`, PEPPER çıkışı `Rpepper × (0,997 × x) / (Rwchz + 0,997 × x)`. Varsayım %0,30 işlem ücreti, tek rota ve sabit rezerv anlık görüntüsü. Aşağıdaki fark, işlemden önceki rezerv oranına göre ortalama teklif kaybı ve ücreti birlikte içerir. Gerçekleşen sonuç gas, rota, token davranışı ve sonraki bloktaki rezerv hareketine bağlıdır. [FanX takas belgeleri](https://fanx.gitbook.io/fanx-docs/fanx-user-guide/swap), [V2 işlem yöntemi](https://developers.uniswap.org/docs/get-started/concepts/traders/swaps).

| Varsayımsal wCHZ girişi | Anlık USD karşılığı | Modelde yaklaşık PEPPER çıkışı | Ortalama fark |
| ---: | ---: | ---: | ---: |
| 750 | 5,16 | 14,83 milyar | %0,31 |
| 10.000 | 68,79 | 197,50 milyar | %0,45 |
| 100.000 | 687,87 | 1,95 trilyon | %1,74 |
| 100.000, rezervler her iki tarafta %50 düşük | 687,87 | 1,92 trilyon | %3,14 |

Prototip, DEX oranını **1 CHZ = 4.500 PEPPER** sayıyor. Bu örnekteki rezerv oranı yaklaşık 4.409 katı. Başlangıçtaki 50 milyon demo PEPPER havuzu, gözlenen fiyatla yaklaşık 0,0173 USD ve 50 bin demo gübre bedeli yaklaşık 0,000017 USD tutuyor. Kozmetik fiyatını oyuncu testi ve işletme maliyetiyle baştan tanımla. Havuz fiyatı piyasa gözleminde kullanılır. İlerleme, ödül ve katalog fiyatı oyun kurallarına ve ürün testlerine dayanır. [Prototip ekonomisi](../src/game/economy.ts), [havuz kotasyonu](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37).

## Yeniden üretim

1. RPC ile `eth_chainId`, havuzda `token0` ve `token1`, PEPPER kontratında `decimals` ve `totalSupply`, havuzda `getReserves` oku. Başlangıç ve bitiş bloklarının UTC damgalarını kaydet. Arşiv durumu sunmayan genel RPC, geçmiş blok için bakiye veya rezerv okumalarını reddedebilir. Takas geçmişi ve anlık rezerv bu çalışmada ayrı bloklardan alındı.
2. Belirtilen blok aralığından havuzun standart `Swap(address,uint256,uint256,uint256,uint256,address)` loglarını `eth_getLogs` ile küçük, çakışmayan blok aralıklarında çek. `transactionHash, logIndex` ile tekilleştir. Her hash için `eth_getTransactionByHash` yanıtındaki `from` değerine bağla.
3. `token0` PEPPER, `token1` wCHZ. Dört uint256 alanını okuyup `netPepper = amount0Out - amount0In`, `netWchz = amount1In - amount1Out` hesapla. İkisi pozitifken PEPPER alış, ikisi negatifken satış. Her iki örneklemdeki loglar bu iki sınıftan birine girdi. Brüt wCHZ, mutlak net değerlerin toplamı. Adres yoğunlaşmasının paydası bu brüt toplam.
4. GeckoTerminal işlem listesinde görülen 131 hash’in tamamı aynı kök adres ve işlem yönüyle zincir örnekleminde eşleşti. USD hacmi sağlayıcının işlem anındaki dönüşümünü kullanır. Yedi günlük wCHZ toplamını bugünkü fiyatla çarparak geçmiş USD hacmi üretme. OHLCV için 19 Aralık’taki tamamlanmamış mumu çıkar.

[Chiliz RPC](https://chiliz-rpc.publicnode.com/), [havuz explorer kaydı](https://chiliscan.com/pool/0x5F3efAB95224dBb5490E8DDc8D2C1dAAd4c0db37), [işlemler API’si](https://api.geckoterminal.com/api/v2/networks/chiliz-chain/pools/0x5f3efab95224dbb5490e8ddc8d2c1daad4c0db37/trades).
