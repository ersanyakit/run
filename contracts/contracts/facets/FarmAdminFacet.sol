// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {OwnableInternal} from "@solidstate/contracts/access/ownable/OwnableInternal.sol";
import {FarmStorage} from "../FarmStorage.sol";

contract FarmAdminFacet is OwnableInternal {
    event FarmingPauseChanged(bool paused);

    function setFarmingPaused(bool paused) external onlyOwner {
        FarmStorage.layout().paused = paused;
        emit FarmingPauseChanged(paused);
    }
}
