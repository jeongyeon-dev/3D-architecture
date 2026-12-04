/* 최종 반환값 형태는 다음과 같다:
   [
       {
           wallId: '벽 ID',

           startLeft:  { x, z },
           startRight: { x, z },

           endLeft:    { x, z },
           endRight:   { x, z }
       }
   ] */

/* 
 * 4가지 경우가 가능하다:
 * previousWall 없음 + nextWall 없음 → 양쪽 직각
 * previousWall 있음 + nextWall 없음 → 시작 Miter, 끝 직각
 * previousWall 없음 + nextWall 있음 → 시작 직각, 끝 Miter
 * previousWall 있음 + nextWall 있음 → 양쪽 Miter  
 */
export function calculateMiterWall(
    previousWall,
    currentWall,
    nextWall,
    gridSize,
    wallThickness
) {
    const startJoin = previousWall
        ? calculateMiterJoin(
            previousWall,
            currentWall,
            currentWall.startPoint,
            gridSize,
            wallThickness
        )
        : calculateStraightEnd(
            currentWall,
            currentWall.startPoint,
            gridSize,
            wallThickness
        );

    const endJoin = nextWall
        ? calculateMiterJoin(
            currentWall,
            nextWall,
            currentWall.endPoint,
            gridSize,
            wallThickness
        )
        : calculateStraightEnd(
            currentWall,
            currentWall.endPoint,
            gridSize,
            wallThickness
        );

    return {
        wallId: currentWall.id,
        baseY: currentWall.midY,

        startLeft: startJoin.leftPoint,
        startRight: startJoin.rightPoint,

        endLeft: endJoin.leftPoint,
        endRight: endJoin.rightPoint
    };
}


/* 보조 함수들 */
function calculateStraightEnd(
    wallData,
    point,
    gridSize,
    wallThickness
) {
    const direction = getWallDirection(
        wallData,
        gridSize
    );

    const normal = getWallNormal(direction);
    const halfThickness = wallThickness / 2;

    const worldPoint = {
        x: point.gridX * gridSize,
        z: point.gridZ * gridSize
    };

    return {
        leftPoint: {
            x: worldPoint.x + normal.x * halfThickness,
            z: worldPoint.z + normal.z * halfThickness
        },

        rightPoint: {
            x: worldPoint.x - normal.x * halfThickness,
            z: worldPoint.z - normal.z * halfThickness
        }
    };
}

/* 두 벽 간의 교차점을 구하는 함수 */
function calculateMiterJoin(
    wallA,
    wallB,
    jointPoint,
    gridSize,
    wallThickness
) {
    const halfThickness = wallThickness / 2;

    const directionA = getWallDirection(wallA, gridSize);
    const directionB = getWallDirection(wallB, gridSize);

    const normalA = getWallNormal(directionA);
    const normalB = getWallNormal(directionB);

    const jointWorld = {
        x: jointPoint.gridX * gridSize,
        z: jointPoint.gridZ * gridSize
    };

    const leftLineA = {
        x: jointWorld.x + normalA.x * halfThickness,
        z: jointWorld.z + normalA.z * halfThickness
    };

    const leftLineB = {
        x: jointWorld.x + normalB.x * halfThickness,
        z: jointWorld.z + normalB.z * halfThickness
    };

    const rightLineA = {
        x: jointWorld.x - normalA.x * halfThickness,
        z: jointWorld.z - normalA.z * halfThickness
    };

    const rightLineB = {
        x: jointWorld.x - normalB.x * halfThickness,
        z: jointWorld.z - normalB.z * halfThickness
    };

    const leftPoint = intersectLines(
        leftLineA,
        directionA,
        leftLineB,
        directionB
    );

    const rightPoint = intersectLines(
        rightLineA,
        directionA,
        rightLineB,
        directionB
    );

    /* 두 벽이 직선이라면? => 교차점 없음 */
    if (!leftPoint || !rightPoint) {
        return {
            leftPoint: leftLineA,
            rightPoint: rightLineA
        };
    }

    return {
        leftPoint,
        rightPoint
    };
}

function intersectLines(
    pointA,
    directionA,
    pointB,
    directionB
) {
    const denominator =
        directionA.x * directionB.z -
        directionA.z * directionB.x;

    if (Math.abs(denominator) < 0.000001) {
        return undefined;
    }

    const differenceX = pointB.x - pointA.x;
    const differenceZ = pointB.z - pointA.z;

    const distance =
        (
            differenceX * directionB.z -
            differenceZ * directionB.x
        ) / denominator;

    return {
        x: pointA.x + directionA.x * distance,
        z: pointA.z + directionA.z * distance
    };
}

function getWallDirection(wallData, gridSize) {
    const dx =
        (wallData.endPoint.gridX -
         wallData.startPoint.gridX) * gridSize;

    const dz =
        (wallData.endPoint.gridZ -
         wallData.startPoint.gridZ) * gridSize;

    const length = Math.hypot(dx, dz);

    if (length === 0) {
        throw new Error('길이가 0인 벽입니다.');
    }

    return {
        x: dx / length,
        z: dz / length
    };
}

function getWallNormal(direction) {
    return {
        x: -direction.z,
        z: direction.x
    };
}

function isSamePoint(pointA, pointB) {
    return (
        pointA.gridX === pointB.gridX &&
        pointA.gridZ === pointB.gridZ
    );
}
