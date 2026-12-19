// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

library VillageRoutes {
    uint16 internal constant WIDTH = 13;
    uint16 internal constant SIZE = WIDTH * WIDTH;

    function bit(uint16 cell) internal pure returns (uint256) {
        return uint256(1) << cell;
    }

    function neighbors(uint16 cell) internal pure returns (uint256 result) {
        if (cell % WIDTH > 0) result |= bit(cell - 1);
        if (cell % WIDTH < WIDTH - 1) result |= bit(cell + 1);
        if (cell >= WIDTH) result |= bit(cell - WIDTH);
        if (cell + WIDTH < SIZE) result |= bit(cell + WIDTH);
    }

    function leg(uint16 from, uint16 to) internal pure returns (uint256 result) {
        uint16 step = from / WIDTH == to / WIDTH ? 1 : WIDTH;
        while (from != to) {
            result |= bit(from);
            from = from < to ? from + step : from - step;
        }
        return result | bit(to);
    }

    function shortest(uint16 from, uint256 goals, uint256 blocked) internal pure returns (bytes memory) {
        uint256 allowedGoals = goals & ~blocked;
        if (allowedGoals == 0) return "";
        bytes memory parents = new bytes(SIZE);
        bytes memory queue = new bytes(SIZE);
        queue[0] = bytes1(uint8(from));
        blocked |= bit(from);
        uint16 tail = 1;

        for (uint16 head; head < tail; ++head) {
            uint16 cell = uint8(queue[head]);
            if (allowedGoals & bit(cell) != 0) return _path(parents, from, cell);

            uint16[4] memory next = [
                cell >= WIDTH ? cell - WIDTH : SIZE,
                cell % WIDTH < WIDTH - 1 ? cell + 1 : SIZE,
                cell + WIDTH < SIZE ? cell + WIDTH : SIZE,
                cell % WIDTH > 0 ? cell - 1 : SIZE
            ];
            for (uint16 index; index < next.length; ++index) {
                uint16 candidate = next[index];
                uint256 candidateBit = bit(candidate);
                if (candidate == SIZE || blocked & candidateBit != 0) continue;
                blocked |= candidateBit;
                parents[candidate] = bytes1(uint8(cell));
                queue[tail++] = bytes1(uint8(candidate));
            }
        }
        return "";
    }

    function _path(bytes memory parents, uint16 from, uint16 to) private pure returns (bytes memory result) {
        uint256 count = 1;
        for (uint16 cell = to; cell != from; cell = uint8(parents[cell])) ++count;
        result = new bytes(count);
        while (to != from) {
            result[--count] = bytes1(uint8(to));
            to = uint8(parents[to]);
        }
        result[0] = bytes1(uint8(from));
    }
}
