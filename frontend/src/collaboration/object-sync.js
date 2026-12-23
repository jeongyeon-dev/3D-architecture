import * as THREE from 'three';

import { sendSocketMessage } from "./project-socket";


/* mesh 생성하기 */
import { createStructureInstance } from "../three/assets/structure-assets.js";

/* mesh 변형하기 */
import { doPrismTransform } from "../three/tools/roof-tool";
import { doCubeTransform } from "../three/tools/platform-tool.js";
import { doWallTransform } from "../three/tools/wall-tool.js";

/* mesh를 로컬과 동기화 하기 */
import { 
    getObject,
    addObject,
    addPlatformMesh
} from "../three/project/project-state.js";

/* gizmo 동기화용 */
import { updateGizmoPosition } from "../three/tools/utils/selection.js";


import { GRID_SIZE_M } from '../three/config.js';



/*** 오브젝트 변형 로직 ***/
/** 발신부 **/
/* 오브젝트 클릭 시작 */
export function sendObjectDragStart(projectId, objectId) {
    sendSocketMessage({
        type: 'OBJECT_DRAG_START',
        projectId,
        objectId
    });
}

/* 오브젝트 드래그 중: 변형 계속 */
export function sendObjectTransform(projectId, objectId, data) {
    sendSocketMessage({
        type: 'OBJECT_TRANSFORM',
        projectId,
        objectId,
        data
    });
}

/* 오브젝트 클릭 종료 */
export function sendObjectDragEnd(projectId, objectId, data) {
    sendSocketMessage({
        type: 'OBJECT_DRAG_END',
        projectId,
        objectId,
        data
    });
}


/** 수신부 **/
export function receiveObjectSync(
    scene,
    wallRegistry
) {
    let mesh;

    function receiveObjectDragStart(message) {
        mesh = findObjectMesh(scene, message.object_id);
    }

    function receiveObjectTransform(message) {
        if(mesh != null){
            /* 현재 prism만 될 뿐, 추후 분기를 설정해야 함 */
            doPrismTransform(mesh, message.data);
            updateGizmoPosition(message.data);
        }
    }

    function receiveObjectDragEnd(message) {
        if(mesh != null){
            doPrismTransform(mesh, message.data);
            updateGizmoPosition(message.data);
        
            /* 프론트 상 데이터 반영 필요 */
            const object = getObject(message.object_id);
            object.data = message.data;
        }
    }

    return {
        receiveObjectDragStart,
        receiveObjectTransform,
        receiveObjectDragEnd
    };
}



/*** 오브젝트 생성 로직 ***/
/** 발신부 **/
/* 클릭 1차: 오브젝트 생성 */
export function sendObjectCreateStart(projectId, objectId, parentObjectId) {
    sendSocketMessage({
        type: 'OBJECT_CREATE_START',
        projectId,
        objectId,
        parentObjectId
    });
}

/* 미확정 오브젝트 변형 계속 */
export function sendObjectCreateTransform(projectId, objectId, parentObjectId, data) {
    sendSocketMessage({
        type: 'OBJECT_CREATE_TRANSFORM',
        projectId,
        objectId,
        parentObjectId,
        data
    });
}

/* 클릭 2차: 오브젝트 확정 */
export function sendObjectCreateEnd(projectId, objectId, parentObjectId, data) {
    sendSocketMessage({
        type: 'OBJECT_CREATE_END',
        projectId,
        objectId,
        parentObjectId,
        data
    });
}


/* 수신부 */
export function receiveObjectCreateSync(
    scene, 
    { 
        onPlatformCreated,     
        wallRegistry
    },
) {
    /* 동시에 여러 개를 수신할 수 있음 */
    const creatingMeshes = new Map();

    /* 각각 시작 - 중간 - 끝 함수: 수신할 때마다 호출된다 */
    function receiveObjectCreateStart(message) {
        creatingMeshes.set(message.object_id, null);
    }

    function receiveObjectCreateTransform(message) {        
        /* 받아오는 오브젝트 타입에 따라 적용 */
        const objectId = message.object_id;
        const objectType = message.data.type;
        const objectData = message.data.data;

        
        /* 만약 mesh가 scene에 없을 경우 해당 mesh를 넣는다 */
        let mesh = creatingMeshes.get(objectId);
        
        if (!mesh) {
            switch (objectType) {
                case "platform":
                    mesh = createStructureInstance("platform-cube");
                    scene.add(mesh);
                    break;
                case "wall-face":
                    mesh = createStructureInstance('wall-face', null);
                    scene.add(mesh);
                    break;
                case "roof":
                    mesh = createStructureInstance("roof-prism");
                    scene.add(mesh);
                    break;
            }

            creatingMeshes.set(objectId, mesh);
        }

        /* 여긴 지속 생성 부문 */
        switch (objectType) {
            case "platform":
                doCubeTransform(mesh, objectData);
                break;
            case "wall-face":
                doWallTransform(objectData, mesh, wallRegistry);
                break;
            case "roof":
                doPrismTransform(mesh, objectData);
                break;
        }
    }

    function receiveObjectCreateEnd(message) {
        const objectId = message.object_id;
        const object = message.data;
        const mesh = creatingMeshes.get(objectId);

        if (!mesh) return;

        mesh.userData.objectId = objectId;

        /* 로컬에 추가하고, 임시 전달부(creatingMeshes)에선 삭제 */
        addObject({type: object.type, data: object.data}, objectId);
        creatingMeshes.delete(objectId);

        /* 생성 완료된 object가 플랫폼이라면? => 위에 grid를 그린다 */
        if (object.type === "platform") {
            addPlatformMesh(mesh);
            onPlatformCreated?.(object.data, objectId);
        }
        /* 생성 완료된 object가 벽이라면? => 벽 등록 창고에 넣고, 마지막 변환을 수행한다 */
        if (object.type === "wall-face") {
            wallRegistry.registerWall(object.data, mesh);

            doWallTransform(
                object.data,
                mesh,
                wallRegistry
            );
        }
        /* 생성 완료된 object가 지붕이라면? => 딱히 뭐 없음 */
        if (object.type === "roof") {
            doPrismTransform(
                mesh,
                object.data
            )
        }
    }

    return {
        receiveObjectCreateStart,
        receiveObjectCreateTransform,
        receiveObjectCreateEnd
    };
}



/*** 오브젝트 이동 로직 ***/
/** 발신부 **/
/* Gizmo UI 누르기 시작: 오브젝트 이동 시작 */
export function sendObjectMoveStart(projectId, objectId) {
    sendSocketMessage({
        type: 'OBJECT_MOVE_START',
        projectId,
        objectId
    });
}

/*  Gizmo UI 누르고 드래그: 오브젝트 이동 중 */
export function sendObjectMoveTransform(projectId, objectId, coordinates) {
    sendSocketMessage({
        type: 'OBJECT_MOVE_TRANSFORM',
        projectId,
        objectId,
        data: coordinates
    });
}

/* Gizmo UI 누른 것 떼기: 오브젝트 이동 종료 */
export function sendObjectMoveEnd(projectId, objectId, coordinates) {
    sendSocketMessage({
        type: 'OBJECT_MOVE_END',
        projectId,
        objectId,
        data: coordinates
    });
}



/** 수신부: 현재는 단일 객체만 이동하는 것을 구현한다 **/
export function receiveObjectMoveSync(
    scene,
    { drawGrid, removeGrid },
    wallRegistry
) {
    /* 움직일 대상 객체 */
    let mesh;
    let meshOrigin;
    let objectId;
    let objectType;
    let dataOrigin;
    let movingData;

    function receiveObjectMoveStart(message) {
        objectId = message.object_id;

        const object = getObject(objectId);
        mesh = findObjectMesh(scene, objectId);
        meshOrigin = mesh.position.clone();

        /* 좌표 재 랜더링 하기 위한 변수들 */
        objectType = object.type;
        dataOrigin = structuredClone(object.data);
        movingData = structuredClone(object.data);
    }

    function receiveObjectMoveTransform(message) {
        const { gX, gY, gZ } = message.data;

        if(mesh != null){
            const type = getObject(message.object_id)?.type;

            switch(type){
                case 'roof':
                    break;
                case 'platform':
                    /* 받아온 좌표를 실제 공간으로 변형 */
                    const dragOffset = new THREE.Vector3(
                        gX * GRID_SIZE_M,
                        0,
                        gZ * GRID_SIZE_M
                    );

                    /* drawGrid에 사용될 플랫폼 데이터 */
                    movingData = {
                        ...dataOrigin,
                        midX: dataOrigin.midX + dragOffset.x,
                        midZ: dataOrigin.midZ + dragOffset.z
                    };
                    
                    /* 해당 mesh에 움직임 반영 */
                    mesh.position
                        .copy(meshOrigin)
                        .add(dragOffset);

                    /* 좌표 다시 그리기 */
                    removeGrid(objectId);
                    drawGrid(movingData, objectId);
                    break;
            }   
        }
    }

    
    function receiveObjectMoveEnd(message) {
        if (!mesh) return;
        const type = mesh.userData.type;

        switch (type) {
            case 'platform':
                doCubeTransform(mesh, message.data);
                
                removeGrid(objectId);
                drawGrid(message.data, objectId);    
                break;

            case 'roof':
                doPrismTransform(mesh, message.data);
                break;

            case 'wall-face':
                break;
        }

        /* 변수 초기화 */
        mesh = null;
        meshOrigin = null;
        objectId = null;
        objectType = null;
        dataOrigin = null;
        movingData = null;
    }

    return {
        receiveObjectMoveStart,
        receiveObjectMoveTransform,
        receiveObjectMoveEnd
    };
}



/* 보조 함수 */
function findObjectMesh(scene, objectId) {
    let targetMesh;

    scene.traverse((object) => {
        if (
            object.isMesh &&
            object.userData.objectId === objectId
        ) {
            targetMesh = object;
        }
    });

    return targetMesh;
}
