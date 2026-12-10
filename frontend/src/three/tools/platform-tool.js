import { createBuildToolInstance } from '../assets/build-tool-assets.js';
import { createStructureInstance } from '../assets/structure-assets.js';
import { PLATFORM_HEIGHT } from '../config.js';

import { 
    addObject, 
    addPlatformMesh, 
    getPlatformObjectMeshes 
} from "../project/project-state.js";


export function createPlatformTool({
    scene,
    gridSize,
    onObjectCreateStart,
    onObjectCreateTransform,
    onObjectCreateEnd
}){
    /* 빈 변수들 */
    let currentStartPoint;
    let currentHoverPoint;
    let platformCubeMesh;
    let platformCubeMeshId;


    /* 가시적 도구 객체들 호출 */
    const hoverPlatformPole = createBuildToolInstance('hover-platform-pole');
    hoverPlatformPole.visible = false;
    scene.add(hoverPlatformPole);


    /* 그냥 일 때: 실시간 좌표 갱신 */
    function updateHoverPoint(gridX, gridZ){
        currentHoverPoint = { gridX, gridZ };

        /* 클릭 전 => 시작점 실시간 위치 변경 */
        if(!currentStartPoint){
            updateHoverPlatformPole(gridX, gridZ);
            return;
        }      

        /* 클릭 후 => 큐브 실시간 생성 */
        updateHoverPlatformCube();
    }

    /* 클릭 할 때: 시작 or 확정 수행 */
    function confirmPoint(gridX, gridZ){

        /* 시작: 큐브를 생성한다 */
        if(!currentStartPoint){
            currentStartPoint = { gridX, gridZ };
            platformCubeMesh = createStructureInstance('platform-cube');
            platformCubeMesh.visible = false;
            scene.add(platformCubeMesh);
            
            hoverPlatformPole.visible = false;

            /* 소켓에 전송: 생성 시작 */
            platformCubeMeshId = crypto.randomUUID();
            onObjectCreateStart?.({ 
                objectId: platformCubeMeshId, 
                parentObjectId: null
            });
            return;
        }
        
        /* 확정 */
        return commitCurrentBuildParts();
    }

    /* 도구 감추기 */
    function hide(){
        hoverPlatformPole.visible = false;
    }



    /* 플랫폼 봉 실시간 위치하기 */
    function updateHoverPlatformPole(gridX, gridZ){
        hoverPlatformPole.position.set(
            gridX * gridSize,
            PLATFORM_HEIGHT / 2,
            gridZ * gridSize            
        );

        hoverPlatformPole.visible = true;
    }

    /* 실시간 플랫폼 육면체 변화 수행: 시작 및 끝점으로 육면체 데이터 생성 => mesh에 적용하기 */
    function updateHoverPlatformCube(){
        const cubeData = createCubeData(currentStartPoint, currentHoverPoint);

        doCubeTransform(platformCubeMesh, cubeData);
        platformCubeMesh.visible = true;

        /* 소켓에 전송: 생성 중 */
        onObjectCreateTransform?.({
            objectId: platformCubeMeshId,
            parentObjectId: null,
            data: {
                id: platformCubeMeshId,
                type: "platform",
                data: cubeData
            }
        });
    }

    function createCubeData(startPoint, endPoint){
        const startWorldX = startPoint.gridX * gridSize;
        const startWorldZ = startPoint.gridZ * gridSize;
        const endWorldX = endPoint.gridX * gridSize;
        const endWorldZ = endPoint.gridZ * gridSize;

        return {
            startPoint: { ...startPoint },
            endPoint: { ...endPoint },

            midX: (startWorldX + endWorldX) / 2,
            midZ: (startWorldZ + endWorldZ) / 2,

            width: Math.abs(startWorldX - endWorldX),
            length: Math.abs(startWorldZ - endWorldZ),
            height: PLATFORM_HEIGHT,
            
            materialId: 'default-platform'
        };
    }

    /* 건설 확정: hover 객체 없애고 실제 모형 넣기 */
    function commitCurrentBuildParts(){
        /* 실제 모형 데이터 양식 작성 => 저장*/
        const cubeData = createCubeData(currentStartPoint, currentHoverPoint);
        addObject({ type: "platform", data: cubeData}, platformCubeMeshId);

        addPlatformMesh(platformCubeMesh);
        platformCubeMesh.userData.objectId = platformCubeMeshId;

        currentStartPoint = null;
        currentHoverPoint = null;

        /* 소켓에 전송: 생성 종료 */
        onObjectCreateEnd?.({
            objectId: platformCubeMeshId,
            parentObjectId: null,
            data: {
                id: platformCubeMeshId,
                type: "platform",
                data: cubeData
            }
        });

        return {
            platformCubeMesh,
            cubeData
        };
    }

    function getPlatformMeshes() {
        return getPlatformObjectMeshes();
    }

    return {
        updateHoverPoint,
        confirmPoint,
        hide,
        getPlatformMeshes
    }
}


export function loadPlatform(scene, data, objectId){
    const mesh = createStructureInstance('platform-cube');
    doCubeTransform(mesh, data);
    
    mesh.userData.objectId = addObject({
        type: "platform",
        data: data
    }, objectId);

    addPlatformMesh(mesh);
    scene.add(mesh);
}


/* 공통 함수 */
export function doCubeTransform(mesh, cubeData){
    mesh.position.set(
        cubeData.midX,
        cubeData.height / 2,
        cubeData.midZ
    );

    mesh.scale.set(cubeData.width, 1, cubeData.length);
    mesh.visible = true;
}