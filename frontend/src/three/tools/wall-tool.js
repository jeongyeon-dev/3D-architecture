import { WALL_HEIGHT, GRID_SIZE_M, WALL_THICKNESS } from '../config.js';

import { createBuildToolInstance } from '../assets/build-tool-assets.js';
import { createStructureInstance, createWallGeometry } from '../assets/structure-assets.js';
import { calculateMiterWall } from './utils/miter-calculator.js';
import { snapHoverPoint } from './utils/snapper.js';

import { addObject, getObjectsByType } from "../project/project-state.js";


export function createWallTool({
    scene,
    gridSize,
    onObjectCreateStart,
    onObjectCreateTransform,
    onObjectCreateEnd,
    wallRegistry
}){
    /* 변수 및 객체들 */  
    let previousPoint;
    let currentPoint;

    let currentWallData;
    let currentWallMesh;
    let currentWallMeshId;

    let currentRaycastObject;
    let currentParentObjectId;

    /* 다음 객체를 생성한다: 벽 건설 봉 */
    const hoverWallPole = createBuildToolInstance('hover-wall-pole');
    hoverWallPole.visible = false;  
    scene.add(hoverWallPole);

    function hide() {
        hoverWallPole.visible = false;
    }

    /* 그냥 일 때: 커서 추적 */
    function updateHoverPoint(gridX, gridZ, gridY, object){
        /* 현재 raycast되는 오브젝트 */
        currentRaycastObject = object;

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
        const existingPoint = wallRegistry.findExistingPoint(clickedPoint); 
        

        /* 첫 번째 클릭: previousPoint에 등록 */
        if (!previousPoint) {
            previousPoint = { ...clickedPoint };
            
            /* 부모 오브젝트가 무엇인지 확정 */
            currentParentObjectId = currentRaycastObject?.userData?.objectId ?? null;

            if(currentWallMesh == null){
                currentWallMesh = createStructureInstance('wall-face', null);
                scene.add(currentWallMesh);

                /* 소켓에 전송: 생성 시작 */
                currentWallMeshId = crypto.randomUUID()
                onObjectCreateStart?.({ 
                    objectId: currentWallMeshId, 
                    parentObjectId: currentParentObjectId
                });
            }
            return;
        }
            
        /* 두 번째 이상 클릭: previous + current + next? => 벽 생성 */
        if(previousPoint && !isSamePoint(previousPoint, clickedPoint)){
            currentWallData = createWallData(previousPoint, clickedPoint);
            const { previousWall, nextWall } = wallRegistry.getAdjacentWalls(currentWallData);
            const currentMiterWallData = calculateMiterWall(
                    previousWall, 
                    currentWallData, 
                    nextWall, 
                    GRID_SIZE_M, 
                    WALL_THICKNESS
                );
            let wall = createStructureInstance('wall-face', currentMiterWallData); 
            
            /* 벽 등록 => 인접 벽 수정 */
            wallRegistry.registerWall(currentWallData, wall);
            updateWallAndAdjacent(currentWallData);                
            
            scene.add(wall);


            /* 소켓에 전송: 생성 종료 */
            onObjectCreateEnd?.({
                objectId: currentWallMeshId,
                parentObjectId: currentParentObjectId,
                data: {
                    id: currentWallMeshId,
                    type: "wall-face",
                    data: currentWallData
                }
            });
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

        
        /* 소켓에 전송: 생성 시작 */
        currentWallMeshId = crypto.randomUUID()
        onObjectCreateStart?.({ 
            objectId: currentWallMeshId, 
            parentObjectId: currentParentObjectId
        });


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
        doWallTransform(
            currentWallData,
            currentWallMesh,
            wallRegistry
        );

        /* 소켓에 전송: 생성 중 */
        onObjectCreateTransform?.({
            objectId: currentWallMeshId,
            parentObjectId: currentParentObjectId,
            data: {
                id: currentWallMeshId,
                type: "wall-face",
                data: currentWallData
            }
        });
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
        let  { previousWall, nextWall } = wallRegistry.getAdjacentWalls(wallData);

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
        } = wallRegistry.getAdjacentWalls(currentWallData);

        updateWallGeometry(
            currentWallData,
            wallRegistry.getWallMesh(currentWallData.id)
        );

        if (previousWall) {
            updateWallGeometry(
                previousWall,
                wallRegistry.getWallMesh(previousWall.id)
            );
        }

        if (nextWall) {
            updateWallGeometry(
                nextWall,
                wallRegistry.getWallMesh(nextWall.id)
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
            id: currentWallMeshId,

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


    return {
        hide,
        updateHoverPoint,
        confirmPoint,
        getLastConfirmedPoint,
        getCurrentSegment,
        getWallData
    }
}


export function loadWall(
    scene, 
    wallObject
){
    /* endpoint, startpoint로 되어있는 원 데이터로 벽 mesh를 만듦 */
    const { id: objectId, data, windows = [] } = wallObject;
    const mesh = createStructureInstance('wall-face', null);
    
    /* id를 로컬에 등록하기 */
    addObject({
        type: 'wall-face',
        data,
        windows
    }, objectId);

    mesh.userData.objectId = objectId;
    scene.add(mesh);

    return {
        mesh,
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

/* 벽 변형 함수 */
export function doWallTransform(
    currentWallData,
    currentWallMesh,
    wallRegistry
) {
    currentWallMesh.visible = true;

    /* wallRegistry에서 인접 벽 정보를 가져온다 */
    const { previousWall, nextWall } = wallRegistry.getAdjacentWalls(currentWallData);

    /* wallRegistry를 기준으로 인접한 벽들이 있을 경우, 함께 변형을 수행한다 */
    updateWallGeometry(
        currentWallData,
        currentWallMesh,
        wallRegistry
    );

    if (previousWall) {
        updateWallGeometry(
            previousWall,
            wallRegistry.getWallMesh(previousWall.id),
            wallRegistry,
            currentWallData
        );
    }

    if (nextWall) {
        updateWallGeometry(
            nextWall,
            wallRegistry.getWallMesh(nextWall.id),
            wallRegistry,
            currentWallData
        );
    }
}


function updateWallGeometry(
    wallData,
    wallMesh,
    wallRegistry,
    hoverWall = null
) {
    let { previousWall, nextWall } = wallRegistry.getAdjacentWalls(wallData);

    const samePoint = (a, b) =>
        a.gridX === b.gridX &&
        a.gridY === b.gridY &&
        a.gridZ === b.gridZ;

    if (hoverWall) {
        const touchesStart =
            samePoint(wallData.startPoint, hoverWall.startPoint) ||
            samePoint(wallData.startPoint, hoverWall.endPoint);

        const touchesEnd =
            samePoint(wallData.endPoint, hoverWall.startPoint) ||
            samePoint(wallData.endPoint, hoverWall.endPoint);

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
