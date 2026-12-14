import * as THREE from 'three';
import './selection.css';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

/* 공간정보 */
import { GIZMO_OFFSET } from '../../config';

/* 2차원 오브젝트 그리기 */
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

/* 아이콘 불러오기 */
import {
    Move,
    RotateCw,
    RotateCcw
} from 'lucide-react';

/* gizmo 객체 */
let gizmo = undefined;
let gizmoBubble = undefined;



export function createOutline(mesh) {
    const geometry = new THREE.EdgesGeometry(mesh.geometry);

    /* 앞 오브젝트에 의해 가려지지 않도록 함 */
    const material = new THREE.LineBasicMaterial({
        color: '#fdfdfd',
        toneMapped: false,
        depthTest: false,
        depthWrite: false
    });

    const outline = new THREE.LineSegments(
        geometry,
        material
    );

    /* outline 이름 지정 */
    outline.userData.isSelectionOutline = true;
    mesh.add(outline);
}

export function removeOutline(mesh) {
    if(!mesh) return;

    const outline = mesh.children.find(
        child => child.userData.isSelectionOutline
    );

    if (!outline) return;

    mesh.remove(outline);

    outline.geometry.dispose();
    outline.material.dispose();
}


/* gizmo 그리기 */
export function createGizmo(mesh, { onMove } = {}){

    /* 선택된 mesh의 범위 구하기(가상의 box) */
    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());

    /* 동서남북 화살표 위치 구하기 */
    const east = new THREE.Vector3(box.max.x + GIZMO_OFFSET, center.y, center.z);
    const west = new THREE.Vector3(box.min.x - GIZMO_OFFSET, center.y, center.z);
    const north = new THREE.Vector3(center.x, center.y, box.min.z - GIZMO_OFFSET);
    const south = new THREE.Vector3(center.x, center.y, box.max.z + GIZMO_OFFSET);

    const eastArrow = createArrow(1, 0, 0, east);
    const westArrow = createArrow(-1, 0, 0, west);
    const northArrow = createArrow(0, 0, -1, north);
    const southArrow = createArrow(0, 0, 1, south);

    /* 2차원 기즈모 UI 생성 */
    createGizmoBubble(mesh, { onMove });

    gizmo = new THREE.Group();
    gizmo.add(eastArrow, westArrow, northArrow, southArrow);
    mesh.parent.add(gizmo);

    return [
        eastArrow.children[0],
        eastArrow.children[1],
        westArrow.children[0],
        westArrow.children[1],
        northArrow.children[0],
        northArrow.children[1],
        southArrow.children[0],
        southArrow.children[1]
    ];
}

/* gizmo 지우기 */
export function removeGizmo(){
    gizmoBubble?.element.remove();
    gizmoBubble?.removeFromParent();
    gizmoBubble = undefined;

    gizmo?.removeFromParent();
    gizmo = undefined;
}

function createArrow(x, y, z, origin){
    const direction = new THREE.Vector3(x, y, z).normalize();
    const arrow = new THREE.Group();

    /* raycast 감지용 표식 붙이기 */
    arrow.userData.isGizmoArrow = true;
    arrow.userData.direction = direction;

    /* 기본 설정 인자값 */
    const length = 0.4;
    const headLength = 0.2;
    const headWidth = 0.15;

    const shaftLength = length - headLength;
    const shaftRadius = 0.035;

    /* 가려지지 않도록 */
    const material = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        toneMapped: false,

        transparent: true,
        opacity: 1,

        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending
    });

    
    /* 화살표 꼬리 */
    const shaftGeometry = new THREE.CylinderGeometry(
        shaftRadius,
        shaftRadius,
        shaftLength,
        32
    );
    const shaft = new THREE.Mesh(shaftGeometry, material);
    
    shaft.position.y = shaftLength / 2;
    shaft.renderOrder = 999;
    arrow.add(shaft);


    /* 화살표 머리 */
    const headGeometry = new THREE.ConeGeometry(
        headWidth,
        headLength,
        32
    );
    const head = new THREE.Mesh(headGeometry, material);

    head.position.y = shaftLength + headLength / 2;
    head.renderOrder = 999;
    arrow.add(head);


    /* 방향 및 위치 설정 */
    arrow.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction
    );
    arrow.position.copy(origin);
    return arrow;
}


export function getGizmoRaycastTargets() {
    if (!gizmo) return [];

    const targets = [];

    gizmo.traverse(object => {
        if (object.isMesh) {
            targets.push(object);
        }
    });

    return targets;
}

/* 화살표 크기 변경 */
export function setGizmoArrowScale(arrow, scale) {
    if (!arrow) return;

    arrow.scale.setScalar(scale);
}

/* 하이라이트 추가 */
export function createSelectionHighlight(mesh) {
    if (!mesh?.isMesh) return;

    /* 중복 생성 방지 */
    const existing = mesh.children.find(
        child => child.userData.isSelectionHighlight
    );

    if (existing) return;

    const material = new THREE.MeshStandardMaterial({
        color: 0xfdfdfd,
        emissive: '#009ae7',
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        toneMapped: false
        
    });

    const highlight = new THREE.Mesh(
        mesh.geometry,
        material
    );

    highlight.userData.isSelectionHighlight = true;

    mesh.add(highlight);
}


/* 하이라이트 제거 */
export function removeSelectionHighlight(mesh) {
    if (!mesh) return;

    const highlight = mesh.children.find(
        child => child.userData.isSelectionHighlight
    );

    if (!highlight) return;

    mesh.remove(highlight);

    highlight.material.dispose();
}


/* 화살표들 위치 재 position 하기 */
export function updateGizmoPosition(prismData) {
    const east = gizmo.children[0];
    const west = gizmo.children[1];
    const north = gizmo.children[2];
    const south = gizmo.children[3];

    const y = east.position.y;

    east.position.set(
        prismData.midX + prismData.width / 2 + GIZMO_OFFSET,
        y,
        prismData.midZ
    );

    west.position.set(
        prismData.midX - prismData.width / 2 - GIZMO_OFFSET,
        y,
        prismData.midZ
    );

    north.position.set(
        prismData.midX,
        y,
        prismData.midZ - prismData.length / 2 - GIZMO_OFFSET
    );

    south.position.set(
        prismData.midX,
        y,
        prismData.midZ + prismData.length / 2 + GIZMO_OFFSET
    );
}



/** 여기서 부턴 private 한 함수 **/

/* 2차원 gizmo UI 생성 함수 */
function createGizmoBubble(mesh, handlers){
    /* UI를 생성하고 */
    const bubbleElement = createGizmoBubbleElement();
    
    /* UI에 이벤트 기능을 적용하고 */
    bindGizmoBubbleEvents(bubbleElement, handlers);

    /* UI가 위치할 공간을 설정한다 */
    gizmoBubble = new CSS2DObject(bubbleElement);
    gizmoBubble.position.copy(getBubblePosition(mesh));
    mesh.add(gizmoBubble);
}

/* UI 생성하는 함수 */
function createGizmoBubbleElement() {
    const element = document.createElement('div');
    element.className = 'gizmo-bubble';

    /* 움직이기 아이콘 */
    const moveIcon = renderToStaticMarkup(
        React.createElement(Move, { size: 30, strokeWidth: 1.6 })
    );

    const rotateCW = renderToStaticMarkup(
        React.createElement(RotateCw, { size: 17, strokeWidth: 2.6 })
    );

    const rotateCCW = renderToStaticMarkup(
        React.createElement(RotateCcw, { size: 17, strokeWidth: 2.6 })
    );

    element.innerHTML = `
        <button class="gizmo-bubble__rotate-button" data-action="rotate-cw">
            ${rotateCW}
        </button>
        <button class="gizmo-bubble__move-button" data-action="move">
            ${moveIcon}
        </button>
        <button class="gizmo-bubble__rotate-button" data-action="rotate-ccw">
            ${rotateCCW}
        </button>
    `;

    return element;
}

/* 해당 UI에 이벤트를 붙이는 함수 */
function bindGizmoBubbleEvents(element, { onMove }) {
    const moveButton = element.querySelector(
        '[data-action="move"]'
    );

    /* 중앙: 이동 버튼 */
    moveButton.addEventListener('mousedown', (event) => {
        event.stopPropagation();
        onMove?.('start');
    });
    moveButton.addEventListener('mouseup', (event) => {
        event.stopPropagation();
        onMove?.('end');
    });
    moveButton.addEventListener('click', (event) => {
        event.stopPropagation();
        onMove?.('click');
    });  
    
    const rotateCwButton = element.querySelector(
        '[data-action="rotate-cw"]'
    );

    /* 우측: 회전 버튼 */
    rotateCwButton.addEventListener('mousedown', stopEvent);
    rotateCwButton.addEventListener('mouseup', stopEvent);
    rotateCwButton.addEventListener('click', (event) => {
        event.stopPropagation();
        console.log('시계 방향 회전 클릭');
    }); 

    const rotateCcwButton = element.querySelector(
        '[data-action="rotate-ccw"]'
    );

    /* 좌측: 회전 버튼 */
    rotateCcwButton.addEventListener('mousedown', stopEvent);
    rotateCcwButton.addEventListener('mouseup', stopEvent);
    rotateCcwButton.addEventListener('click', (event) => {
        event.stopPropagation();
        console.log('시계 반대 방향 회전 클릭');
    });    
}

function stopEvent(event) {
    event.stopPropagation();
}

/* UI 위치 적용 함수 */
function getBubblePosition(mesh) {
    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());

    const worldPosition = new THREE.Vector3(
        center.x,
        box.max.y + 0.6,
        center.z
    );

    return mesh.worldToLocal(worldPosition);
}