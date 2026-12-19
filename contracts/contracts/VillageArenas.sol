// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

library VillageArenas {
    uint256 private constant SCALE = 1_000_000;
    uint256 private constant METRES_PER_DEGREE = 111_195;

    struct Bounds {
        int32 west;
        int32 south;
        int32 east;
        int32 north;
    }

    function bounds(int32 lng, int32 lat, uint256 halfWidth, uint256 halfDepth)
        internal pure returns (Bounds memory)
    {
        uint256 radians = uint256(int256(lat < 0 ? -lat : lat)) * 3_141_593 / 180_000_000;
        uint256 square = radians * radians / SCALE;
        uint256 term = square / 2;
        int256 cosine = int256(SCALE) - int256(term);
        term = term * square / (12 * SCALE);
        cosine += int256(term);
        term = term * square / (30 * SCALE);
        cosine -= int256(term);
        term = term * square / (56 * SCALE);
        cosine += int256(term);

        uint256 divisor = METRES_PER_DEGREE * uint256(cosine);
        int32 dx = int32(int256((halfWidth * SCALE * SCALE + divisor - 1) / divisor));
        int32 dy = int32(int256((halfDepth * SCALE + METRES_PER_DEGREE - 1) / METRES_PER_DEGREE));
        return Bounds(lng - dx, lat - dy, lng + dx, lat + dy);
    }

    function overlaps(Bounds memory a, Bounds memory b) internal pure returns (bool) {
        return a.west < b.east && b.west < a.east && a.south < b.north && b.south < a.north;
    }
}
