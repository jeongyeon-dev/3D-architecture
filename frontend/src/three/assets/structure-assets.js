import * as THREE from 'three';

import { 
    GRID_SIZE_M, 
    WALL_HEIGHT, 
    WALL_THICKNESS,
    PLATFORM_HEIGHT, 
    FLOOR_THICKENSS,
    WINDOW_HEIGHT, 
    WINDOW_WIDTH, 
    WINDOW_FRAME_THICKNESS 
} from '../config.js';

import { 
    createPrismGeometry,
    createWindowGroupGeometry 
} from './util/geometry-calculator.js';

/* 기하학적 정보 */
const platformCubeGeometry = new THREE.BoxGeometry(1, PLATFORM_HEIGHT, 1);

/* 메테리얼 */   
const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: '#b9d8e8',
    transmission: 0.88,
    roughness: 0.08,
    metalness: 0,
    ior: 1.45,
    thickness: 0.06,
    transparent: true,
    opacity: 1,
    side: THREE.DoubleSide
});
const windowFrameMaterial = new THREE.MeshStandardMaterial({
    color: '#555b63',
    roughness: 0.38,
    metalness: 0.7
});

const assets = {
    /* miter가 적용된 기존 원벽 */
    'wall-face': (wallData) => {
        const material = new THREE.MeshStandardMaterial({
            color: '#f1f1f1',
            roughness: 0.85,
            metalness: 0.1
        });

        const geometry = wallData
            ? createWallGeometry(wallData)
            : new THREE.BufferGeometry();

        const mesh = new THREE.Mesh(geometry, material);

        mesh.visible = Boolean(wallData);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { id: 'wall-face' };

        return mesh;
    },
    /* 원벽을 쪼갠 벽 절편들 */
    'wall-segment': (segmentData) => {
        const material = new THREE.MeshStandardMaterial({ 
            color: '#f1f1f1',
            roughness: 0.85,
            metalness: 0.1
        });
        const geometry = new THREE.BoxGeometry(
            1,
            1,
            WALL_THICKNESS
        );
        const mesh = new THREE.Mesh(geometry, material);
        
        /* segment data를 기준으로 기본 벽 형태 변형하기 */
        applyWallSegmentTransform(mesh, segmentData);
        
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { id: 'wall-segment' };
        return mesh;
    },
    'platform-cube': () => {
        const material = new THREE.MeshStandardMaterial({ 
            color: '#a0a0a0',
            roughness: 0.85,
            metalness: 0.1
        });
        const mesh = new THREE.Mesh(platformCubeGeometry, material);
        
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { id: 'platform-cube' };
        return mesh;
    },
    'floor-polygon': (floorData) => {
        const material = new THREE.MeshStandardMaterial({ 
            color: '#666666',
            roughness: 0.85,
            metalness: 0.1,
            flatShading: true
        });
        const geometry = createFloorGeometry(floorData);
        const mesh = new THREE.Mesh(geometry, material);
        const y = floorData[0].gridY * 0.1;
        
        mesh.rotation.x = Math.PI / 2;
        mesh.position.y = y + 0.002;
        
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { id: 'floor-polygon' };
        return mesh;       
    },
    'roof-prism': () => {
        const material = new THREE.MeshStandardMaterial({ 
            color: '#ff8181',
            roughness: 0.85,
            metalness: 0.1
        });
        const prismGeometry = createPrismGeometry();
        const mesh = new THREE.Mesh(prismGeometry, material);

        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { id: 'roof-prism' };
        return mesh;
    },    
    'window-group': () => {
        /* 창문 group과 geometries */
        const geometries = createWindowGroupGeometry(
            WINDOW_WIDTH, 
            WINDOW_HEIGHT,
            WINDOW_FRAME_THICKNESS
        );

        /* 위치 지정하기 */
        const positions = {
            pane:   [0, 0, 0],

            top:    [0,  (WINDOW_HEIGHT - WINDOW_FRAME_THICKNESS) / 2, 0],
            bottom: [0, -(WINDOW_HEIGHT - WINDOW_FRAME_THICKNESS) / 2, 0],

            left:   [-(WINDOW_WIDTH - WINDOW_FRAME_THICKNESS) / 2, 0, 0],
            right:  [ (WINDOW_WIDTH - WINDOW_FRAME_THICKNESS) / 2, 0, 0]
        };
        
        const group = new THREE.Group();
        
        /* for 문으로 각 순회하면서 적용 group에 더하기 */
        Object.entries(geometries).forEach(([name, geometry]) => {  
            if (name === 'outerBox' || name === 'innerBox') return;
            
            const material = name === 'pane'
                ? glassMaterial
                : windowFrameMaterial;
            const mesh = new THREE.Mesh(geometry, material);
            
            mesh.renderOrder = 1;
            mesh.position.set(...positions[name]);
            mesh.userData = { id: `window-${name}` };
            
            group.add(mesh);
        }); 
        
        return group;
    }
}

export function createStructureInstance(assetId, data) {
    return assets[assetId](data);
}

export function updateWallSegmentInstance(mesh, segmentData) {
    applyWallSegmentTransform(mesh, segmentData);
}

/* miter 계산된 좌표 => 벽 geometry 산출 */
export function createWallGeometry(wallData) {
    const {
        startLeft,
        startRight,
        endLeft,
        endRight,
        baseY
    } = wallData;

    const wallGeometry = new THREE.BufferGeometry();
    const positions = [];
    const uvs = [];
    const indices = [];

    function addQuad(a, b, c, d) {
        const offset = positions.length / 3;

        positions.push(
            a.x, a.y, a.z,
            b.x, b.y, b.z,
            c.x, c.y, c.z,
            d.x, d.y, d.z
        );

        uvs.push(
            0, 0,
            1, 0,
            1, 1,
            0, 1
        );

        indices.push(
            offset, offset + 1, offset + 2,
            offset, offset + 2, offset + 3
        );
    }

    const SL0 = { x: startLeft.x,  y: baseY, z: startLeft.z };
    const SR0 = { x: startRight.x, y: baseY, z: startRight.z };
    const EL0 = { x: endLeft.x,    y: baseY, z: endLeft.z };
    const ER0 = { x: endRight.x,   y: baseY, z: endRight.z };

    const SLH = { x: startLeft.x,  y: baseY + WALL_HEIGHT, z: startLeft.z };
    const SRH = { x: startRight.x, y: baseY + WALL_HEIGHT, z: startRight.z };
    const ELH = { x: endLeft.x,    y: baseY + WALL_HEIGHT, z: endLeft.z };
    const ERH = { x: endRight.x,   y: baseY + WALL_HEIGHT, z: endRight.z };

    addQuad(SL0, EL0, ELH, SLH);
    addQuad(ER0, SR0, SRH, ERH);

    addQuad(SR0, SL0, SLH, SRH);
    addQuad(EL0, ER0, ERH, ELH);

    addQuad(SLH, ELH, ERH, SRH);
    addQuad(SL0, SR0, ER0, EL0);


    wallGeometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3)
    );

    wallGeometry.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(uvs, 2)
    );

    wallGeometry.setIndex(indices);
    wallGeometry.computeVertexNormals();

    return wallGeometry;
}

/* 바닥 geometry 계산 함수 */
function createFloorGeometry(floorData){
    const shape = new THREE.Shape();

    floorData.forEach((point, index) => {
        const x = point.gridX * GRID_SIZE_M;
        const z = point.gridZ * GRID_SIZE_M;

        if (index === 0) {
            shape.moveTo(x, z);
        } else {
            shape.lineTo(x, z);
        }
    });

    shape.closePath();

    const floorGeometry = new THREE.ExtrudeGeometry(shape, {
        depth: FLOOR_THICKENSS,
        bevelEnabled: false
    });

    return floorGeometry;
}

/* 벽 segment 변형하기: cube 형태 */
function applyWallSegmentTransform(mesh, segmentData) {
    const { start, end, baseY, height } = segmentData;

    const dx = end.x - start.x;
    const dz = end.z - start.z;

    const length = Math.hypot(dx, dz);
    const rotationY = -Math.atan2(dz, dx);

    /* 위치, 크기, 회전 각도 반영하기 */
    mesh.position.set(
        (start.x + end.x) / 2,
        baseY + height / 2,
        (start.z + end.z) / 2
    );

    mesh.scale.set(length, height, 1);
    mesh.rotation.set(0, rotationY, 0);
}
