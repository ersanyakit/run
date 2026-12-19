// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {AtlasStorage} from "../AtlasStorage.sol";
import {FarmStorage} from "../FarmStorage.sol";
import {CropEconomy} from "../CropEconomy.sol";
import {VillageRoutes} from "../VillageRoutes.sol";
import {VillageArenas} from "../VillageArenas.sol";
import {LandSaleCore} from "./LandSaleFacet.sol";

library VillageStorage {
    bytes32 private constant SLOT = keccak256("pepper.farm.village.v1");

    struct Worker {
        uint16 from;
        uint16 via;
        uint16 to;
        uint64 startedAt;
        uint64 arrivesAt;
    }

    struct Building {
        uint16 cell;
        uint8 kind;
        FarmStorage.Crop crop;
        uint32 harvests;
    }

    struct Arena {
        int32 lngE6;
        int32 latE6;
        uint16 team;
    }

    struct Village {
        bool established;
        int32 lngE6;
        int32 latE6;
        Worker[2] workers;
        Building[] buildings;
        mapping(uint16 => uint8) buildingIndex;
        uint8 fields;
        // Append to preserve villages and worker records created by the earlier facet.
        bytes[2] paths;
        mapping(uint16 => uint64) constructionReadyAt;
        mapping(uint16 => uint16) stadiumTeams;
        Arena[] arenas;
    }

    struct Layout {
        mapping(bytes32 => Village) villages;
    }

    function layout() internal pure returns (Layout storage store) {
        bytes32 slot = SLOT;
        assembly ("memory-safe") { store.slot := slot }
    }
}

contract VillageFacet is LandSaleCore {
    uint16 private constant CENTER = 84;
    uint8 private constant FIELD = 1;
    uint8 private constant HOME = 2;
    uint8 private constant HALL = 3;
    uint8 private constant STADIUM = 4;
    // Residence IDs are persisted in Building.kind. Keep the original cottage at 2.
    uint8 private constant VILLA = 5;
    // 6 apartment, 7 skyscraper, 8 plaza, 9 mansion, 10 tent, 11 bungalow,
    // 12 chalet, 13 waterfront mansion, 14 castle, 15 farmhouse.
    uint8 private constant FARMHOUSE = 15;
    // Stable, one-based identifiers from the football team catalog.
    uint16 private constant TEAM_COUNT = 69;

    struct StarterPlan {
        int32 lngE6;
        int32 latE6;
        uint8 kind;
        uint16 cell;
        bool sow;
        int32 arenaLngE6;
        int32 arenaLatE6;
        uint16 team;
    }

    struct Picking {
        uint16 cell;
        uint64 readyAt;
        uint8 variety;
    }

    error InvalidHarvestOrder();
    error NotVillageOwner();
    error VillageNotEstablished();
    error VillageAlreadyEstablished();
    error InvalidVillageCell();
    error InvalidVillageSite();
    error InvalidVillageWorker();
    error VillageWorkerMoving(uint64 arrivesAt);
    error VillageCellOccupied();
    error VillageRouteBlocked();
    error InvalidVillageBuilding();
    error InvalidStadiumTeam();
    error InvalidArenaSite();
    error VillageBuildingLimit();
    error VillageConstructionInProgress(uint64 readyAt);
    error VillageProtectedBuilding();
    error VillageFieldAlreadyPlanted();
    error VillageFieldEmpty();
    error VillageFieldNotReady(uint64 readyAt);

    event VillageEstablished(bytes32 indexed regionId);
    event VillageWorkerMoved(bytes32 indexed regionId, uint8 indexed worker, uint16 to, uint64 arrivesAt);
    event VillageBuildingPlaced(bytes32 indexed regionId, uint16 indexed cell, uint8 kind);
    event VillageBuildingRemoved(bytes32 indexed regionId, uint16 indexed cell);
    event VillageStadiumThemed(bytes32 indexed regionId, uint16 indexed cell, uint16 indexed team);
    event VillageArenaPlaced(bytes32 indexed regionId, int32 lngE6, int32 latE6, uint16 indexed team);
    event VillageArenaRemoved(bytes32 indexed regionId, int32 lngE6, int32 latE6);
    event VillageFieldPlanted(bytes32 indexed regionId, uint16 indexed cell, uint8 variety, uint64 readyAt);
    event VillageFieldHarvested(bytes32 indexed regionId, uint16 indexed cell, uint8 variety);

    function getVillage(bytes32 regionId)
        external
        view
        returns (
            bool established,
            int32 lngE6,
            int32 latE6,
            VillageStorage.Worker[2] memory workers,
            VillageStorage.Building[] memory buildings
        )
    {
        VillageStorage.Village storage village = VillageStorage.layout().villages[regionId];
        return (village.established, village.lngE6, village.latE6, village.workers, village.buildings);
    }

    function getVillageOrders(bytes32 regionId)
        external view returns (bytes[2] memory paths, uint64[] memory construction, uint16[] memory stadiumTeams)
    {
        VillageStorage.Village storage village = VillageStorage.layout().villages[regionId];
        construction = new uint64[](village.buildings.length);
        stadiumTeams = new uint16[](construction.length);
        for (uint256 index; index < construction.length; ++index) {
            uint16 cell = village.buildings[index].cell;
            construction[index] = village.constructionReadyAt[cell];
            if (village.buildings[index].kind == STADIUM) stadiumTeams[index] = village.stadiumTeams[cell];
        }
        return (village.paths, construction, stadiumTeams);
    }

    function establishVillage(bytes32 regionId, int32 lngE6, int32 latE6) external {
        VillageStorage.Village storage village = _ownedVillage(regionId);
        _establishVillage(regionId, village, lngE6, latE6);
    }

    function buyRegionAndBuild(Purchase calldata purchase, StarterPlan calldata plan) external payable {
        if (purchase.geometry.length > AtlasStorage.MAX_BOUNDARY_SIZE) revert BatchTooLarge();
        FarmStorage.Layout storage farm = FarmStorage.layout();
        FarmStorage.requireRunning(farm);
        AtlasStorage.Layout storage atlas = AtlasStorage.layout();
        uint256 price = _validatePurchase(atlas.catalogRoot, purchase);
        if (msg.value != price) revert IncorrectPayment(price, msg.value);
        _purchase(farm, atlas, purchase, false);
        farm.saleProceeds += price;

        _buildStarter(purchase.id, plan, purchase.variety);
    }

    function establishAndBuild(bytes32 regionId, StarterPlan calldata plan, uint8 variety) external {
        _buildStarter(regionId, plan, variety);
    }

    function _buildStarter(bytes32 regionId, StarterPlan calldata plan, uint8 variety) private {
        if (plan.kind != FIELD && !_isResidence(plan.kind) && plan.kind != STADIUM) revert InvalidVillageBuilding();
        VillageStorage.Village storage village = _ownedVillage(regionId);
        _establishVillage(regionId, village, plan.lngE6, plan.latE6);
        if (plan.kind == STADIUM) {
            _placeArena(regionId, village, plan.arenaLngE6, plan.arenaLatE6, plan.team);
        } else if (plan.kind == FIELD && plan.sow) {
            _buildAndSowVillageField(regionId, 0, plan.cell, variety);
        } else {
            _build(regionId, 0, plan.cell, plan.kind, 0);
        }
    }

    function _establishVillage(bytes32 regionId, VillageStorage.Village storage village, int32 lngE6, int32 latE6) private {
        if (village.established) revert VillageAlreadyEstablished();
        int32[6] storage bounds = AtlasStorage.layout().regions[regionId].coordinates;
        if (lngE6 < bounds[2] || lngE6 > bounds[4] || latE6 < bounds[3] || latE6 > bounds[5]
            || lngE6 < -180_000_000 || lngE6 > 180_000_000 || latE6 < -85_000_000 || latE6 > 85_000_000) {
            revert InvalidVillageSite();
        }
        village.established = true;
        village.lngE6 = lngE6;
        village.latE6 = latE6;
        village.workers[0] = VillageStorage.Worker(CENTER - 1, CENTER - 1, CENTER - 1, 0, 0);
        village.workers[1] = VillageStorage.Worker(CENTER + 1, CENTER + 1, CENTER + 1, 0, 0);
        _placeBuilding(village, CENTER, HALL);
        emit VillageEstablished(regionId);
    }

    function moveVillageWorker(bytes32 regionId, uint8 worker, uint16 to) external {
        VillageStorage.Village storage village = _activeVillage(regionId);
        _checkCell(to);
        uint16 from = _idleWorker(village, worker).to;
        if (from == to) return;
        uint256 blocked = _blockedCells(village, worker);
        if (blocked & VillageRoutes.bit(to) != 0) revert VillageCellOccupied();
        _startRoute(regionId, village, worker, from, VillageRoutes.bit(to), blocked);
    }

    function _isResidence(uint8 kind) private pure returns (bool) {
        return kind == HOME || (kind >= VILLA && kind <= FARMHOUSE);
    }

    function buildVillage(bytes32 regionId, uint8 worker, uint16 cell, uint8 kind) external {
        if (kind != FIELD && !_isResidence(kind)) revert InvalidVillageBuilding();
        _build(regionId, worker, cell, kind, 0);
    }

    function buildAndSowVillageField(bytes32 regionId, uint8 worker, uint16 cell, uint8 variety) external {
        _buildAndSowVillageField(regionId, worker, cell, variety);
    }

    function _buildAndSowVillageField(bytes32 regionId, uint8 worker, uint16 cell, uint8 variety) private {
        uint64 plantedAt = _build(regionId, worker, cell, FIELD, 0);
        VillageStorage.Village storage village = VillageStorage.layout().villages[regionId];
        VillageStorage.Building storage field = village.buildings[village.buildingIndex[cell] - 1];
        _plantField(regionId, field, cell, variety, plantedAt);
    }

    function buildVillageStadium(bytes32 regionId, uint8 worker, uint16 cell, uint16 team) external {
        if (team == 0 || team > TEAM_COUNT) revert InvalidStadiumTeam();
        _build(regionId, worker, cell, STADIUM, team);
        emit VillageStadiumThemed(regionId, cell, team);
    }

    function getVillageArenas(bytes32 regionId) external view returns (VillageStorage.Arena[] memory) {
        return VillageStorage.layout().villages[regionId].arenas;
    }

    function buildVillageArena(bytes32 regionId, uint8 worker, int32 lngE6, int32 latE6, uint16 team) external {
        VillageStorage.Village storage village = _activeVillage(regionId);
        _idleWorker(village, worker);
        if (village.buildings.length + village.arenas.length >= 13) revert VillageBuildingLimit();
        _placeArena(regionId, village, lngE6, latE6, team);
    }

    function expandVillageStadium(bytes32 regionId, uint8 worker, uint16 cell, int32 lngE6, int32 latE6) external {
        VillageStorage.Village storage village = _activeVillage(regionId);
        _idleWorker(village, worker);
        uint16 team = village.stadiumTeams[cell];
        if (team == 0) revert InvalidVillageBuilding();
        _removeStructure(regionId, village, cell);
        _placeArena(regionId, village, lngE6, latE6, team);
    }

    function _placeArena(
        bytes32 regionId, VillageStorage.Village storage village, int32 lngE6, int32 latE6, uint16 team
    ) private {
        if (team == 0 || team > TEAM_COUNT) revert InvalidStadiumTeam();
        if (lngE6 < -180_000_000 || lngE6 > 180_000_000 || latE6 < -85_000_000 || latE6 > 85_000_000) {
            revert InvalidArenaSite();
        }
        VillageArenas.Bounds memory site = VillageArenas.bounds(lngE6, latE6, 75, 56);
        int32[6] storage land = AtlasStorage.layout().regions[regionId].coordinates;
        if (site.west < land[2] || site.south < land[3] || site.east > land[4] || site.north > land[5]
            || site.west < -180_000_000 || site.east > 180_000_000 || site.south < -85_000_000 || site.north > 85_000_000
            || VillageArenas.overlaps(site, VillageArenas.bounds(village.lngE6, village.latE6, 52, 52))) revert InvalidArenaSite();
        for (uint256 index; index < village.arenas.length; ++index) {
            VillageStorage.Arena storage arena = village.arenas[index];
            if (VillageArenas.overlaps(site, VillageArenas.bounds(arena.lngE6, arena.latE6, 75, 56))) revert InvalidArenaSite();
        }
        village.arenas.push(VillageStorage.Arena(lngE6, latE6, team));
        emit VillageArenaPlaced(regionId, lngE6, latE6, team);
    }

    function removeVillageArena(bytes32 regionId, int32 lngE6, int32 latE6) external {
        VillageStorage.Village storage village = _activeVillage(regionId);
        uint256 length = village.arenas.length;
        for (uint256 index; index < length; ++index) {
            VillageStorage.Arena storage arena = village.arenas[index];
            if (arena.lngE6 != lngE6 || arena.latE6 != latE6) continue;
            if (index != length - 1) village.arenas[index] = village.arenas[length - 1];
            village.arenas.pop();
            emit VillageArenaRemoved(regionId, lngE6, latE6);
            return;
        }
        revert InvalidArenaSite();
    }

    function _build(bytes32 regionId, uint8 worker, uint16 cell, uint8 kind, uint16 team) private returns (uint64 arrival) {
        VillageStorage.Village storage village = _activeVillage(regionId);
        _checkCell(cell);
        uint16 from = _idleWorker(village, worker).to;
        if (village.buildings.length + village.arenas.length >= 13 || (kind == FIELD && village.fields >= 4)) {
            revert VillageBuildingLimit();
        }
        uint256 blocked = _blockedCells(village, worker);
        uint256 destination = _footprint(cell, kind);
        if ((blocked | VillageRoutes.bit(from)) & destination != 0) revert VillageCellOccupied();

        uint256 goals = VillageRoutes.neighbors(cell);
        if (kind == STADIUM) {
            uint16 width = VillageRoutes.WIDTH;
            goals |= VillageRoutes.neighbors(cell + 1) | VillageRoutes.neighbors(cell + width)
                | VillageRoutes.neighbors(cell + width + 1);
            goals &= ~destination;
            village.stadiumTeams[cell] = team;
        }
        arrival = _approach(regionId, village, worker, from, goals, blocked | destination);
        _placeBuilding(village, cell, kind);
        village.constructionReadyAt[cell] = arrival;
        if (kind == FIELD) ++village.fields;
        emit VillageBuildingPlaced(regionId, cell, kind);
    }

    function removeVillageStructure(bytes32 regionId, uint16 cell) external {
        VillageStorage.Village storage village = _activeVillage(regionId);
        _removeStructure(regionId, village, cell);
    }

    function _removeStructure(bytes32 regionId, VillageStorage.Village storage village, uint16 cell) private {
        uint8 index = village.buildingIndex[cell];
        if (index == 0) revert InvalidVillageBuilding();
        VillageStorage.Building storage building = village.buildings[index - 1];
        if (building.kind == HALL) revert VillageProtectedBuilding();
        if (building.crop.readyAt != 0) revert VillageFieldAlreadyPlanted();
        if (building.kind == FIELD) --village.fields;
        uint256 last = village.buildings.length;
        if (index != last) {
            VillageStorage.Building memory moved = village.buildings[last - 1];
            village.buildings[index - 1] = moved;
            village.buildingIndex[moved.cell] = index;
        }
        village.buildings.pop();
        delete village.buildingIndex[cell];
        delete village.constructionReadyAt[cell];
        if (village.stadiumTeams[cell] != 0) delete village.stadiumTeams[cell];
        emit VillageBuildingRemoved(regionId, cell);
    }

    function sowVillageField(bytes32 regionId, uint8 worker, uint16 cell, uint8 variety) external {
        VillageStorage.Village storage village = _activeVillage(regionId);
        VillageStorage.Building storage field = _field(village, cell);
        if (field.crop.readyAt != 0) revert VillageFieldAlreadyPlanted();
        uint64 plantedAt = _approachField(regionId, village, worker, cell);
        _plantField(regionId, field, cell, variety, plantedAt);
    }

    function _plantField(
        bytes32 regionId, VillageStorage.Building storage field, uint16 cell, uint8 variety, uint64 plantedAt
    ) private {
        uint64 readyAt = plantedAt + FarmStorage.GROWTH_TIME;
        FarmStorage.tokenFor(FarmStorage.layout(), variety);
        field.crop = FarmStorage.Crop(plantedAt, readyAt, variety);
        emit VillageFieldPlanted(regionId, cell, variety, readyAt);
    }

    function harvestVillageField(bytes32 regionId, uint8 worker, uint16 cell) external {
        VillageStorage.Village storage village = _activeVillage(regionId);
        VillageStorage.Building storage field = _field(village, cell);
        FarmStorage.Crop memory crop = field.crop;
        if (crop.readyAt == 0) revert VillageFieldEmpty();
        if (block.timestamp < crop.readyAt) revert VillageFieldNotReady(crop.readyAt);
        // A distant order moves the worker to the crop. Collection still requires
        // a transaction after arrival, so the token is never issued mid-route.
        if (_approachField(regionId, village, worker, cell) > block.timestamp) return;
        _collect(regionId, field, crop.varietyId);
    }

    // The hall coordinates a collection without issuing individual worker moves.
    function collectVillageCrops(bytes32 regionId, Picking[] calldata picks, bool replant) external {
        VillageStorage.Village storage village = _activeVillage(regionId);
        if (picks.length == 0 || picks.length > 4) revert InvalidHarvestOrder();
        for (uint256 i; i < picks.length; ++i) {
            Picking calldata pick = picks[i];
            VillageStorage.Building storage field = _field(village, pick.cell);
            uint64 readyAt = field.crop.readyAt;
            if (readyAt == 0 || readyAt != pick.readyAt || field.crop.varietyId != pick.variety) revert InvalidHarvestOrder();
            if (block.timestamp < readyAt) revert VillageFieldNotReady(readyAt);
            _collect(regionId, field, pick.variety);
            if (replant) _plantField(regionId, field, pick.cell, pick.variety, uint64(block.timestamp));
        }
    }

    function _collect(bytes32 regionId, VillageStorage.Building storage field, uint8 variety) private {
        delete field.crop;
        ++field.harvests;
        CropEconomy.settle(variety);
        emit VillageFieldHarvested(regionId, field.cell, variety);
    }

    function _ownedVillage(bytes32 regionId) private view returns (VillageStorage.Village storage village) {
        FarmStorage.Layout storage farm = FarmStorage.layout();
        FarmStorage.requireRunning(farm);
        if (farm.regionOwners[regionId] != msg.sender) revert NotVillageOwner();
        return VillageStorage.layout().villages[regionId];
    }

    function _activeVillage(bytes32 regionId) private view returns (VillageStorage.Village storage village) {
        village = _ownedVillage(regionId);
        if (!village.established) revert VillageNotEstablished();
    }

    function _idleWorker(VillageStorage.Village storage village, uint8 worker)
        private view returns (VillageStorage.Worker storage unit)
    {
        if (worker >= village.workers.length) revert InvalidVillageWorker();
        unit = village.workers[worker];
        if (block.timestamp < unit.arrivesAt) revert VillageWorkerMoving(unit.arrivesAt);
    }

    function _checkCell(uint16 cell) private pure {
        if (cell >= VillageRoutes.SIZE) revert InvalidVillageCell();
    }

    function _footprint(uint16 cell, uint8 kind) private pure returns (uint256 mask) {
        mask = VillageRoutes.bit(cell);
        if (kind == STADIUM) {
            uint16 width = VillageRoutes.WIDTH;
            if (cell % width == width - 1 || cell + width >= VillageRoutes.SIZE) revert InvalidVillageCell();
            mask |= mask << 1;
            mask |= mask << width;
        }
    }

    function _field(VillageStorage.Village storage village, uint16 cell)
        private view returns (VillageStorage.Building storage field)
    {
        _checkCell(cell);
        uint8 index = village.buildingIndex[cell];
        if (index == 0) revert InvalidVillageBuilding();
        field = village.buildings[index - 1];
        if (field.kind != FIELD) revert InvalidVillageBuilding();
        uint64 readyAt = village.constructionReadyAt[cell];
        if (block.timestamp < readyAt) revert VillageConstructionInProgress(readyAt);
    }

    function _placeBuilding(VillageStorage.Village storage village, uint16 cell, uint8 kind) private {
        village.buildings.push();
        village.buildings[village.buildings.length - 1].cell = cell;
        village.buildings[village.buildings.length - 1].kind = kind;
        village.buildingIndex[cell] = uint8(village.buildings.length);
    }

    function _approach(
        bytes32 regionId, VillageStorage.Village storage village, uint8 worker, uint16 from, uint256 goals, uint256 blocked
    ) private returns (uint64) {
        if (goals & VillageRoutes.bit(from) != 0) return uint64(block.timestamp);
        return _startRoute(regionId, village, worker, from, goals, blocked);
    }

    function _approachField(bytes32 regionId, VillageStorage.Village storage village, uint8 worker, uint16 cell)
        private returns (uint64)
    {
        uint16 from = _idleWorker(village, worker).to;
        return _approach(regionId, village, worker, from, VillageRoutes.neighbors(cell), _blockedCells(village, worker));
    }

    function _startRoute(
        bytes32 regionId, VillageStorage.Village storage village, uint8 worker, uint16 from, uint256 goals, uint256 blocked
    ) private returns (uint64 arrivesAt) {
        bytes memory path = VillageRoutes.shortest(from, goals, blocked);
        if (path.length == 0) revert VillageRouteBlocked();
        uint16 to = uint8(path[path.length - 1]);
        uint64 startedAt = uint64(block.timestamp);
        arrivesAt = startedAt + uint64(path.length - 1);
        village.paths[worker] = path;
        village.workers[worker] = VillageStorage.Worker(from, uint8(path[1]), to, startedAt, arrivesAt);
        emit VillageWorkerMoved(regionId, worker, to, arrivesAt);
    }

    function _blockedCells(VillageStorage.Village storage village, uint8 worker) private view returns (uint256 blocked) {
        for (uint256 index; index < village.buildings.length; ++index) {
            VillageStorage.Building storage building = village.buildings[index];
            blocked |= _footprint(building.cell, building.kind);
        }
        uint8 otherIndex = 1 - worker;
        VillageStorage.Worker storage other = village.workers[otherIndex];
        blocked |= VillageRoutes.bit(other.to);
        if (block.timestamp >= other.arrivesAt) return blocked;
        bytes memory path = village.paths[otherIndex];
        if (path.length == 0) return blocked | VillageRoutes.leg(other.from, other.via) | VillageRoutes.leg(other.via, other.to);
        uint256 step = block.timestamp - other.startedAt;
        for (; step < path.length; ++step) blocked |= VillageRoutes.bit(uint8(path[step]));
    }
}
