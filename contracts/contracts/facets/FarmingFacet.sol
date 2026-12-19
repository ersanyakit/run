// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {CropEconomy} from "../CropEconomy.sol";
import {FarmStorage} from "../FarmStorage.sol";
import {PepperCropToken} from "../PepperCropToken.sol";

contract FarmingFacet {
    error NoCropPlanted();
    error CropNotReady(uint64 readyAt);

    event CropHarvested(
        bytes32 indexed plotId, address indexed farmer, uint8 varietyId, uint256 amount
    );

    function harvestCollection(address farmer) external view returns (uint16) {
        return FarmStorage.layout().harvestedVarieties[farmer];
    }

    error InvalidDelivery();

    event ProjectSupplied(address indexed project, address indexed farmer, uint8 indexed variety, uint32 units);

    function farmEconomy(address farmer) external view returns (
        uint256 allowancePerVariety, uint64[12] memory issued, uint64[12] memory returned,
        uint256 harvests, uint256 deliveries
    ) {
        CropEconomy.Account storage player = CropEconomy.layout().accounts[farmer];
        return (CropEconomy.limit(farmer), player.issued, player.returned, player.harvests, player.deliveries);
    }

    function projectSupport(address project, address farmer) external view returns (uint256 total, uint256 personal) {
        CropEconomy.Layout storage economy = CropEconomy.layout();
        return (economy.projectSupport[project], economy.contributions[project][farmer]);
    }

    // Project is an attribution key only. No external project code is called.
    function supplyProject(address project, uint8 variety, uint32 units) external {
        FarmStorage.Layout storage farm = FarmStorage.layout();
        FarmStorage.requireRunning(farm);
        if (project == address(0) || units == 0 || CropEconomy.limit(msg.sender) == 0) revert InvalidDelivery();
        PepperCropToken token = PepperCropToken(FarmStorage.tokenFor(farm, variety));
        CropEconomy.Layout storage economy = CropEconomy.layout();
        CropEconomy.Account storage player = economy.accounts[msg.sender];
        player.returned[variety] += units;
        player.deliveries += units;
        economy.projectSupport[project] += units;
        economy.contributions[project][msg.sender] += units;
        if (!token.transferFrom(msg.sender, address(this), uint256(units) * FarmStorage.HARVEST_AMOUNT)) {
            revert CropEconomy.TransferFailed();
        }
        emit ProjectSupplied(project, msg.sender, variety, units);
    }

    function plant(bytes32 plotId, uint8 varietyId) external {
        FarmStorage.Layout storage farm = FarmStorage.layout();
        FarmStorage.requireRunning(farm);
        FarmStorage.plant(farm, plotId, varietyId);
    }

    function harvest(bytes32 plotId) external {
        FarmStorage.Layout storage farm = FarmStorage.layout();
        FarmStorage.requireRunning(farm);
        FarmStorage.Plot storage plot = FarmStorage.plotFor(farm, plotId);

        if (farm.regionOwners[plotId] != msg.sender || plot.farmer != msg.sender) revert FarmStorage.NotPlotFarmer();
        FarmStorage.Crop memory crop = plot.crop;
        if (crop.readyAt == 0) revert NoCropPlanted();
        if (block.timestamp < crop.readyAt) revert CropNotReady(crop.readyAt);

        // Clear the crop before the token call. A failed mint rolls the entire harvest back.
        delete plot.crop;
        plot.harvestCount += 1;
        uint256 amount = CropEconomy.settle(crop.varietyId);
        emit CropHarvested(plotId, msg.sender, crop.varietyId, amount);
    }
}
