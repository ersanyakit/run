export async function deployFarm(ethers, owner) {
  const adminFacet = await ethers.deployContract('FarmAdminFacet');
  await adminFacet.waitForDeployment();
  const farmingFacet = await ethers.deployContract('FarmingFacet');
  await farmingFacet.waitForDeployment();
  const viewFacet = await ethers.deployContract('FarmViewFacet');
  await viewFacet.waitForDeployment();

  const saleFacet = await ethers.deployContract('LandSaleFacet');
  await saleFacet.waitForDeployment();

  const atlasFacet = await ethers.deployContract('AtlasFacet');
  await atlasFacet.waitForDeployment();

  const facets = {
    admin: await adminFacet.getAddress(),
    farming: await farmingFacet.getAddress(),
    view: await viewFacet.getAddress(),
    sale: await saleFacet.getAddress(),
    atlas: await atlasFacet.getAddress(),
  };
  const diamond = await ethers.deployContract('PepperFarmDiamond', [
    owner, facets.admin, facets.farming, facets.view, facets.sale, facets.atlas,
  ]);
  await diamond.waitForDeployment();
  const villageFactory = await ethers.getContractFactory('VillageFacet');
  facets.village = await diamond.facetAddress(villageFactory.interface.getFunction('getVillage').selector);

  return { diamond, facets };
}
