# HABAFARM sözleşmeleri

Hardhat 3 projesi, SolidState Diamond, zincir üstü arazi satışı ve 12 ayrı hasat ERC‑20’si. Satın alınan her bölgenin konumu ve tam sınırı işlem sırasında saklanır. Sözleşmeler Solidity 0.8.24 ve Shanghai hedefiyle derlenir. [SolidState Solidity](https://github.com/solidstate-network/solidstate-solidity), [Chiliz derleyici belgeleri](https://docs.chiliz.com/develop/developers-faq).

## Kurulum

Node.js 22.13 veya sonrası gerekir. Proje kökünden çalıştır.

```sh
cd contracts
npm ci
npm run build
npm test
npm run deploy:local
```

Derleme çıktısı `/tmp/codex/pepper-contracts/hardhat/artifacts`, Hardhat önbelleği `/tmp/codex/pepper-contracts/hardhat/cache` altında. `deploy:local` tek çalıştırmalık Hardhat zincirinde çalışır ve Diamond, facet ve token adreslerini JSON olarak yazdırır.

## Oyunu yerel zincirle açma

Proje kökünden, ayrı terminallerde aşağıdaki komutları çalıştırın.

```sh
(cd contracts && npx hardhat node --network hardhatMainnet --hostname 127.0.0.1)
```

```sh
npm --prefix contracts run deploy:game
npm run dev
```

Oyunu `http://localhost:3000/?autostart=1` adresinde aç. Yerel ağ cüzdanda kayıtlıysa oyun ağı seçer. Cüzdan yerel HTTP adresini otomatik ağ ekleme isteğinde kabul etmediğinde oyun manuel kurulum bilgilerini gösterir. MetaMask’te **Özel ağ ekle** ekranında **HABAFARM · Hardhat Local** adını, `http://127.0.0.1:8545` RPC adresini, **31337** zincir kimliğini ve **CHZ** sembolünü gir. Ardından oyundaki **Ağı ekledim, bağlan** düğmesine bas. RPC ve cüzdan aynı bilgisayarda çalışmalıdır. [MetaMask yerel ağ kılavuzu](https://docs.metamask.com/metamask-connect/evm/guides/best-practices/run-devnet/), [EIP-3085](https://eips.ethereum.org/EIPS/eip-3085).

İşlem için Hardhat düğümünün finanse ettiği geliştirme hesaplarından biri gerekir. MetaMask yerel ağın gas varlığını ETH olarak gösterebilir. Oyun bakiyeyi **Test CHZ** olarak etiketler.

`deploy:game` 258 ülke ve üst bölge kaydı ile 4.568 il, eyalet ve benzeri idari bölge için tek `bytes32` Merkle kökünü Diamond’a yazar. Ülkeler ve idari bölgeler Natural Earth’ten gelir. Türkiye, Filistin ve Tuvalu için geoBoundaries sınırları, Paris için komün sınırı kullanılır. Kaynakta ayrı alt bölge geometrisi bulunmayan 32 üst bölge, tek bölge olarak seçilebilir. [Natural Earth ADM1](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/), [geoBoundaries API](https://www.geoboundaries.org/api), [Paris komün sınırı](https://github.com/gregoiredavid/france-geojson/blob/v2.1.0/departements/75-paris/communes-75-paris.geojson).

Vite geliştirme ve önizleme sunucusu `/api/farm/catalog` üzerinden hafif arama dizinini, `/api/farm/catalog/:id` üzerinden ise seçilen bölgenin sınırını ve satış kanıtını verir. Katalog sunucuda bellekte hazırlanır. Oyun ilk açılışta arama dizinini, seçimde tek bölgenin poligonunu ister. Sahiplik, ekim, token bakiyesi ve satın alınmış alanların geometrisi RPC’den okunur. Çok ayrıntılı kıyı hatları, sözleşmenin işlem boyutu sınırına uyması için sadeleştirilir.

Aynı çalışan zincirde dağıtım komutu mevcut Diamond’ı kullanır, değişen facet’leri tek adımda günceller ve doğrulama kökünü günceller. Satılmış bölgeler, kayıtlı poligonlar ve köyler korunur. Hardhat düğümünün yeniden başlatılması yeni bir yerel zincir başlatır.

Köy oluşturma, köylü yürütme, yapı kurma, ekim ve hasat için `VillageFacet` kullanılır. `getVillage(bytes32)` köy koordinatını, köylüleri, yapıları ve ürünleri döndürür. `getVillageOrders(bytes32)` rota karelerini, inşanın tamamlanma zamanını ve eski kareli stadyumların takım numarasını verir. `buildVillageArena(regionId, worker, lngE6, latE6, team)` 150 × 112 m stadyum yerleştirir. `getVillageArenas(regionId)` merkezleri ve takımları döndürür. Sözleşme kayıtlı bölge sınır kutusunu denetler, arayüz satın alınmış bölgenin poligonunu ve deliklerini de denetler. Rota bulma satın alınmış arazinin köy ızgarasında çalışır. Arayüz köy merkezinden tek işlemde toplama emri verir. Eski köylü komutu da ayrı bir çağrı olarak kullanılabilir.

Satış toplamı, her alanın kayıtlı m² değerinin 148.940.000 m² başına 1 CHZ tarifesiyle hesaplanıp 10⁻⁶ CHZ birimine yukarı yuvarlanmasıyla oluşur. `buyRegionAndBuild` sahipliği, köyü ve seçilen ilk yapıyı tek işlemde kaydeder. Çarkta biberli tarla seçilirse ürün bu köy tarlasına ekilir. Çoklu ekim alımı yapan `buyRegions` bölge ekimi davranışını sürdürür. Bir ülke alındığında bağlı iller, bağlı bir il alındığında ülkenin tamamı satışa kapanır. Sınırlar, oyun içindeki alanların coğrafi temsilidir.

Spicy dağıtımı için `FARM_SPICY_PRIVATE_KEY` ve `FARM_OWNER` tanımlayarak contracts dizininden `npm run deploy:spicy` çalıştır. Ardından Diamond sahibi `setCatalogRoot` ile satış kataloğunun doğrulanmış kökünü ayarlar. İstemci için `VITE_FARM_CHAIN_ID=88882`, `VITE_FARM_RPC_URL=https://spicy-rpc.chiliz.com` ve `VITE_FARM_DIAMOND` gereklidir. Özel anahtarı istemci değişkenlerine koyma. [Chiliz ağ bilgileri](https://docs.chiliz.com/quick-start/smart-contract-addresses).

## Süresiz üretim

Uygulamanın ABI'si değişti. Yeni dağıtımda takvim kurulumuna ya da parsel atamasına gerek yok. Yerel güncelleme eski kayıt anahtarlarını koruyarak eski takvimli çağrıları kaldırır. Diamond adresi değişmez. Eski istemcileri yeni ABI ile güncelle.

| Facet | Oyunda kullanılan çağrılar |
| --- | --- |
| FarmAdminFacet | Sahip acil durumda `setFarmingPaused(bool)` ile yazmayı durdurup devam ettirir. |
| AtlasFacet | `getPurchasedRegions(address)`, `getAtlasPage(start, limit)` ve `getRegionGeometry(id)` satın alınan bölgeleri okur. |
| LandSaleFacet | `buyRegions(purchases)` ödenen her bölgeyi seçilen çeşitle eker. `getRegions(ids)` alan, fiyat, sahip ve ürün kaydı döndürür. |
| FarmingFacet | `plant(plotId, varietyId)` ve `harvest(plotId)` bölgenin tek ürününü yönetir. `harvestCollection(address)` hasat edilen çeşitlerin bit maskesini döndürür. |
| VillageFacet | `buyRegionAndBuild(purchase, plan)`, `establishAndBuild(regionId, plan, variety)`, `buildAndSowVillageField(regionId, worker, cell, variety)` ve `sowVillageField(regionId, worker, cell, variety)` ilk yapı ve köy üretimini yönetir. |
| FarmViewFacet | `farmConfig()` duraklatma, büyüme saniyesi ve hasat miktarını verir. `getPlot(id)`, `getCropToken(varietyId)` ve `getCropTokens()` doğrudan Diamond üzerinden okunur. |

`collectVillageCrops(regionId, picks, replant)` çağrısında 1–4 olgun köy tarlası seçilir. Her kayıt `(cell, readyAt, variety)` içerir. Ürün değişmişse işlem bütünüyle geri döner. `replant=true` aynı çeşitleri işlem anında yeniden eker. Her olgun ürün 1 XP kazandırır. Önce oyuncunun aynı çeşitten 1 rezerv jetonu iade edilir. Rezerv yoksa çeşide ait ilk üretim kotası kadar yeni üretim yapılabilir. İki kaynak da boşsa yalnız XP kazanılır. Ürün olgunlaşınca süresiz bekler. Bekleme süresinden ek getiri doğmaz. [Chiliz ve ekonomi incelemesi](../docs/chiliz-kalici-dunya.md).

### Üretim ve topluluk

`farmEconomy(address)` ilk basım tavanını, basılan ve iadeyi bekleyen adetleri, XP ve teslimat toplamını verir. `supplyProject(project, variety, units)` ürünleri Diamond rezervine aktarır. İzin yalnız oyun ürünü içindir. `projectSupport(project, farmer)` destek puanlarını verir. [Ürün döngüsü](../docs/chiliz-proje-destegi.md).

Konutlar `Building.kind` alanında saklanır. Köy evi kimliği 2, Villa ile Çiftlik evi arasındaki 11 seçenek 5–15 aralığındadır. Bir yapı bir hücre kaplar. Tüm konutlar aynı üretim haklarına sahiptir.

## Biber çeşitleri

Kimlik sırası mevcut [oyun kataloğunu](../src/game/peppers.ts) izler. Bunlar hasat varlıklarıdır. Chiliz’deki kanonik PEPPER ayrı bir kontratta ve ayrı bir varlık olarak kalır.

| ID | Oyun kimliği | ERC‑20 sembolü |
| ---: | --- | --- |
| 0 | `kapia` | PFKAP |
| 1 | `long-green` | PFLNG |
| 2 | `charleston` | PFCHA |
| 3 | `bell` | PFBEL |
| 4 | `paste` | PFPST |
| 5 | `hot` | PFHOT |
| 6 | `sweet` | PFSWT |
| 7 | `jalapeno` | PFJAL |
| 8 | `habanero` | PFHAB |
| 9 | `chili` | PFCHI |
| 10 | `hungarian` | PFHUN |
| 11 | `purple` | PFPUR |
