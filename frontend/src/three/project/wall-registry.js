export function createWallRegistry() {
    const wallDataMap = new Map();
    const adjacencyMap = new Map();
    const wallMeshMap = new Map();

    function getPointKey(point) {
        return `${point.gridX}:${point.gridY}:${point.gridZ}`;
    }

    function registerWall(wallData, mesh) {
        wallDataMap.set(wallData.id, wallData);
        wallMeshMap.set(wallData.id, mesh);

        const pointKeys = [
            getPointKey(wallData.startPoint),
            getPointKey(wallData.endPoint)
        ];

        for (const pointKey of pointKeys) {
            if (!adjacencyMap.has(pointKey)) {
                adjacencyMap.set(pointKey, new Set());
            }

            adjacencyMap.get(pointKey).add(wallData.id);
        }
    }

    function getWallData(wallId) {
        return wallDataMap.get(wallId);
    }

    function getWallMesh(wallId) {
        return wallMeshMap.get(wallId);
    }

    function getAdjacentWalls(wallData) {
        const startKey = getPointKey(wallData.startPoint);
        const endKey = getPointKey(wallData.endPoint);

        const previousWallId = [...(adjacencyMap.get(startKey) ?? [])]
            .find(id => id !== wallData.id);

        const nextWallId = [...(adjacencyMap.get(endKey) ?? [])]
            .find(id => id !== wallData.id);

        return {
            previousWall: wallDataMap.get(previousWallId) ?? null,
            nextWall: wallDataMap.get(nextWallId) ?? null
        };
    }

    function clearWalls() {
        wallDataMap.clear();
        adjacencyMap.clear();
        wallMeshMap.clear();
    }

    function getPointKey(point) {
        return `${point.gridX}:${point.gridY}:${point.gridZ}`;
    }

    /* 언제쩍에 누군가가 찍어놓은 점에 찍었는지 */
    function findExistingPoint(point) {
        const pointKey = getPointKey(point);

        return adjacencyMap.has(pointKey)
            ? { ...point }
            : undefined;
    }

    return {
        registerWall,
        getWallData,
        getWallMesh,
        getAdjacentWalls,
        clearWalls,
        findExistingPoint
    };
}