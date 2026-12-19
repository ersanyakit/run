// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SolidStateDiamond} from "@solidstate/contracts/proxy/diamond/SolidStateDiamond.sol";
import {AtlasFacet} from "./facets/AtlasFacet.sol";
import {FarmStorage, VARIETY_COUNT} from "./FarmStorage.sol";
import {PepperCropToken} from "./PepperCropToken.sol";
import {FarmAdminFacet} from "./facets/FarmAdminFacet.sol";
import {FarmingFacet} from "./facets/FarmingFacet.sol";
import {LandSaleFacet} from "./facets/LandSaleFacet.sol";
import {FarmViewFacet} from "./facets/FarmViewFacet.sol";
import {VillageFacet} from "./facets/VillageFacet.sol";

contract PepperFarmDiamond is SolidStateDiamond {
    error InvalidOwner();

    event CropTokenCreated(uint8 indexed varietyId, address indexed token);

    constructor(
        address owner_,
        address adminFacet,
        address farmingFacet,
        address viewFacet,
        address saleFacet,
        address atlasFacet
    ) {
        if (owner_ == address(0) || owner_ == address(this)) revert InvalidOwner();
        if (owner_ != msg.sender) _setOwner(owner_);

        FacetCut[] memory cuts = new FacetCut[](6);
        cuts[0] = FacetCut(adminFacet, FacetCutAction.ADD, _adminSelectors());
        cuts[1] = FacetCut(farmingFacet, FacetCutAction.ADD, _farmingSelectors());
        cuts[2] = FacetCut(viewFacet, FacetCutAction.ADD, _viewSelectors());
        cuts[3] = FacetCut(saleFacet, FacetCutAction.ADD, _saleSelectors());
        cuts[4] = FacetCut(atlasFacet, FacetCutAction.ADD, _atlasSelectors());
        cuts[5] = FacetCut(address(new VillageFacet()), FacetCutAction.ADD, _villageSelectors());
        _diamondCut(cuts, address(0), "");

        _createCropTokens();
    }

    function _adminSelectors() private pure returns (bytes4[] memory selectors) {
        selectors = new bytes4[](1);
        selectors[0] = FarmAdminFacet.setFarmingPaused.selector;
    }

    function _farmingSelectors() private pure returns (bytes4[] memory selectors) {
        selectors = new bytes4[](6);
        selectors[0] = FarmingFacet.plant.selector;
        selectors[1] = FarmingFacet.harvest.selector;
        selectors[2] = FarmingFacet.harvestCollection.selector;
        selectors[3] = FarmingFacet.farmEconomy.selector;
        selectors[4] = FarmingFacet.projectSupport.selector;
        selectors[5] = FarmingFacet.supplyProject.selector;
    }

    function _viewSelectors() private pure returns (bytes4[] memory selectors) {
        selectors = new bytes4[](4);
        selectors[0] = FarmViewFacet.farmConfig.selector;
        selectors[1] = FarmViewFacet.getPlot.selector;
        selectors[2] = FarmViewFacet.getCropToken.selector;
        selectors[3] = FarmViewFacet.getCropTokens.selector;
    }

    function _saleSelectors() private pure returns (bytes4[] memory selectors) {
        selectors = new bytes4[](4);
        selectors[0] = LandSaleFacet.buyRegions.selector;
        selectors[1] = LandSaleFacet.getRegions.selector;
        selectors[2] = LandSaleFacet.saleProceeds.selector;
        selectors[3] = LandSaleFacet.withdrawSaleProceeds.selector;
    }

    function _atlasSelectors() private pure returns (bytes4[] memory selectors) {
        selectors = new bytes4[](6);
        selectors[0] = AtlasFacet.setCatalogRoot.selector;
        selectors[1] = AtlasFacet.catalogRoot.selector;
        selectors[2] = AtlasFacet.atlasRegionCount.selector;
        selectors[3] = AtlasFacet.getAtlasPage.selector;
        selectors[4] = AtlasFacet.getRegionGeometry.selector;
        selectors[5] = AtlasFacet.getPurchasedRegions.selector;
    }

    function _villageSelectors() private pure returns (bytes4[] memory selectors) {
        selectors = new bytes4[](17);
        selectors[0] = VillageFacet.getVillage.selector;
        selectors[1] = VillageFacet.establishVillage.selector;
        selectors[2] = VillageFacet.moveVillageWorker.selector;
        selectors[3] = VillageFacet.buildVillage.selector;
        selectors[4] = VillageFacet.sowVillageField.selector;
        selectors[5] = VillageFacet.harvestVillageField.selector;
        selectors[6] = VillageFacet.getVillageOrders.selector;
        selectors[7] = VillageFacet.removeVillageStructure.selector;
        selectors[8] = VillageFacet.buildVillageStadium.selector;
        selectors[9] = VillageFacet.getVillageArenas.selector;
        selectors[10] = VillageFacet.buildVillageArena.selector;
        selectors[11] = VillageFacet.removeVillageArena.selector;
        selectors[12] = VillageFacet.expandVillageStadium.selector;
        selectors[13] = VillageFacet.buildAndSowVillageField.selector;
        selectors[14] = VillageFacet.buyRegionAndBuild.selector;
        selectors[15] = VillageFacet.establishAndBuild.selector;
        selectors[16] = VillageFacet.collectVillageCrops.selector;
    }

    function _createCropTokens() private {
        // The IDs follow PepperVariety in the game client. Append new IDs in a new version.
        string[VARIETY_COUNT] memory names = [
            "Kapia Pepper", "Long Green Pepper", "Charleston Pepper", "Bell Pepper",
            "Paste Pepper", "Hot Pepper", "Sweet Pepper", "Jalapeno Pepper",
            "Habanero Pepper", "Chili Pepper", "Hungarian Pepper", "Purple Pepper"
        ];
        string[VARIETY_COUNT] memory symbols = [
            "PFKAP", "PFLNG", "PFCHA", "PFBEL", "PFPST", "PFHOT",
            "PFSWT", "PFJAL", "PFHAB", "PFCHI", "PFHUN", "PFPUR"
        ];
        FarmStorage.Layout storage farm = FarmStorage.layout();
        for (uint8 id; id < VARIETY_COUNT; ++id) {
            address token = address(new PepperCropToken(id, names[id], symbols[id]));
            farm.tokens[id] = token;
            emit CropTokenCreated(id, token);
        }
    }
}
