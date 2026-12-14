import * as THREE from 'three';

import { createBuildToolInstance } from '../assets/build-tool-assets.js';
import { createStructureInstance } from '../assets/structure-assets.js';
import { HOVER_ROOF_SPHERE_RADIUS, ROOF_ANGLE } from '../config.js';

/* 로컬 저장소 */
import { 
    addObject, 
    addPlatformMesh,
    getObjectsByType
} from "../project/project-state.js";




export function createRoofTool({
    scene,
    gridSize,
    onObjectCreateStart,
    onObjectCreateTransform,
    onObjectCreateEnd
}){
    /* 빈 변수들 */
    let currentStartPoint;
    let currentHoverPoint;

    let roofPrismMesh;
    let roofPrismMeshId;
    let nearestParentObjectId;


    /* 가시적 도구 객체들 */
    const hoverRoofDot = createBuildToolInstance('hover-roof-dot');
    hoverRoofDot.visible = false;
    scene.add(hoverRoofDot);


    /* 그냥 일 때: 커서 추적 */
    function updateHoverPoint(gridX, gridZ, gridY){
        currentHoverPoint = { gridX, gridZ, gridY };

        /* 지붕 생성 전: 커서만 표현 */
        if(!currentStartPoint){
            updateHoverRoofDot(gridX, gridZ, gridY);
            return;
        }      

        /* 지붕 생성 중: 가시적 지붕 모형 표현 */
        updateRoofPrism();
    }


    /* 클릭 할 때: 확정 */
    function confirmPoint(gridX, gridZ, gridY){
        currentHoverPoint = { gridX, gridZ, gridY };

        /* 첫 번째 클릭: mesh를 생성한다 */
        if(!currentStartPoint){
            currentStartPoint = currentHoverPoint;
            
            roofPrismMesh = createStructureInstance('roof-prism');
            roofPrismMesh.visible = false;
            scene.add(roofPrismMesh);

            /* 가장 가까운 플랫폼: 지붕 mesh의 부모가 됨 */
            nearestParentObjectId = findNearestPlatformId(currentStartPoint);
            
            /* 소켓에 전송: 오브젝트 생성 시작 */
            roofPrismMeshId = crypto.randomUUID();
            onObjectCreateStart?.({ 
                objectId: roofPrismMeshId, 
                parentObjectId: nearestParentObjectId
            });

            return;
        }
        
        /* 두 번째 클릭: 지붕 확정 */
        return commitCurrentBuildParts();
    }


    /* 도구 감추기 */
    function hide(){
        hoverRoofDot.visible = false;
    }


    function updateHoverRoofDot(gridX, gridZ, gridY){
        hoverRoofDot.position.set(
            gridX * gridSize,
            (gridY * 0.1) + HOVER_ROOF_SPHERE_RADIUS,
            gridZ * gridSize            
        );

        hoverRoofDot.visible = true;
    }

    /* 실시간 지붕 형태 변형 함수 */
    function updateRoofPrism(){
        const prismData = createPrismData(currentStartPoint, currentHoverPoint);

        /* 실제 변형은 이 함수에서 */
        if(roofPrismMesh){
            doPrismTransform(roofPrismMesh, prismData);
            roofPrismMesh.visible = true;

            /* 소켓에 전송: 오브젝트 생성 중 */
            onObjectCreateTransform?.({
                objectId: roofPrismMeshId,
                parentObjectId: nearestParentObjectId,
                data: {
                    id: roofPrismMeshId,
                    type: "roof",
                    data: prismData
                }
            });
        }
    }

    function createPrismData(startPoint, endPoint){
        const startWorldX = startPoint.gridX * gridSize;
        const startWorldZ = startPoint.gridZ * gridSize;
        
        const endWorldX = endPoint.gridX * gridSize;
        const endWorldZ = endPoint.gridZ * gridSize;

        const width = Math.abs(startWorldX - endWorldX);
        const length = Math.abs(startWorldZ - endWorldZ);

        return {
            id: crypto.randomUUID(),

            startPoint: { ...startPoint },
            endPoint: { ...endPoint },

            midX: (startWorldX + endWorldX) / 2,
            midZ: (startWorldZ + endWorldZ) / 2,
            baseY: startPoint.gridY * 0.1,

            width,
            length,

            materialId: 'default-roof'
        };
    }

    /* 건설 확정: hover 객체 없애고 실제 모형 넣기 */
    function commitCurrentBuildParts(){
        const prismData = createPrismData(currentStartPoint, currentHoverPoint);
        doPrismTransform(roofPrismMesh, prismData);

        /* 초기화: 다음에 또 생성 가능하도록 */
        currentStartPoint = null;
        currentHoverPoint = null;

        /* 로컬에 등록 */
        addObject({ type: "roof", data: prismData}, roofPrismMeshId );
        roofPrismMesh.userData.objectId = roofPrismMeshId;

        /* 소켓에 전송: 오브젝트 생성 종료 */
        onObjectCreateEnd?.({
            objectId: roofPrismMeshId,
            parentObjectId: nearestParentObjectId,
            data: {
                id: roofPrismMeshId,
                type: "roof",
                data: prismData
            }
        });

        return {
            roofPrismMesh,
            prismData
        };
    }

    /* 가장 가까운 플랫폼 찾기 */
    function findNearestPlatformId(point) {
        const worldPoint = new THREE.Vector3(
            point.gridX * gridSize,
            point.gridY * 0.1,
            point.gridZ * gridSize
        );

        let nearestPlatform;
        let nearestDistance = Infinity;
        const platforms = getObjectsByType('platform');

        for (const platform of platforms) {
            const { midX, midZ, width, length } = platform.data;
            const distanceX = Math.max( Math.abs(worldPoint.x - midX) - width / 2, 0 );
            const distanceZ = Math.max( Math.abs(worldPoint.z - midZ) - length / 2, 0);
            const distance = Math.hypot(distanceX, distanceZ);

            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearestPlatform = platform;
            }
        }

        return nearestPlatform?.objectId ?? null;
    }

    return {
        updateHoverPoint,
        confirmPoint,
        hide
    }
}


export function loadRoof(scene, data, objectId){
    const mesh = createStructureInstance('roof-prism');
    doPrismTransform(mesh, data);
    
    mesh.userData.objectId = addObject({
        type: "roof",
        data: data
    }, objectId);

    addPlatformMesh(mesh);
    scene.add(mesh);
}


/* 공통 함수 */
export function doPrismTransform(mesh, prismData){
    /* 각도 기준 높이 설정 */
    const roofHeight = getRoofHeight(prismData.width);

    mesh.position.set(
        prismData.midX,
        prismData.baseY,
        prismData.midZ
    );

    mesh.scale.set(
        prismData.width, 
        roofHeight, 
        prismData.length
    );
    mesh.visible = true;
}

function getRoofHeight(width) {
    const angle = THREE.MathUtils.degToRad(ROOF_ANGLE);

    return (width / 2) * Math.tan(angle);
}