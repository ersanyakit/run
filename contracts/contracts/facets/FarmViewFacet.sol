// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FarmStorage, VARIETY_COUNT} from "../FarmStorage.sol";

contract FarmViewFacet {
    function farmConfig() external view returns (bool paused, uint64 growthTime, uint256 harvestAmount) {
        return (FarmStorage.layout().paused, FarmStorage.GROWTH_TIME, FarmStorage.HARVEST_AMOUNT);
    }

    function getPlot(bytes32 plotId) external view returns (FarmStorage.Plot memory) {
        return FarmStorage.plotFor(FarmStorage.layout(), plotId);
    }

    function getCropToken(uint8 varietyId) external view returns (address) {
        return FarmStorage.tokenFor(FarmStorage.layout(), varietyId);
    }

    function getCropTokens() external view returns (address[VARIETY_COUNT] memory) {
        return FarmStorage.layout().tokens;
    }
}
