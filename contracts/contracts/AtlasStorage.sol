// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @dev The leading STOP makes the remaining deployed bytecode inert data.
contract BoundaryChunk {
    constructor(bytes memory data) {
        bytes memory code = bytes.concat(hex"00", data);
        assembly ("memory-safe") {
            return(add(code, 32), mload(code))
        }
    }
}

library AtlasStorage {
    bytes32 private constant SLOT = keccak256("pepper.farm.atlas.v1");
    uint256 private constant CHUNK_SIZE = 20_000;
    uint256 internal constant MAX_BOUNDARY_SIZE = 95_000;

    struct Region {
        string name;
        bytes32 parentId;
        int32[6] coordinates;
        address[] chunks;
        uint32 length;
        uint32 soldChildren;
    }

    struct Layout {
        bytes32[] ids;
        mapping(bytes32 => Region) regions;
        bytes32 catalogRoot;
        mapping(address => bytes32[]) ownedIds;
    }

    function layout() internal pure returns (Layout storage atlas) {
        bytes32 slot = SLOT;
        assembly ("memory-safe") {
            atlas.slot := slot
        }
    }

    function storeGeometry(Region storage region, bytes calldata geo) internal {
        region.length = uint32(geo.length);
        for (uint256 offset; offset < geo.length; offset += CHUNK_SIZE) {
            uint256 end = offset + CHUNK_SIZE;
            if (end > geo.length) end = geo.length;
            region.chunks.push(address(new BoundaryChunk(geo[offset:end])));
        }
    }
}
