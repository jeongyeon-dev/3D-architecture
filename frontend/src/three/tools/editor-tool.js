import * as THREE from 'three';

import { createBuildToolInstance } from '../assets/build-tool-assets.js';
import { createInvisibleInstance } from '../assets/invisible-assets.js';
import { GIZMO_OFFSET } from '../config.js';
import { doPrismTransform } from './roof-tool.js';

import { 
    createOutline, 
    removeOutline,
    
    createGizmo,
    removeGizmo,
    
    createSelectionHighlight,
    removeSelectionHighlight,
    
    setGizmoArrowScale,
    updateGizmoPosition
} from './utils/selection.js';

import { 
    getObject,
    addObject, 
} from "../project/project-state.js";


export function createEditorTool({
    scene,
    gridSize,
    
    onObjectDragStart,
    onObjectTransform,
    onObjectDragEnd,
    
    onObjectMoveStart,
    onObjectMoveTransform,
    onObjectMoveEnd
}){
    /* 빈 변수들 */
    const confirmedRoofs = [];
    let currentGizmoTargets = [];
    
    let currentStartPoint;
    let currentHoverPoint;
    let currentSelectedMesh;
    let currentSelectedMeshType;
    let currentHoveredMesh;

    /* 변수: 오브젝트 변형용 */
    let draggingArrow = undefined;
    let dragStartPoint = undefined; 
    let hoveredArrow = undefined;
    let draggingMeshData = undefined;

    /* 변수: 오브젝트 이동용 */
    let movingMesh;
    let movingMeshData;
    let movingMeshOrigin;
    let movingMeshOriginPosition;

    let dragPlane;


    /* 가시적 도구 객체들 호출 */
    const hoverRoofPrism = createBuildToolInstance('hover-roof-prism');
    const hoverRoofDot = createBuildToolInstance('hover-roof-dot');

    hoverRoofPrism.visible = false;
    hoverRoofDot.visible = false;

    scene.add(hoverRoofPrism);
    scene.add(hoverRoofDot);


    /* 마우스 커서 추적 */
    function updateHoverPoint(gridX, gridZ, gridY, object){
        currentHoverPoint = { gridX, gridZ, gridY };
        let result;

        /* 드래그 하고 있을 경우 => 선택된 mesh를 type에 맞게 변형하기 */
        if (draggingArrow) {
            switch(currentSelectedMeshType){
                case 'roof':
                    updatePrismForm(currentSelectedMesh);
                    break;
                case 'window':
                    break;
                case 'platform':
                    break;
                default:
                    break;
            }
        }

        /* 누르고 있을 경우 => 선택된 mesh를 type에 맞게 이동시키기 */
        if(movingMesh && movingMeshOrigin){
            const movingGrid = { 
                    gX: gridX - movingMeshOrigin.gridX,
                    gZ: gridZ - movingMeshOrigin.gridZ,
                    gY: gridY - movingMeshOrigin.gridY
                };

            switch(currentSelectedMeshType){
                case 'roof':
                    break;
                case 'window':
                    break;
                /* 플랫폼은 x, z로만 움직인다 */
                case 'platform':

                    /* 이동할 좌표값을 구함 */
                    const dragOffset = new THREE.Vector3(
                        movingGrid.gX * gridSize,
                        0,
                        movingGrid.gZ * gridSize
                    );

                    /* 마우스 누른 순간의 origin을 기준으로 vector를 더한다 */
                    currentSelectedMesh.position
                        .copy(movingMeshOriginPosition)
                        .add(dragOffset);

                    /* gizmo 위치 변경하기 */
                    movingMeshData.midX = currentSelectedMesh.position.x;
                    movingMeshData.midZ = currentSelectedMesh.position.z;
                    updateGizmoPosition(movingMeshData);

                    /* 반환 객체 만들기: 플랫폼 grid 움직여야 하니 */
                    result = {
                        type: 'platform-move',
                        mesh: currentSelectedMesh,
                        data: movingMeshData
                    };

                    /* 소켓 전송 중: 오브젝트 이동 */
                    const objectId = currentSelectedMesh.userData.objectId;
                    onObjectMoveTransform?.({ objectId, data: movingGrid });
                    break;
                default:
                    break;
            } 
            
            
        }

        
        /* 커서 가리키는 오브젝트 하이라이트 하기 */
        highlightObject(object)
        
        /* 마우스 커서가 화살표를 가리키지 않는 경우 */
        const arrow = getArrow(object);
        if(!arrow){
            if(hoveredArrow){
                setGizmoArrowScale(hoveredArrow, 1);
                hoveredArrow = undefined;    
            }
            return result;
        }


        /* 다른 화살표로 이동한 경우 => 기존 scale 원래대로 */
        if(hoveredArrow && hoveredArrow !== arrow){
            setGizmoArrowScale(hoveredArrow, 1);
        }
        
        /* 새 화살표 scale 하기 */
        if(arrow){
            setGizmoArrowScale(arrow, 1.2);
        }
        hoveredArrow = arrow;
        
        return result;
    }

    /* 마우스 클릭 */
    function confirmPoint(gridX, gridZ, gridY, object){
        currentHoverPoint = { gridX, gridZ, gridY };
        const arrow = getArrow(object);
        
        /* 화살표 클릭 시: 드래그 시작으로 인지 */
        if(arrow){
            draggingArrow = arrow;
            dragStartPoint = currentHoverPoint;

            /* 변형 데이터 지속적 반영 */
            const objectId = currentSelectedMesh.userData.objectId;
            const _object = getObject(objectId);
            draggingMeshData = structuredClone(_object.data);

            /* 소켓 전송 시작: 오브젝트 변형 */
            onObjectDragStart?.({ objectId });
            return;
        }
        
        removeOutline(currentSelectedMesh);
        removeSelectionHighlight(currentSelectedMesh);
        removeGizmo();

        /* 선택된 오브젝트가 지정된 순간 => type 구하기 */
        currentSelectedMesh = object;
        currentSelectedMeshType = getTypeOfMesh(object);

        createOutline(currentSelectedMesh);
        createSelectionHighlight(currentSelectedMesh);
        createGizmo(currentSelectedMesh, {
            /* 비동기?.. 추후 이해 필요: gizmo UI로부터 이벤트 통신 */
            onMove(action) {
                const objectId = currentSelectedMesh.userData.objectId;
                
                switch (action) {             
                    /* 마우스 누른 순간: 어떤 대상을, 기준 좌표는, 기준 위치(vector)는, 현 meshData는 */
                    case 'start':
                        movingMesh = currentSelectedMesh;
                        movingMeshOrigin = { ...currentHoverPoint };
                        movingMeshOriginPosition = currentSelectedMesh.position.clone();
                        movingMeshData = structuredClone(getObject(objectId).data);

                        /* 소켓 전송 시작: 오브젝트 이동 */
                        onObjectMoveStart?.({ objectId, data: movingMeshOrigin });                        
                        break;
                    /* 마우스 뗀 순간 */
                    case 'end':
                        movingMesh = null;
                        movingMeshOrigin = null;

                        /* 소켓 전송 종료: 오브젝트 이동 - 영속화를 위해 meshData를 받는다 */
                        onObjectMoveEnd?.({ objectId, data: movingMeshData });
                        break;
                    /* 현재는 필요 없음 */
                    case 'click':
                        // console.log('클릭 완료');
                        break;
                }
            }
        });

        /* 가상 drag plane y 위치 설정 */
        dragPlane = createInvisibleInstance(
            'invisible-plane',
            currentSelectedMesh.position.y
        );
    }

    /* 마우스 클릭 상태가 끝났을 시 */
    function endDraggingPoint(event){
        if (event.button !== 0) return;

        /* 오브젝트 데이터가 변경 됨 -- 소켓 전송 끝 */
        if (draggingArrow && currentSelectedMesh) {
            const objectId = currentSelectedMesh.userData.objectId;
            const object = getObject(objectId);

            object.data = draggingMeshData;

            /* 소켓 전송 끝 */
            onObjectDragEnd?.({
                objectId,
                data: draggingMeshData
            });
        }

        draggingMeshData = undefined;
        currentStartPoint = null;
        draggingArrow = undefined;
        dragStartPoint = undefined;
    }

    /* 도구 감추기: gizmo 포함 */
    function hide(){
        hoverRoofPrism.visible = false;
        hoverRoofDot.visible = false;

        removeOutline(currentHoveredMesh);
        removeOutline(currentSelectedMesh);
        removeSelectionHighlight(currentSelectedMesh);
        removeGizmo();

        currentHoveredMesh = undefined;
        currentSelectedMesh = undefined;
        currentSelectedMeshType = undefined;
    }

    /* object에서 화살표만 빼오기 */
    function getArrow(object){
        while (object && !object.userData.isGizmoArrow) {
            object = object.parent;
        }

        if (object?.userData.isGizmoArrow) {
            return object;
        }
    }


    /* scene에서 조정될 반환 함수들 */
    function getGizmoTargets() {
        return currentGizmoTargets;
    }

    function isDragging(){
        return draggingArrow !== undefined || movingMesh != null;
    }

    function getDragPlane(){
        return dragPlane;
    }

    
    /* hover 오브젝트 highlight 하기 */
    function highlightObject(object){
        if(!object){
            if(currentHoveredMesh){
                removeSelectionHighlight(currentHoveredMesh);
                currentHoveredMesh = undefined;
                return;
            }
        }

        if(currentHoveredMesh && currentHoveredMesh !== object){
            removeSelectionHighlight(currentHoveredMesh);
        }

        if(object){
            createSelectionHighlight(object);
        }

        currentHoveredMesh = object;
    }

    /* currentSeletedMesh를 스케일링 하기 */
    function updatePrismForm(mesh) {
        const prismData = draggingMeshData;
        const direction = draggingArrow.userData.direction;

        /* 변형 data 생성하기 => 이에 기반하여 prism 형태 변형하기 */
        resizePrism(prismData, direction, currentHoverPoint);
        doPrismTransform(mesh, prismData);

        /* 소켓 전송 중 */
        onObjectTransform?.({
            objectId: mesh.userData.objectId,
            data: prismData
        });

        /* 변형된 prism에 맞춰 화살표 위치 갱신 */
        updateGizmoPosition(prismData);
    }

    /* 방향에 따른 prism 모형 data 변경하기:
        동 -> 서 -> 남 -> 북 순으로 if 문 */
    function resizePrism(prismData, direction, currentHoverPoint) {
        if (direction.x > 0) {
            const fixedX = prismData.midX - prismData.width / 2;
            const newX = currentHoverPoint.gridX * gridSize;

            prismData.width = newX - fixedX;
            prismData.midX = (fixedX + newX) / 2;
        }

        if (direction.x < 0) {
            const fixedX = prismData.midX + prismData.width / 2;
            const newX = currentHoverPoint.gridX * gridSize;

            prismData.width = fixedX - newX;
            prismData.midX = (fixedX + newX) / 2;
        }

        if (direction.z > 0) {
            const fixedZ = prismData.midZ - prismData.length / 2;
            const newZ = currentHoverPoint.gridZ * gridSize;

            prismData.length = newZ - fixedZ;
            prismData.midZ = (fixedZ + newZ) / 2;
        }

        if (direction.z < 0) {
            const fixedZ = prismData.midZ + prismData.length / 2;
            const newZ = currentHoverPoint.gridZ * gridSize;

            prismData.length = fixedZ - newZ;
            prismData.midZ = (fixedZ + newZ) / 2;
        }
    }

    /* Lock으로 편집 실패 시 적용하는 함수
       : 현재 prism만 되어 있음 추후 수정 필요!! */
    function receiveObjectLockDenied(message) {
        const objectId = message.object_id;
        const originalTransformData = message.data;

        /* 편집 대상 오브젝트가 거절된 오브젝트라면? => 원상 복구하기 */
        if(objectId == currentSelectedMesh?.userData.objectId){
            doPrismTransform(currentSelectedMesh, originalTransformData);
            updateGizmoPosition(originalTransformData);
        }    
        
        draggingArrow = undefined;
        draggingMeshData = undefined;
        dragStartPoint = undefined;
    }


    /* 해당 선택 오브젝트의 type 알기 */
    function getTypeOfMesh(selectedMesh){
        const objectId = selectedMesh.userData.objectId;
        const projectObject = objectId
            ? getObject(objectId)
            : undefined;
        
        return projectObject?.type;
    }

    return {
        updateHoverPoint,
        confirmPoint,
        getGizmoTargets,
        endDraggingPoint,
        isDragging,
        getDragPlane,
        receiveObjectLockDenied,
        hide
    }
}

