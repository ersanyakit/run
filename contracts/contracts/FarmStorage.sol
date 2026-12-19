// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

uint8 constant VARIETY_COUNT = 12;

library FarmStorage {
    bytes32 private constant SLOT = keccak256("pepper.farm.storage.v1");

    uint64 internal constant GROWTH_TIME = 1 days;
    uint256 internal constant HARVEST_AMOUNT = 1e18;

    error FarmingPaused();
    error UnknownVariety(uint8 varietyId);
    error NotPlotFarmer();
    error PlotAlreadyPlanted();

    event CropPlanted(bytes32 indexed plotId, address indexed farmer, uint8 varietyId, uint64 readyAt);

    struct Crop {
        uint64 plantedAt;
        uint64 readyAt;
        uint8 varietyId;
    }

    struct Plot {
        address farmer;
        uint64 harvestCount;
        Crop crop;
    }

    // Keep existing fields and their order when upgrading facets.
    struct Layout {
        address reservedRegistrar;
        bool paused;
        uint64 reservedId;
        address[VARIETY_COUNT] tokens;
        bytes32 reservedCalendar;
        mapping(uint64 => mapping(bytes32 => Plot)) plots;
        bytes32 reservedCounts;
        mapping(bytes32 => uint64) regionAreas;
        mapping(bytes32 => address) regionOwners;
        mapping(bytes32 => uint64) recordKeys;
        uint256 saleProceeds;
        // One bit per variety, credited only when a crop is harvested.
        mapping(address => uint16) harvestedVarieties;
    }

    function layout() internal pure returns (Layout storage farm) {
        bytes32 slot = SLOT;
        assembly ("memory-safe") {
            farm.slot := slot
        }
    }

    function requireRunning(Layout storage farm) internal view {
        if (farm.paused) revert FarmingPaused();
    }

    // Keep the original storage key of every purchased region. New regions
    // use key zero. No caller can select another slot or reset a crop.
    function plotFor(Layout storage farm, bytes32 id) internal view returns (Plot storage) {
        return farm.plots[farm.recordKeys[id]][id];
    }

    function recordHarvest(Layout storage farm, uint8 varietyId) internal returns (address) {
        address token = tokenFor(farm, varietyId);
        farm.harvestedVarieties[msg.sender] |= uint16(1) << varietyId;
        return token;
    }

    function tokenFor(Layout storage farm, uint8 varietyId) internal view returns (address) {
        if (varietyId >= VARIETY_COUNT) revert UnknownVariety(varietyId);
        return farm.tokens[varietyId];
    }

    function plant(Layout storage farm, bytes32 id, uint8 varietyId) internal {
        Plot storage plot = plotFor(farm, id);
        if (farm.regionOwners[id] != msg.sender || plot.farmer != msg.sender) revert NotPlotFarmer();
        if (plot.crop.readyAt != 0) revert PlotAlreadyPlanted();
        tokenFor(farm, varietyId);
        uint64 readyAt = uint64(block.timestamp) + GROWTH_TIME;
        plot.crop = Crop(uint64(block.timestamp), readyAt, varietyId);
        emit CropPlanted(id, msg.sender, varietyId, readyAt);
    }
}
