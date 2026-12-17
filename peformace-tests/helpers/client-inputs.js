/*
 * 실제 데이터가 아닌, 클라이언트에서 보내는 데이터를 그럴싸하게 모방한 것들이다
 * 흐름은 다음과 같다: prism 오브젝트를 한쪽 gizmo arrow로 반복적으로 축소/확대 하는 것
 */


/* 깊은 복사: 원본 prismData가 변경되지 않도록 */
export function clonePrismData(prismData) {
    return JSON.parse(JSON.stringify(prismData));
}

/*
 * 한쪽 Gizmo 화살표가 이동한 한 시점의 prismData를 만들기
 * axis는 'x' 또는 'z', offset은 이동한 그리드 칸 수
 */
export function createPrismFrame(
    originalData,
    axis,
    offset,
    gridSize = 0.25
) {
    /* 깊은 복사 수행 */
    const frame = clonePrismData(originalData);

    if (axis === 'x') {
        frame.endPoint.gridX = originalData.endPoint.gridX + offset;
    } else if (axis === 'z') {
        frame.endPoint.gridZ = originalData.endPoint.gridZ + offset;
    } else {
        throw new Error(`지원하지 않는 이동 축입니다: ${axis}`);
    }

    frame.midX =
        (
            frame.startPoint.gridX +
            frame.endPoint.gridX
        ) * gridSize / 2;

    frame.midZ =
        (
            frame.startPoint.gridZ +
            frame.endPoint.gridZ
        ) * gridSize / 2;

    frame.width =
        Math.abs(
            frame.endPoint.gridX -
            frame.startPoint.gridX
        ) * gridSize;

    frame.length =
        Math.abs(
            frame.endPoint.gridZ -
            frame.startPoint.gridZ
        ) * gridSize;

    return frame;
}


/*
 * 기존 endPoint의 진행 방향을 기준으로
 * 목표 거리까지 단계적으로 확장되는 데이터를 만든다.
 */
export function createForwardFrames(
    prismData,
    axis,
    distance,
    steps
) {
    const start =
        axis === 'x'
            ? prismData.startPoint.gridX
            : prismData.startPoint.gridZ;

    const end =
        axis === 'x'
            ? prismData.endPoint.gridX
            : prismData.endPoint.gridZ;

    const direction = end >= start ? 1 : -1;
    const frames = [];

    for (let step = 1; step <= steps; step++) {
        const offset = Math.round(
            direction * distance * (step / steps)
        );

        frames.push(
            createPrismFrame(
                prismData,
                axis,
                offset
            )
        );
    }

    return frames;
}


/*
 * 확장된 위치에서 원래 위치까지 단계적으로 돌아오는
 * prismData 목록을 만든다.
 */
export function createBackwardFrames(
    prismData,
    axis,
    distance,
    steps
) {
    const start =
        axis === 'x'
            ? prismData.startPoint.gridX
            : prismData.startPoint.gridZ;

    const end =
        axis === 'x'
            ? prismData.endPoint.gridX
            : prismData.endPoint.gridZ;

    const direction = end >= start ? 1 : -1;
    const frames = [];

    for (let step = steps - 1; step >= 0; step--) {
        const offset = Math.round(
            direction * distance * (step / steps)
        );

        frames.push(
            createPrismFrame(
                prismData,
                axis,
                offset
            )
        );
    }

    return frames;
}


/*
 * 총괄 함수:
 * 한쪽 Gizmo 화살표가 일정 거리까지 이동한 후
 * 제자리로 돌아오는 전체 클라이언트 입력을 만든다.
 */
export function createGizmoMovement(
    prismData,
    {
        axis = 'x',
        distance = 8,
        steps = 8
    } = {}
) {
    const forwardFrames = createForwardFrames(
        prismData,
        axis,
        distance,
        steps
    );

    const backwardFrames = createBackwardFrames(
        prismData,
        axis,
        distance,
        steps
    );

    /* 시계열 형태의 데이터: 확장 → 최대 확장 → 축소 → 원위치 */
    return [
        ...forwardFrames,
        ...backwardFrames
    ];
}


/* TRANSFORM_END 용 데이터 생성 */
export function getFinalPrismData(frames) {
    if (!frames || frames.length === 0) {
        throw new Error('생성된 prismData가 없습니다.');
    }

    return clonePrismData(
        frames[frames.length - 1]
    );
}