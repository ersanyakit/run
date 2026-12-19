import { network } from 'hardhat';
import { LOCAL_FARMS } from '../../src/game/regionCatalog.ts';
import { getWorldCatalog } from '../../server/worldRegionCatalog.ts';
import { deployFarm } from './deploy-farm.js';
import { installVillage } from './install-village.js';

const connection = await network.getOrCreate();
try {
  if (connection.networkName !== 'localhost') throw new Error('Use the localhost Hardhat node.');
  const { ethers } = connection;
  if ((await ethers.provider.getNetwork()).chainId !== 31337n) throw new Error('Expected Hardhat chain 31337.');
  const [owner] = await ethers.getSigners();
  const { root, index: catalog } = await getWorldCatalog();
  const address = await findOrDeploy(ethers, owner);
  const village = await installVillage(ethers, address, owner);
  const atlas = await ethers.getContractAt('AtlasFacet', address, owner);
  if (await atlas.catalogRoot() !== root) await (await atlas.setCatalogRoot(root)).wait();

  console.log(`Farm ${address} · one root for ${catalog.length} listings · ${await atlas.atlasRegionCount()} stored sale geometries`);
  console.log(`Village facet ${village}`);
} finally {
  await connection.close();
}

async function findOrDeploy(ethers, owner) {
  for (const address of process.env.FARM_DIAMOND ? [process.env.FARM_DIAMOND] : LOCAL_FARMS) {
    if (await ethers.provider.getCode(address) === '0x') continue;
    try {
      const atlas = await ethers.getContractAt('AtlasFacet', address);
      await atlas.catalogRoot();
      return address;
    } catch {
      continue;
    }
  }
  if (process.env.FARM_DIAMOND) throw new Error('Configured Diamond has no catalog-root facet.');
  const { diamond } = await deployFarm(ethers, owner.address);
  return diamond.getAddress();
}
