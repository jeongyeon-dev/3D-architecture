/* 
 * DB-영속화 분리 성능을 측정하는 실제 시나리오.. 흐름은 다음과 같다:
 * setup()
 * → 로그인
 * → 프로젝트·오브젝트 준비
 * → setupData 반환

 * default(setupData)
 * → 현재 사용자와 오브젝트 선택
 * → Transform 데이터 생성
 * → WebSocket 연결
 * → START → TRANSFORM → END

 * handleSummary()
 * → 결과 저장
 */

/* 
 * 실행 명령어는 다음과 같다: 
 * 1. 서버 키기: cd backend && gradlew.bat bootRun
 * 2. k6 시나리오 돌리기: k6 run .\peformace-tests\scenarios\object-edit-websocket.js 
 */


import { Trend, Counter } from 'k6/metrics';
import { prepareUsers } from '../helpers/auth.js';
import { prepareProjectFixture} from '../helpers/project-fixture.js';

import {
    connectProjectSocket,
    sendObjectDragStart,
    sendObjectTransform,
    sendObjectDragEnd,
    closeProjectSocket
} from '../helpers/websocket.js';

import {
    createGizmoMovement,
    getFinalPrismData
} from '../helpers/client-inputs.js';


/* 테스트 사용자 10명의 정보를 초기화 단계에서 한 번만 읽는다. */
const USER_DATA = JSON.parse(open('../data/user-data.json'));
const TRANSFORM_INTERVAL_MS = Number(__ENV.TRANSFORM_INTERVAL_MS || 50);


/* 전체 드래그 시나리오 실행시간을 기록. */
const editScenarioDuration = new Trend('object_edit_scenario_duration', true);

/* 정상적으로 완료된 드래그 횟수를 기록. */
const completedEditCount = new Counter('completed_object_edits');


/* k6 가상 사용자 수와 반복 횟수를 설정한다. */
export const options = {
    scenarios: {
        object_edit_websocket: {
            executor: 'per-vu-iterations',
            vus: Number(__ENV.VUS || 10),
            iterations: 1,
            maxDuration: '1m'
        }
    },

    thresholds: {
        checks: [
            'rate==1'
        ],

        websocket_errors: [
            'count==0'
        ],

        object_lock_denied: [
            'count==0'
        ]
    }
};


/*
 * 테스트 실행 전 준비 및 설정단계: 
 * 사용자, 프로젝트, 권한, 오브젝트 10개를 준비한다.
 */
export function setup() {
    const users = prepareUsers(USER_DATA);

    return prepareProjectFixture(users);
}


/* 각 가상 사용자가 자신의 오브젝트를 변형하는 전체 시나리오 */
export default function objectEditWebSocket(setupData) {
    const assignmentIndex = (__VU - 1) % setupData.assignments.length;
    const assignment = setupData.assignments[assignmentIndex];
    const frames = createGizmoMovement(
        assignment.initialData,
        {
            axis: 'x',
            distance: 8,
            steps: 8
        }
    );

    connectProjectSocket(
        setupData.projectId,
        assignment.accessToken,
        {
            onLockDenied(message) {
                console.error(
                    `${assignment.username}: 락 획득 거절, ` +
                    `objectId=${message.object_id}`
                );
            },
            onError(error) {
                console.error(
                    `${assignment.username}: WebSocket 오류: ${error}`
                );
            }
        },
        (socket) => {
            const startedAt = Date.now();

            /* 드래그 시작 */
            sendObjectDragStart(
                socket,
                setupData.projectId,
                assignment.objectId
            );

            /* 일정한 간격으로 Transform 전송 */
            frames.forEach((frame, index) => {
                socket.setTimeout(() => {
                    sendObjectTransform(
                        socket,
                        setupData.projectId,
                        assignment.objectId,
                        frame
                    );
                }, (index + 1) * TRANSFORM_INTERVAL_MS);
            });

            const endDelay =
                (frames.length + 1) * TRANSFORM_INTERVAL_MS;

            /* 마지막 상태 확정 후 연결 종료 */
            socket.setTimeout(() => {
                sendObjectDragEnd(
                    socket,
                    setupData.projectId,
                    assignment.objectId,
                    getFinalPrismData(frames)
                );

                completedEditCount.add(1);
                editScenarioDuration.add(Date.now() - startedAt);

                socket.setTimeout(() => {
                    closeProjectSocket(socket);
                }, 200);
            }, endDelay);
        }
    );
}


/* k6 측정 결과 전체를 JSON 파일로 저장 */
export function handleSummary(result) {
    return {
        'peformace-tests/results/object-edit-result.json':
            JSON.stringify(result, null, 2),

        stdout:
            '오브젝트 편집 테스트가 완료되었습니다.\n' +
            '결과: peformace-tests/results/object-edit-result.json\n'
    };
}
