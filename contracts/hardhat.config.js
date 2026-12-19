import { createRequire } from 'node:module';
import { join } from 'node:path';
import hardhatEthers from '@nomicfoundation/hardhat-ethers';
import hardhatNodeTestRunner from '@nomicfoundation/hardhat-node-test-runner';
import { configVariable, defineConfig } from 'hardhat/config';

const require = createRequire(import.meta.url);
const buildDir = '/tmp/codex/pepper-contracts/hardhat';

export default defineConfig({
  plugins: [hardhatEthers, hardhatNodeTestRunner],
  solidity: {
    version: '0.8.24',
    path: require.resolve('solc/soljson.js'),
    preferWasm: true,
    settings: {
      evmVersion: 'shanghai',
      optimizer: { enabled: true, runs: 200 },
    },
  },
  paths: {
    artifacts: join(buildDir, 'artifacts'),
    cache: join(buildDir, 'cache'),
  },
  networks: {
    hardhatMainnet: { type: 'edr-simulated', chainType: 'l1', hardfork: 'shanghai' },
    localhost: {
      type: 'http',
      chainType: 'l1',
      chainId: 31337,
      url: process.env.FARM_LOCAL_RPC_URL ?? 'http://127.0.0.1:8545',
    },
    spicy: {
      type: 'http',
      chainType: 'l1',
      chainId: 88882,
      url: 'https://spicy-rpc.chiliz.com',
      accounts: [configVariable('FARM_SPICY_PRIVATE_KEY')],
    },
  },
});
