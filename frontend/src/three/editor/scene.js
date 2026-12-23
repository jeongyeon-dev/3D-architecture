import * as THREE from 'three';
import { createCamera } from './components/camera.js';
import { createAssetInstance } from '../assets/basic-assets.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { createGrid } from './components/grid.js';
import { clipGrid } from './components/grid-clipper.js';
import { createPlacementController } from './placement.js';
import { createInvisibleInstance } from '../assets/invisible-assets.js';

import { createWallTool } from '../tools/wall-tool.js';
import { createPlatformTool } from '../tools/platform-tool.js';
import { createFloorTool } from '../tools/floor-tool.js';
import { createRoofTool } from '../tools/roof-tool.js';
import { createWindowTool } from '../tools/window-tool.js';

import { createEditorTool } from '../tools/editor-tool.js';


import { getGizmoRaycastTargets } from '../tools/utils/selection.js';


import { loadProject } from '../project/project-loader.js';
import { createWallRegistry } from '../project/wall-registry.js';

/* 2차원 공간 렌더러 */
import { createLabelRenderer } from './components/label-renderer.js';

/* 프로젝트 데이터 관리 */
import { 
    getObjectsByType,
    removeAllObjects
} from '../project/project-state.js';

/* 공통 변수 */
import { 
    LAND_SIZE_M, 
    GRID_SIZE_M, 
    WALL_HEIGHT, 
    PLATFORM_HEIGHT, 
    GRID_OUTER_RANGE,
    VIEW_WIDTH,
    VIEW_HEIGHT
} from '../config.js';

/* 커서 함수 */
import { 
    moveCursor,
    createCursor,
    removeCursor 
} from './components/remote-cursor.js';

/* 동기화 관리 */
import { 
    receiveObjectSync,
    receiveObjectCreateSync,
    receiveObjectMoveSync 
} from '../../collaboration/object-sync.js';

export function createScene({
    onObjectDragStart,
    onObjectTransform,
    onObjectDragEnd,
    
    onObjectCreateStart,
    onObjectCreateTransform,
    onObjectCreateEnd,
    
    onObjectMoveStart,
    onObjectMoveTransform,
    onObjectMoveEnd
} = {}){
    /* 화면 생성 + 카메라 불러오기 */
    const gameWindow = document.getElementById('render-target');
    const scene = new THREE.Scene();
    const camera = createCamera(gameWindow);


    /* 화면 그려주는 객체(renderer) 자체 */
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(VIEW_WIDTH, VIEW_HEIGHT);
    renderer.setPixelRatio( Math.min(window.devicePixelRatio, 2) );
    
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    gameWindow.appendChild(renderer.domElement);

    /* 2차원 표시기 */
    const labelRenderer = createLabelRenderer(
        gameWindow,
        VIEW_WIDTH,
        VIEW_HEIGHT
    );


    /* sky box 생성 및 설정 */
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.6;

    new EXRLoader().load(
        '/skybox/sunflowers_puresky_1k.exr',
        (texture) => {
            texture.mapping = THREE.EquirectangularReflectionMapping;

            scene.background = texture;
            scene.environment = texture;
        },      
        undefined,
        (error) => {
            console.error('EXR 로딩 실패:', error);
        }
    )

    /* 구조체 */
    const hideTools = {
        wall: () => wallTool?.hide(),
        platform: () => platformTool?.hide(),
        floor: () => floorTool?.hide(),
        roof: () => roofTool?.hide(),
        window: () => windowTool?.hide(),
        editor: () => editorTool?.hide(),
    }

    /* 도구 만들기 */
    const wallRegistry = createWallRegistry();


    /** 동기화(수신부) 도구 생성 **/
    /* 수신: 오브젝트 변형 */
    const objectSync = receiveObjectSync(
        scene,
        wallRegistry
    );

    /* 수신: 오브젝트 생성 */
    const objectCreateSync = receiveObjectCreateSync(scene, {
        onPlatformCreated(data, objectId) {
            drawGrid(data, objectId);
        },
        wallRegistry
    });

    /* 수신: 오브젝트 이동 */
    const objectMoveSync = receiveObjectMoveSync(
        scene, 
        {
            drawGrid,
            removeGrid
        },
        wallRegistry
    );


    
    /* raycasting 및 건설 오브젝트 추가하는 부분들 */
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    
    let selectedObject = undefined;
    let onObjectSelected = undefined;
    
    let plate;
    let placement;
    let currentFloor = 1;
    let raycastMeshes = [];
    
    let grid;
    let center
    let upperFloorGrid;
    let platformGrids = [];
    let onGridHoveredCallback;
    
    let wallTool;
    let platformTool;
    let floorTool;
    let roofTool;
    let windowTool;
    let editorTool;

    /* 초기화 함수 */
    function initialize(projectObjects = []){
        scene.clear();
        removeAllObjects();

        /* 카메라 위치 설정 */
        center = LAND_SIZE_M / 2;
        camera.setOrigin(center, 0, center);

        /* 바닥 넣기 */
        plate = createAssetInstance('bedrock', center, center);           
        scene.add(plate);

        /* grid 불러오기 */
        grid = createGrid(
            LAND_SIZE_M,
            LAND_SIZE_M,
            GRID_SIZE_M,
            center,
            center,
            0
        );
        scene.add(grid);

        /* raycast을 비롯한 오브젝트 생성체 가져오기 */
        placement = createPlacementController({
            scene,
            renderer,
            camera: camera.camera,
            plate,
            gridSize: GRID_SIZE_M,

            onGridSelected({ gridX, gridZ, gridY, object }) {
                onObjectSelected?.({ gridX, gridZ, gridY, object });
            },
            onGridHovered({ gridX, gridZ, gridY, object, normal }) {
                onGridHoveredCallback?.({ gridX, gridZ, gridY, object, normal });
            }
        });

        /* 벽 도구 객체 생성하기 */
        wallTool = createWallTool({
            scene,
            gridSize: GRID_SIZE_M,
            onObjectCreateStart,
            onObjectCreateTransform,
            onObjectCreateEnd,
            wallRegistry
        });

        /* 플랫폼 도구 객체 생성하기 */
        platformTool = createPlatformTool({
            scene,
            gridSize: GRID_SIZE_M,
            onObjectCreateStart,
            onObjectCreateTransform,
            onObjectCreateEnd
        });

        /* 바닥 도구 객체 생성하기 */
        floorTool = createFloorTool({
            scene,
            gridSize: GRID_SIZE_M          
        });

        /* 지붕 도구 객체 생성하기 */
        roofTool = createRoofTool({
            scene,
            gridSize: GRID_SIZE_M,
            onObjectCreateStart,
            onObjectCreateTransform,
            onObjectCreateEnd
        });

        /* 창문 도구 객체 생성하기 */
        windowTool = createWindowTool({
            scene,
            gridSize: GRID_SIZE_M
        });

        /* 편집 도구 객체 생성하기 */
        editorTool = createEditorTool({
            scene,
            gridSize: GRID_SIZE_M,
            
            onObjectDragStart,
            onObjectTransform,
            onObjectDragEnd,
            
            onObjectMoveStart,
            onObjectMoveTransform,
            onObjectMoveEnd
        });


        /* previousData로 기존 오브젝트 불러오기 */
        loadProject(projectObjects, scene, wallRegistry);
        
        const platformData = getObjectsByType('platform');
        for(const data of platformData){
            drawGrid(data.data, data.objectId);
        }

        setupLights();
    }

    /* 실시간 */
    function update(land){

    }

    /* 레이케스팅 된 오브젝트 설정 */
    function setOnObjectSelected(callback) {
        onObjectSelected = callback;
    }

    /* 실시간 좌표 추적기 */
    function setOnGridHovered(callback) {
        onGridHoveredCallback = callback;
    }

    /* 하나를 제외한 도구를 숨기는 함수 */
    function hideToolCursors(activeToolId) {
        for(const [toolId, hide] of Object.entries(hideTools)){
            if( activeToolId !== toolId){
                hide();
            }
        }
    }


    /* 벽 도구 호출 함수들 */
    function updateWallHover(gridX, gridZ, gridY, object) {
        wallTool?.updateHoverPoint(gridX, gridZ, gridY, object);
    }

    function confirmWallPoint(gridX, gridZ, gridY) {
        return wallTool?.confirmPoint(gridX, gridZ, gridY);
    }

    
    /* 플랫폼 도구 호출 함수들 */
    function updatePlatformHover(gridX, gridZ){
        platformTool?.updateHoverPoint(gridX, gridZ);
    }

    function confirmPlatformPoint(gridX, gridZ){
        const result = platformTool?.confirmPoint(gridX, gridZ);

        /* 만약 생성된 플랫폼 객체가 있다면? => 위에 grid 생성 */
        if(result?.platformCubeMesh){
            drawGrid(
                result.cubeData,
                result.platformCubeMesh.userData.objectId
            );
        }
        return result;
    }

    /* 플랫폼 위에 grid 그리기 */
    function drawGrid(platformData, objectId){
        const platformGrid = createGrid(
            platformData.width,
            platformData.length,
            GRID_SIZE_M,
            platformData.midX,
            platformData.midZ,
            platformData.height + 0.001
        );

        platformGrid.userData.objectId = objectId;
        platformGrids.push(platformGrid);
        scene.add(platformGrid);
    }

    /* 플랫폼 위의 grid 삭제하기 */
    function removeGrid(objectId) {
        const gridIndex = platformGrids.findIndex(
            grid => grid.userData.objectId === objectId
        );

        if (gridIndex === -1) return;

        const oldGrid = platformGrids[gridIndex];

        scene.remove(oldGrid);

        oldGrid.traverse((child) => {
            child.geometry?.dispose();

            if (Array.isArray(child.material)) {
                child.material.forEach(
                    material => material.dispose()
                );
            } else {
                child.material?.dispose();
            }
        });

        platformGrids.splice(gridIndex, 1);
    }



    /* 바닥 도구 호출 함수들 */
    function updateFloorHover(gridX, gridZ, gridY) {
        floorTool?.updateHoverPoint(gridX, gridZ, gridY);
    }

    function confirmFloorPoint(gridX, gridZ, gridY) {
        return floorTool?.confirmPoint(gridX, gridZ, gridY);
    }


    /* 지붕 도구 호출 함수들 */
    function updateRoofHover(gridX, gridZ, gridY) {
        roofTool?.updateHoverPoint(gridX, gridZ, gridY);
    }

    function confirmRoofPoint(gridX, gridZ, gridY) {
        return roofTool?.confirmPoint(gridX, gridZ, gridY);
    }


    /* 창문 도구 호출 함수들 */
    function updateWindowHover(gridX, gridZ, gridY, object, normal) {
        windowTool?.updateHoverPoint(gridX, gridZ, gridY, object, normal);
    }

    function confirmWindowPoint(gridX, gridZ, gridY, object) {
        return windowTool?.confirmPoint(gridX, gridZ, gridY, object);
    }

    
    /* 편집 도구 호출 함수들 */
    function updateEditorHover(gridX, gridZ, gridY, object) {
        const result = editorTool?.updateHoverPoint(gridX, gridZ, gridY, object);

        /* 플랫폼 조작일 경우 grid를 다시 그린다 */
        if (result?.type !== 'platform-move') return;
        const objectId = result.mesh.userData.objectId;

        removeGrid(objectId);
        drawGrid(result.data, objectId);
    }

    function confirmEditorPoint(gridX, gridZ, gridY, object) {
        return editorTool?.confirmPoint(gridX, gridZ, gridY, object);
    }

    function receiveObjectLockDenied(message) {
        editorTool?.receiveObjectLockDenied(message);
    }


    /* 어떤 대상을 raycast할지 결정  */
    function setRaycastTarget(toolId) {
        if (toolId === 'platform') {
            placement.setRaycastTargets([plate]);
        }

        if (toolId === 'wall') {
            placement.setRaycastTargets(
                currentFloor === 1
                    ? platformTool.getPlatformMeshes()
                    : raycastMeshes
            );
        }

        if (toolId == 'floor'){
            placement.setRaycastTargets(
                currentFloor === 1
                    ? platformTool.getPlatformMeshes()
                    : raycastMeshes
            );
        }

        if (toolId == 'roof'){
            placement.setRaycastTargets(
                currentFloor === 1
                    ? []
                    : raycastMeshes
            );
        }

        if (toolId == 'window'){
            placement.setRaycastTargets(() => {
                const wallMeshes = scene.children.filter(
                    (object) =>
                        object.isMesh &&(
                            object.userData.id === 'wall-face' ||
                            object.userData.id === 'wall-segment'
                        )
                );

                return [
                    plate,
                    ...wallMeshes
                ];
            });           
        }

        if (toolId == 'editor'){
            placement.setRaycastTargets(() => {
                const targetMeshes = scene.children.filter(
                    object => object.isMesh && object !== plate
                );

                return [
                    ...targetMeshes,
                    ...getGizmoRaycastTargets()
                ];
            });
        }
    }

    
    /* 오브젝트 배치 함수 */
    function placeObject(assetId, gridX, gridZ){
        return placement?.placeObject(assetId, gridX, gridZ);
    }

    /* 실시간 연산 함수 */
    function draw(){
        const center = new THREE.Vector3(LAND_SIZE_M / 2, 0, LAND_SIZE_M / 2);
        const cameraDistance = camera.camera.position.distanceTo(center);
        
        grid?.updateOpacity(cameraDistance);    

        if (upperFloorGrid) {
            const distance = camera.camera.position.distanceTo(upperFloorGrid.position);
            upperFloorGrid.updateOpacity(distance);
        }

        for (const platformGrid of platformGrids) {
            
            const distance = camera.camera.position.distanceTo(
                        platformGrid.position
                    );

            platformGrid.updateOpacity(distance);
        }

        renderer.render(scene, camera.camera);
        labelRenderer.render(scene, camera.camera);
    }

    function start(){
        renderer.setAnimationLoop(draw);
    }

    function stop(){
        renderer.setAnimationLoop(null);
    }


    /** 마우스 조작 기본 함수들 **/
    /* 클릭을 누를 때 */
    function onMouseDown(event){
        if (isBottomToolbarEvent(event)) return;
        camera.onMouseDown(event);
        placement.onMouseDown(event);
    }

    /* 클릭을 뗐을 때 */
    function onMouseUp(event){
        if (isBottomToolbarEvent(event)) return;
        camera.onMouseUp(event);
        editorTool?.endDraggingPoint(event);
    }

    /* 커서를 움직이고 있을 때 */
    function onMouseMove(event){
        if (isBottomToolbarEvent(event)) return;
        
        /* drag 상태에서는 가상 plane을 기준으로 raycast 되어야 함 */
        placement.onMouseMove(
            event,
            editorTool?.isDragging()
                ? editorTool.getDragPlane()
                : undefined
        );
        
        /* dragging 상태에서는 카메라 이동 무효화 */
        if (!editorTool?.isDragging()) {
            camera.onMouseMove(event);
        }
    }

    function onWheel(event){
        if (isBottomToolbarEvent(event)) return;

        event.preventDefault();
        camera.onWheel(event);     
    }

    /* 마우스 보조 함수: UI를 건들고 있을 때는 3차원 공간 상호작용을 제한한다 */
    function isBottomToolbarEvent(event) {
        return event.target.closest?.('.editor-bottom-toolbar');
    }


    function setupLights(){
        const sun = new THREE.DirectionalLight(0xffffff, 1);
        
        sun.position.set(20, 20, 20);
        sun.castShadow = true;

        sun.shadow.camera.left = -16;
        sun.shadow.camera.right = 16;
        sun.shadow.camera.top = 16;
        sun.shadow.camera.bottom = -16;
        sun.shadow.camera.near = 0.5;
        sun.shadow.camera.far = 50;

        sun.shadow.camera.updateProjectionMatrix();

        scene.add(sun);
        scene.add(new THREE.AmbientLight(0xffffff, 0.3));
    }


    /* 층 수 설정 함수 */
    function setFloor(floor) {
        const isGroundFloor = floor === 1;
        currentFloor = floor;

        grid.visible = isGroundFloor;
        setPlatformGridVisibility(isGroundFloor);

        if (isGroundFloor) {
            clearUpperFloorGrid();
            return;
        }

        const currentFloorY =
            (floor - 1) * WALL_HEIGHT + (floor > 1 ? PLATFORM_HEIGHT : 0);

        updateGridScope(currentFloorY);
    }

    function setPlatformGridVisibility(visibility){
        for (const platformGrid of platformGrids) {
            platformGrid.visible = visibility;
        }
    }

    /* 새 층 grid 범위 재설정 함수*/
    function updateGridScope(currentFloorY){
        clearUpperFloorGrid();
        upperFloorGrid = createGrid(
            LAND_SIZE_M,
            LAND_SIZE_M,
            GRID_SIZE_M,
            center,
            center,
            currentFloorY + 0.01
        );
        scene.add(upperFloorGrid);

        for (const mesh of raycastMeshes) {
            scene.remove(mesh);
            mesh.geometry.dispose();
            mesh.material.dispose();
        }

        const floorPolygon = [
            { x: 0,           z: 0 },
            { x: LAND_SIZE_M, z: 0 },
            { x: LAND_SIZE_M, z: LAND_SIZE_M },
            { x: 0,           z: LAND_SIZE_M }
        ];

        const floorRaycastMesh = createInvisibleInstance(
            'invisible-polygon',
            floorPolygon
        );

        floorRaycastMesh.position.y = currentFloorY;
        scene.add(floorRaycastMesh);

        raycastMeshes = [floorRaycastMesh];
    }

    function clearUpperFloorGrid(){
        if (!upperFloorGrid) {
            return;
        }

        scene.remove(upperFloorGrid);
        upperFloorGrid.traverse((object) => {
            object.geometry?.dispose();
            object.material?.dispose();
        });
        upperFloorGrid = undefined;
    }

    
    /* 소켓으로 받아온 상대 마우스 커서 */
    function updateRemoteCursor(message) {
        const {
            user_id: userId,
            nickname: nickname,
            grid_x: gridX,
            grid_z: gridZ,
            grid_y: gridY
        } = message;

        const position = {gridX, gridZ, gridY};

        moveCursor(scene, userId, nickname, position);
    }

    /* 마우스 커서 받기 전 접속 알림 */
    function addRemoteCursor(message){
        const { user_id: userId, nickname: nickname } = message;
        createCursor(scene, userId, nickname);
    }

    /* 이후 상대 접속 종료 => 커서 지워야 함 */
    function removeRemoteCursor(message){
        const { user_id: userId } = message;
        removeCursor(scene, userId);
    }


    return {
        threeScene: scene,
        initialize,
        update,
        start,
        stop,
        setOnObjectSelected,
        setOnGridHovered,
        hideToolCursors,
        placeObject,
        onMouseDown,
        onMouseUp,
        onMouseMove,
        onWheel,
        updateWallHover,
        confirmWallPoint,
        updatePlatformHover,
        confirmPlatformPoint,
        updateFloorHover,
        confirmFloorPoint,
        updateRoofHover,
        confirmRoofPoint,
        updateWindowHover,
        confirmWindowPoint,
        updateEditorHover,
        confirmEditorPoint,
        setRaycastTarget,
        setFloor,
        updateRemoteCursor,
        addRemoteCursor,
        removeRemoteCursor,
        /* 동기화: 오브젝트 변형 수신하기 */
        receiveObjectDragStart: objectSync.receiveObjectDragStart,
        receiveObjectTransform: objectSync.receiveObjectTransform,
        receiveObjectDragEnd: objectSync.receiveObjectDragEnd,

        /* 동기화: 오브젝스 생성 수신하기 */
        receiveObjectCreateStart: objectCreateSync.receiveObjectCreateStart,
        receiveObjectCreateTransform: objectCreateSync.receiveObjectCreateTransform,
        receiveObjectCreateEnd: objectCreateSync.receiveObjectCreateEnd,

        /* 동기화: 오브젝트 이동 수신하기 */
        receiveObjectMoveStart: objectMoveSync.receiveObjectMoveStart,
        receiveObjectMoveTransform: objectMoveSync.receiveObjectMoveTransform,
        receiveObjectMoveEnd: objectMoveSync.receiveObjectMoveEnd,
        
        /* 동기화: 락 거절 */
        receiveObjectLockDenied
    }
}
