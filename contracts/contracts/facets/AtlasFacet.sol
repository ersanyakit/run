// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {OwnableInternal} from "@solidstate/contracts/access/ownable/OwnableInternal.sol";
import {AtlasStorage} from "../AtlasStorage.sol";

contract AtlasFacet is OwnableInternal {
    error InvalidCatalogRoot();
    error BoundaryNotPublished(bytes32 id);

    event CatalogRootConfigured(bytes32 indexed root);

    struct CatalogEntry {
        bytes32 id;
        bytes32 parentId;
        string name;
        int32[6] coordinates;
    }

    function setCatalogRoot(bytes32 root) external onlyOwner {
        if (root == bytes32(0)) revert InvalidCatalogRoot();
        AtlasStorage.layout().catalogRoot = root;
        emit CatalogRootConfigured(root);
    }

    function catalogRoot() external view returns (bytes32) {
        return AtlasStorage.layout().catalogRoot;
    }

    function getPurchasedRegions(address buyer) external view returns (bytes32[] memory) {
        return AtlasStorage.layout().ownedIds[buyer];
    }

    function atlasRegionCount() external view returns (uint256) {
        return AtlasStorage.layout().ids.length;
    }

    function getAtlasPage(uint256 start, uint256 limit) external view returns (CatalogEntry[] memory entries) {
        AtlasStorage.Layout storage atlas = AtlasStorage.layout();
        uint256 total = atlas.ids.length;
        if (start >= total) return new CatalogEntry[](0);
        uint256 length = total - start;
        if (length > limit) length = limit;
        entries = new CatalogEntry[](length);
        for (uint256 i; i < length; ++i) {
            bytes32 id = atlas.ids[start + i];
            AtlasStorage.Region storage region = atlas.regions[id];
            entries[i] = CatalogEntry(id, region.parentId, region.name, region.coordinates);
        }
    }

    function getRegionGeometry(bytes32 id) external view returns (bytes memory geometry) {
        AtlasStorage.Region storage region = AtlasStorage.layout().regions[id];
        if (region.length == 0) revert BoundaryNotPublished(id);
        geometry = new bytes(region.length);
        uint256 offset;
        for (uint256 i; i < region.chunks.length; ++i) {
            address chunk = region.chunks[i];
            uint256 amount = chunk.code.length - 1;
            assembly ("memory-safe") {
                extcodecopy(chunk, add(add(geometry, 32), offset), 1, amount)
            }
            offset += amount;
        }
    }
}
