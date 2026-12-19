// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {OwnableInternal} from "@solidstate/contracts/access/ownable/OwnableInternal.sol";
import {MerkleProof} from "@solidstate/contracts/cryptography/MerkleProof.sol";
import {AtlasStorage} from "../AtlasStorage.sol";
import {FarmStorage} from "../FarmStorage.sol";

abstract contract LandSaleCore {
    uint256 private constant M2_PER_CHZ = 148_940_000;
    uint256 private constant QUOTE_UNITS = 1_000_000;
    uint256 private constant WEI_PER_UNIT = 1e12;

    error InvalidRegion();
    error RegionNotForSale(bytes32 regionId);
    error BatchTooLarge();
    error RegionAlreadyOwned(bytes32 regionId);
    error IncorrectPayment(uint256 expected, uint256 received);
    error RegionOverlapsSoldLand(bytes32 regionId);

    event RegionPurchased(
        bytes32 indexed regionId, address indexed buyer, uint256 price
    );

    struct Purchase {
        bytes32 id;
        bytes32 parentId;
        string name;
        int32[6] coordinates;
        uint64 areaM2;
        bytes geometry;
        bytes32[] proof;
        uint8 variety;
    }

    function _validatePurchase(bytes32 root, Purchase calldata purchase) internal pure returns (uint256) {
        if (purchase.id == bytes32(0) || purchase.areaM2 == 0 || purchase.id == purchase.parentId
            || purchase.geometry.length < 3 || bytes3(purchase.geometry[0:3]) != 0x1f8b08) revert InvalidRegion();

        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(
            purchase.id, purchase.parentId, purchase.name, purchase.coordinates, purchase.areaM2,
            keccak256(purchase.geometry)
        ))));
        if (root == bytes32(0) || !MerkleProof.verify(purchase.proof, root, leaf)) revert RegionNotForSale(purchase.id);
        return _price(purchase.areaM2);
    }

    function _purchase(
        FarmStorage.Layout storage farm, AtlasStorage.Layout storage atlas, Purchase calldata purchase, bool plantRegion
    ) internal {
        bytes32 id = purchase.id;
        if (farm.regionOwners[id] != address(0)) revert RegionAlreadyOwned(id);

        AtlasStorage.Region storage boundary = atlas.regions[id];
        bytes32 parentId = purchase.parentId;
        if (boundary.soldChildren != 0 || (parentId != bytes32(0) && farm.regionOwners[parentId] != address(0))) {
            revert RegionOverlapsSoldLand(id);
        }
        if (parentId != bytes32(0)) atlas.regions[parentId].soldChildren += 1;

        farm.regionOwners[id] = msg.sender;
        farm.regionAreas[id] = purchase.areaM2;
        FarmStorage.plotFor(farm, id).farmer = msg.sender;
        if (plantRegion) FarmStorage.plant(farm, id, purchase.variety);

        boundary.name = purchase.name;
        boundary.parentId = parentId;
        boundary.coordinates = purchase.coordinates;
        AtlasStorage.storeGeometry(boundary, purchase.geometry);
        atlas.ids.push(id);
        atlas.ownedIds[msg.sender].push(id);
        emit RegionPurchased(id, msg.sender, _price(purchase.areaM2));
    }

    function _price(uint64 area) internal pure returns (uint256) {
        return ((uint256(area) * QUOTE_UNITS + M2_PER_CHZ - 1) / M2_PER_CHZ) * WEI_PER_UNIT;
    }
}

contract LandSaleFacet is OwnableInternal, LandSaleCore {
    error WithdrawalFailed();

    struct RegionState {
        uint64 areaM2;
        uint256 price;
        address owner;
        FarmStorage.Plot plot;
    }

    function buyRegions(Purchase[] calldata purchases) external payable {
        if (purchases.length == 0) revert InvalidRegion();
        FarmStorage.Layout storage farm = FarmStorage.layout();
        FarmStorage.requireRunning(farm);
        AtlasStorage.Layout storage atlas = AtlasStorage.layout();

        uint256 total;
        uint256 geometrySize;
        for (uint256 i; i < purchases.length; ++i) {
            geometrySize += purchases[i].geometry.length;
            if (geometrySize > AtlasStorage.MAX_BOUNDARY_SIZE) revert BatchTooLarge();
            total += _validatePurchase(atlas.catalogRoot, purchases[i]);
        }
        if (msg.value != total) revert IncorrectPayment(total, msg.value);

        for (uint256 i; i < purchases.length; ++i) {
            _purchase(farm, atlas, purchases[i], true);
        }
        farm.saleProceeds += total;
    }

    function getRegions(bytes32[] calldata regionIds) external view returns (RegionState[] memory regions) {
        FarmStorage.Layout storage farm = FarmStorage.layout();
        regions = new RegionState[](regionIds.length);
        for (uint256 i; i < regionIds.length; ++i) {
            bytes32 regionId = regionIds[i];
            uint64 area = farm.regionAreas[regionId];
            regions[i] = RegionState(area, _price(area), farm.regionOwners[regionId], FarmStorage.plotFor(farm, regionId));
        }
    }

    function saleProceeds() external view returns (uint256) {
        return FarmStorage.layout().saleProceeds;
    }

    function withdrawSaleProceeds(address payable recipient) external onlyOwner {
        if (recipient == address(0) || recipient == payable(address(this))) revert WithdrawalFailed();
        FarmStorage.Layout storage farm = FarmStorage.layout();
        uint256 amount = farm.saleProceeds;
        farm.saleProceeds = 0;
        (bool ok,) = recipient.call{value: amount}("");
        if (!ok) revert WithdrawalFailed();
    }

}
