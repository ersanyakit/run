import { artifacts } from 'hardhat';

// Remove superseded entrypoints so old clients cannot write to parallel plots.
const retired = [
  'getPlayerPlotCount(uint64,address)',
  'getPlot(uint64,bytes32)',
  'getSeason(uint64)',
  'assignPlot(uint64,bytes32,address)',
  'createSeason(uint64,uint64,uint32,uint32)',
  'expandSeasonPlotLimits(uint64,uint32,uint32)',
  'setPlotRegistrar(address)',
  'buyRegions(uint64,(bytes32,bytes32,string,int32[6],uint64,bytes,bytes32[],uint8)[])',
  'plantOwnedRegion(uint64,bytes32,uint8)',
  'harvest(uint64,bytes32)',
  'plant(uint64,bytes32,uint8)',
  'buildAndSowVillageField(bytes32,uint8,uint16,uint64,uint8)',
  'buyRegionAndBuild(uint64,(bytes32,bytes32,string,int32[6],uint64,bytes,bytes32[],uint8),(int32,int32,uint8,uint16,bool,int32,int32,uint16))',
  'collectVillageCrops(bytes32,(uint16,uint64,uint8)[],uint64)',
  'establishAndBuild(bytes32,uint64,(int32,int32,uint8,uint16,bool,int32,int32,uint16),uint8)',
  'sowVillageField(bytes32,uint8,uint16,uint64,uint8)'
];

// Upgrade them in one cut, even for changes that don't add a selector.
export async function installVillage(ethers, diamond, signer) {
  const admin = new ethers.Contract(diamond, [
    'function facetAddress(bytes4) view returns (address)',
    'function diamondCut((address target,uint8 action,bytes4[] selectors)[],address,bytes)',
    'function owner() view returns (address)',
  ], signer);
  const cut = [];
  const legacy = retired.map(signature => ethers.id(signature).slice(0, 10));
  const oldTargets = await Promise.all(legacy.map(selector => admin.facetAddress(selector)));
  const stale = legacy.filter((_, i) => oldTargets[i] !== ethers.ZeroAddress);
  if (stale.length) cut.push({ target: ethers.ZeroAddress, action: 2, selectors: stale });
  let village;
  for (const name of ['FarmAdminFacet', 'FarmViewFacet', 'VillageFacet', 'FarmingFacet', 'LandSaleFacet']) {
    const factory = await ethers.getContractFactory(name, signer);
    const selectors = factory.interface.fragments.filter(fragment => fragment.type === 'function')
      .map(fragment => factory.interface.getFunction(fragment.format('sighash')).selector);
    const installed = await Promise.all(selectors.map(selector => admin.facetAddress(selector)));
    let target = installed[0];
    if (target === ethers.ZeroAddress || !installed.every(address => address === target)
      || await ethers.provider.getCode(target) !== (await artifacts.readArtifact(name)).deployedBytecode) {
      if (await admin.owner() !== await signer.getAddress()) throw new Error('Installation requires the Diamond owner.');
      const facet = await factory.deploy();
      await facet.waitForDeployment();
      target = await facet.getAddress();
      const additions = selectors.filter((_, index) => installed[index] === ethers.ZeroAddress);
      const replacements = selectors.filter((_, index) => installed[index] !== ethers.ZeroAddress);
      if (additions.length) cut.push({ target, action: 0, selectors: additions });
      if (replacements.length) cut.push({ target, action: 1, selectors: replacements });
    }
    if (name === 'VillageFacet') village = target;
  }
  if (cut.length) await (await admin.diamondCut(cut, ethers.ZeroAddress, '0x')).wait();
  return village;
}
