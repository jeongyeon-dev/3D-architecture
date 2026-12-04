import { WALL_HEIGHT, GRID_SIZE_M, WALL_THICKNESS } from '../config.js';

import { createBuildToolInstance } from '../assets/build-tool-assets.js';
import { createStructureInstance, createWallGeometry } from '../assets/structure-assets.js';
import { calculateMiterWall } from './utils/miter-calculator.js';
import { snapHoverPoint } from './utils/snapper.js';

import { addObject, getObjectsByType } from "../project/project-state.js";


export function createWallTool({
    scene,
    gridSize
}){
    /* 인접 벽 정보를 저장하는 자료구조 */
    const wallDataMap = new Map();       // wallId → wallData
    const adjacencyMap = new Map();      // pointKey → Set<wallId>
    const wallMeshMap = new Map();       // wallId → Mesh

    /* 변수 및 객체들 */  
    let previousPoint;
    let currentPoint;

    let currentWallData;
    let previousWallData;

    let currentWallMesh;

    /* 다음 객체를 생성한다:
       벽 건설 봉
       벽 건설 면 */
    const hoverWallPole = createBuildToolInstance('hover-wall-pole');
    const hoverWallFace = createBuildToolInstance('hover-wall-face');

    hoverWallPole.visible = false;
    
    scene.add(hoverWallPole);

    function hide() {
        hoverWallPole.visible = false;
    }

    /* 그냥 일 때: 커서 추적 */
    function updateHoverPoint(gridX, gridZ, gridY){
        /* snap 적용 */
        const lastPoint = previousPoint;

        let snappedPoint = {
            gridX,
            gridZ,
            gridY
        };

        if(lastPoint){
            snappedPoint = snapHoverPoint(lastPoint, gridX, gridZ, gridY);
        }

        currentPoint = snappedPoint;
        updateHoverWallPole(
            snappedPoint.gridX, 
            snappedPoint.gridZ, 
            snappedPoint.gridY
        );
        updateCurrentWallFace(snappedPoint.gridY);
    }


    /* 클릭 할 때: 확정 */
    function confirmPoint(gridX, gridZ, gridY){
        /* 현 좌표를 클릭한 좌표로 저장 */
        const clickedPoint = currentPoint
            ? { ...currentPoint }
            : { gridX, gridZ, gridY };

        
        /* 사전에 앞서 이미 존재한 지점인지 확인 */
        const existingPoint = findExistingPoint(clickedPoint);    
        

        /* 첫 번째 클릭: previousPoint에 등록 */
        if (!previousPoint) {
            previousPoint = { ...clickedPoint };
            if(currentWallMesh == null){
                currentWallMesh = createStructureInstance('wall-face', null);
                scene.add(currentWallMesh);
            }
            return;
        }
            
        /* 두 번째 이상 클릭: previous + current + next? => 벽 생성 */
        if(previousPoint && !isSamePoint(previousPoint, clickedPoint)){
            currentWallData = createWallData(previousPoint, clickedPoint);
            const { previousWall, nextWall } = getAdjacentWalls(currentWallData);
            const currentMiterWallData = calculateMiterWall(
                    previousWall, 
                    currentWallData, 
                    nextWall, 
                    GRID_SIZE_M, 
                    WALL_THICKNESS
                );
            let wall = createStructureInstance('wall-face', currentMiterWallData); 
            
            /* 벽 등록 => 인접 벽 수정 => 바톤 터치 */
            registerWall(currentWallData, wall);
            updateWallAndAdjacent(currentWallData);
            previousWallData = currentWallData;                     
            
            scene.add(wall);
        }

        /* 마지막 클릭: 기존 벽 점과 동일한 점에 찍었을 경우 */
        if(existingPoint){
            previousPoint = undefined;
            currentPoint = undefined;

            hide();
            return { 
                finished: true 
            };
        }


        previousPoint = currentPoint;
        return { finished: false }
    }



    /* 벽 건설 봉을 지속적으로 바꾸기 */
    function updateHoverWallPole(gridX, gridZ, gridY){
        hoverWallPole.position.set(
            gridX * gridSize,
            gridY * 0.1,
            gridZ * gridSize          
        );

        hoverWallPole.visible = true;
    }

    /* 현재 벽 면을 지속적으로 바꾸기 */
    function updateCurrentWallFace(){
        const segment = getCurrentSegment();
        if (!segment) {
            if (currentWallMesh) {
                currentWallMesh.visible = false;
            }
            return;
        }
        
        const currentWallData = createWallData(segment.startPoint,segment.endPoint);

        /* 기하학적 정보 처리 */
        doWallTransform(currentWallData);
    }
    
    /* 바로 이전의 실제 지점 불러오기 */
    function getLastConfirmedPoint() {
        // confirmedPoints.at(-1)
        return ;
    }

    /* 바로 이전 - 현재 후보 간의 점 간격(segment) 불러오기 */
    function getCurrentSegment() {
        if (!previousPoint || !currentPoint|| isSamePoint(previousPoint, currentPoint)) {
            return undefined;
        }

        return {
            startPoint: previousPoint,
            endPoint: currentPoint
        };
    }

    /* 실시간: 벽 mesh 변형 함수 */
    function doWallTransform(currentWallData){
        currentWallMesh.visible = true;
        const { previousWall, nextWall } = getAdjacentWalls(currentWallData);

        updateWallGeometry(
            currentWallData,
            currentWallMesh
        );

        if (previousWall) {
            updateWallGeometry(
                previousWall,
                wallMeshMap.get(previousWall.id),
                currentWallData
            );
        }

        if (nextWall) {
            updateWallGeometry(
                nextWall,
                wallMeshMap.get(nextWall.id),
                currentWallData
            );
        }
    }

    /* 벽 좌표 데이터 생성기*/
    function createWallData(startPoint, endPoint) {
        const startWorldX = startPoint.gridX * gridSize;
        const startWorldZ = startPoint.gridZ * gridSize;
        const startWorldY = startPoint.gridY * 0.1;
        
        const endWorldX = endPoint.gridX * gridSize;
        const endWorldZ = endPoint.gridZ * gridSize;
        const endWorldY = endPoint.gridY * 0.1;

        const dx = endWorldX - startWorldX;
        const dz = endWorldZ - startWorldZ;

        return {
            id: crypto.randomUUID(),

            startPoint: { ...startPoint },
            endPoint: { ...endPoint },

            midX: (startWorldX + endWorldX) / 2,
            midZ: (startWorldZ + endWorldZ) / 2,
            midY: (startWorldY + endWorldY) / 2,

            wallLength: Math.hypot(dx, dz),
            rotationY: -Math.atan2(dz, dx),

            height: WALL_HEIGHT,
            materialId: 'default-wall'
        };
    }

    /* 겹치는 봉 위치인지 확인하기 */
    function isSamePoint(a, b) {
        return (
            a.gridX === b.gridX &&
            a.gridZ === b.gridZ &&
            a.gridY === b.gridY
        );
    }
  
    /* 내부 데이터 가져오기 함수 */
    function getWallData(){
        const data = getObjectsByType('wall-data');
        return data.flatMap(object => object.data);
    }



    /** 인접 벽을 찾고 mesh를 재계산 하는 함수들 **/
    function updateWallGeometry(
        wallData, 
        wallMesh, 
        hoverWall = null
    ) {
        let  { previousWall, nextWall } = getAdjacentWalls(wallData);

        if (hoverWall) {
            const touchesStart =
                isSamePoint(wallData.startPoint, hoverWall.startPoint) ||
                isSamePoint(wallData.startPoint, hoverWall.endPoint);

            const touchesEnd =
                isSamePoint(wallData.endPoint, hoverWall.startPoint) ||
                isSamePoint(wallData.endPoint, hoverWall.endPoint);

            if (touchesStart) previousWall = hoverWall;
            if (touchesEnd) nextWall = hoverWall;
        }

        const miterData = calculateMiterWall(
            previousWall,
            wallData,
            nextWall,
            GRID_SIZE_M,
            WALL_THICKNESS
        );

        const nextGeometry = createWallGeometry(miterData);

        wallMesh.geometry.dispose();
        wallMesh.geometry = nextGeometry;
        wallMesh.visible = true;
    }

    /* 인접 벽 mesh 함께 변형 */
    function updateWallAndAdjacent(currentWallData) {
        const {
            previousWall,
            nextWall
        } = getAdjacentWalls(currentWallData);

        updateWallGeometry(
            currentWallData,
            wallMeshMap.get(currentWallData.id)
        );

        if (previousWall) {
            updateWallGeometry(
                previousWall,
                wallMeshMap.get(previousWall.id)
            );
        }

        if (nextWall) {
            updateWallGeometry(
                nextWall,
                wallMeshMap.get(nextWall.id)
            );
        }
    }


    /** 인접 벽 자료구조 접근 및 활용 함수들 **/
    /* 키 산출하기 */
    function getPointKey(point) {
        return `${point.gridX}:${point.gridY}:${point.gridZ}`;
    }

    /* 벽 등록하기 */
    function registerWall(wallData, wallMesh) {
        const wallId = wallData.id;

        wallDataMap.set(wallId, wallData);
        wallMeshMap.set(wallId, wallMesh);

        const startKey = getPointKey(wallData.startPoint);
        const endKey = getPointKey(wallData.endPoint);

        if (!adjacencyMap.has(startKey)) {
            adjacencyMap.set(startKey, new Set());
        }

        if (!adjacencyMap.has(endKey)) {
            adjacencyMap.set(endKey, new Set());
        }

        adjacencyMap.get(startKey).add(wallId);
        adjacencyMap.get(endKey).add(wallId);
    }

    /* 인접 벽 찾기 */
    function getAdjacentWalls(wallData) {
        const wallId = wallData.id;

        const startKey = getPointKey(wallData.startPoint);
        const endKey = getPointKey(wallData.endPoint);

        const previousWallId = [...(adjacencyMap.get(startKey) ?? [])]
            .find(id => id !== wallId);

        const nextWallId = [...(adjacencyMap.get(endKey) ?? [])]
            .find(id => id !== wallId);

        return {
            previousWall: previousWallId
                ? wallDataMap.get(previousWallId)
                : null,

            nextWall: nextWallId
                ? wallDataMap.get(nextWallId)
                : null
        };
    }

    /* 판별: 기존에 벽이 위치한 꼭지점인지 */
    function findExistingPoint(point) {
        const pointKey = getPointKey(point);

        return adjacencyMap.has(pointKey)
            ? { ...point }
            : undefined;
    }


    return {
        hide,
        updateHoverPoint,
        confirmPoint,
        getLastConfirmedPoint,
        getCurrentSegment,
        getWallData
    }
}


export function loadWall(scene, wallObject){
    /* 벽에 소속된 창문도 함께 가져온다 */
    const { id: objectId, data, windows = [] } = wallObject;
    const mesh = createStructureInstance('wall-face', data);
    
    const id = addObject({
        type: 'wall-face',
        data,
        windows
    }, objectId);

    mesh.userData.objectId = id;

    scene.add(mesh);

    return {
        mesh,
        wallId: id,
        windows
    };
}

/* 벽 구조물 data를 불러오는 로직 */
export function loadWallData(data, objectId){
    addObject({
        type: 'wall-data',
        data: data
    }, objectId);
}
