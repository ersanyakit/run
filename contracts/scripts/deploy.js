import { getAddress, ZeroAddress } from 'ethers';
import { network } from 'hardhat';
import { deployFarm } from './deploy-farm.js';

const connection = await network.getOrCreate();
try {
  const { ethers } = connection;
  const { chainId } = await ethers.provider.getNetwork();
  const [deployer] = await ethers.getSigners();
  const deployerAddress = await deployer.getAddress();
  const isLocal = connection.networkConfig.type === 'edr-simulated' || chainId === 31337n;
  const ownerInput = process.env.FARM_OWNER ?? (isLocal ? deployerAddress : undefined);
  if (!ownerInput) throw new Error('Set FARM_OWNER for a remote deployment.');
  const owner = getAddress(ownerInput);
  if (owner === ZeroAddress) throw new Error('FARM_OWNER must be a nonzero address.');

  const { diamond, facets } = await deployFarm(ethers, owner);
  const diamondAddress = await diamond.getAddress();
  const view = await ethers.getContractAt('FarmViewFacet', diamondAddress);
  const tokens = await view.getCropTokens();
  const crops = await Promise.all(tokens.map(async (address, varietyId) => {
    const token = await ethers.getContractAt('PepperCropToken', address);
    return { varietyId, address, symbol: await token.symbol() };
  }));
  const receipt = await diamond.deploymentTransaction().wait();

  console.log(JSON.stringify({
    chainId: Number(chainId),
    diamond: diamondAddress,
    owner,
    transactionHash: receipt.hash,
    deploymentGas: receipt.gasUsed.toString(),
    facets,
    crops,
  }, null, 2));
} finally {
  await connection.close();
}
