// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FarmStorage, VARIETY_COUNT} from "./FarmStorage.sol";
import {AtlasStorage} from "./AtlasStorage.sol";
import {PepperCropToken} from "./PepperCropToken.sol";

library CropEconomy {
    bytes32 private constant SLOT = keccak256("habafarm.crop.economy.v1");
    // One regional plot and at most four village fields per paid region.
    uint256 internal constant UNITS_PER_VARIETY = 5;

    struct Account {
        uint64[VARIETY_COUNT] issued;
        uint64[VARIETY_COUNT] returned;
        uint256 harvests;
        uint256 deliveries;
    }

    struct Layout {
        mapping(address => Account) accounts;
        mapping(address => uint256) projectSupport;
        mapping(address => mapping(address => uint256)) contributions;
    }

    error TransferFailed();
    event HarvestSettled(address indexed player, uint8 indexed variety, uint256 units, bool recycled);

    function layout() internal pure returns (Layout storage store) {
        bytes32 slot = SLOT;
        assembly ("memory-safe") { store.slot := slot }
    }

    function limit(address player) internal view returns (uint256) {
        return AtlasStorage.layout().ownedIds[player].length * UNITS_PER_VARIETY;
    }

    function settle(uint8 variety) internal returns (uint256 amount) {
        PepperCropToken token = PepperCropToken(FarmStorage.recordHarvest(FarmStorage.layout(), variety));
        Account storage player = layout().accounts[msg.sender];
        ++player.harvests;
        bool recycled = player.returned[variety] > 0;
        if (recycled) {
            --player.returned[variety];
            amount = FarmStorage.HARVEST_AMOUNT;
            if (!token.transfer(msg.sender, amount)) revert TransferFailed();
        } else if (player.issued[variety] < limit(msg.sender)) {
            ++player.issued[variety];
            amount = FarmStorage.HARVEST_AMOUNT;
            token.mintHarvest(msg.sender);
        }
        // A player who sold every token can still finish crops, earn experience and replant.
        emit HarvestSettled(msg.sender, variety, amount / FarmStorage.HARVEST_AMOUNT, recycled);
    }
}
