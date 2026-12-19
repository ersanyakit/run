// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20Base} from "@solidstate/contracts/token/ERC20/base/ERC20Base.sol";
import {ERC20Metadata} from "@solidstate/contracts/token/ERC20/metadata/ERC20Metadata.sol";
import {ERC20MetadataStorage} from "@solidstate/contracts/token/ERC20/metadata/ERC20MetadataStorage.sol";
import {FarmStorage} from "./FarmStorage.sol";

/// @notice A transferable harvest token for one variety, issued by its farm Diamond.
contract PepperCropToken is ERC20Base, ERC20Metadata {
    error NotFarm();

    address public immutable farm;
    uint8 public immutable varietyId;

    constructor(uint8 varietyId_, string memory name_, string memory symbol_) {
        farm = msg.sender;
        varietyId = varietyId_;

        ERC20MetadataStorage.Layout storage metadata = ERC20MetadataStorage.layout();
        metadata.name = name_;
        metadata.symbol = symbol_;
        metadata.decimals = 18;
    }

    function mintHarvest(address farmer) external {
        if (msg.sender != farm) revert NotFarm();
        _mint(farmer, FarmStorage.HARVEST_AMOUNT);
    }
}
