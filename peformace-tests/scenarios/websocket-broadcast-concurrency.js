/*
 * 동시 WebSocket Broadcast 충돌 측정 시나리오
 *
 * setup()
 * → 로그인
 * → 프로젝트·권한 준비
 * → setupData 반환
 *
 * default(setupData)
 * → VU별 사용자 선택
 * → 동일 프로젝트 WebSocket 연결
 * → CURSOR_MOVE 반복 전송
 * → broadcast 수신 및 종료 상태 측정
 *
 * handleSummary()
 * → 오류율·1011 종료·송수신량 결과 저장
 */

/* 
 * 실행 명령어는 다음과 같다: 
 * 1-1. 서버 키기(serialization 활성화): cd backend && gradlew.bat bootRun
 * 1-2. 서버 키기(serialization 비활성화): cd backend && gradlew.bat bootRun --args="--websocket.send-serialization-enabled=false"
 * 2. k6 시나리오 돌리기: k6 run .\peformace-tests\scenarios\websocket-broadcast-concurrency.js 
 */

import ws from 'k6/ws';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

import { prepareUsers } from '../helpers/auth.js';
import { prepareProjectFixture } from '../helpers/project-fixture.js';

const USER_DATA = JSON.parse(open('../data/user-data.json'));
const CURSOR_DATA = JSON.parse(open('../data/cursor-move-data.json'));
const WS_BASE_URL = __ENV.WS_BASE_URL || 'ws://localhost:8000';

/* 측정하기 */
const sentMessageCount = new Counter('broadcast_sent_messages');
const receivedMessageCount = new Counter('broadcast_received_messages');
const websocketErrorCount = new Counter('broadcast_websocket_errors');
const close1011Count = new Counter('broadcast_close_1011');
const normalCloseCount = new Counter('broadcast_normal_closes');


export const options = {
    scenarios: {
        websocket_broadcast_concurrency: {
            executor: 'per-vu-iterations',
            vus: Number(__ENV.VUS || 10),
            iterations: 1,
            maxDuration: '1m'
        }
    },

    thresholds: {
        checks: ['rate==1'],
        broadcast_websocket_errors: ['count==0'],
        broadcast_close_1011: ['count==0']
    }
};


/* 시나리오 초기 설정 */
export function setup() {
    const users = prepareUsers(USER_DATA);

    return prepareProjectFixture(users);
}


/*
 * 각 VU가 같은 프로젝트에 접속한 후 CURSOR_MOVE를 반복 전송한다.
 * 동시에 다른 사용자가 보낸 broadcast 메시지와 연결 종료 상태를 측정한다.
 */
export default function websocketBroadcastConcurrency(setupData) {
    const assignmentIndex = (__VU - 1) % setupData.assignments.length;
    const assignment = setupData.assignments[assignmentIndex];

    const socketUrl =
        `${WS_BASE_URL}/ws/cursor` +
        `?projectId=${setupData.projectId}` +
        `&token=${encodeURIComponent(assignment.accessToken)}`;

    const response = ws.connect(socketUrl, {}, (socket) => {
        socket.on('open', () => {
            for (
                let index = 0;
                index < CURSOR_DATA.moveCount;
                index++
            ) {
                socket.setTimeout(() => {
                    const gridX =
                        CURSOR_DATA.startGridX +
                        ((index * CURSOR_DATA.step) %
                            (CURSOR_DATA.maxGridX - CURSOR_DATA.startGridX + 1));

                    socket.send(JSON.stringify({
                        type: 'CURSOR_MOVE',
                        projectId: setupData.projectId,
                        gridX,
                        gridZ: CURSOR_DATA.startGridZ,
                        gridY: CURSOR_DATA.gridY
                    }));

                    sentMessageCount.add(1);
                }, (index + 1) * CURSOR_DATA.intervalMs);
            }

            const closeDelay =
                CURSOR_DATA.moveCount *
                CURSOR_DATA.intervalMs +
                1000;

            socket.setTimeout(() => {
                socket.close();
            }, closeDelay);
        });

        /* 다른 사용자가 보낸 CURSOR_MOVE broadcast 집계 */
        socket.on('message', (rawMessage) => {
            const message = JSON.parse(rawMessage);

            if (message.type === 'CURSOR_MOVE') {
                receivedMessageCount.add(1);
            }
        });

        socket.on('error', () => {
            websocketErrorCount.add(1);
        });

        /* 서버 내부 오류로 종료됐는지 확인 */
        socket.on('close', (code) => {
            if (code === 1011) {
                close1011Count.add(1);
                return;
            }

            if (code === 1000) {
                normalCloseCount.add(1);
            }
        });
    });

    check(response, {
        'WebSocket 연결 성공':
            (result) => result !== null && result.status === 101
    });
}


/*
 * k6 측정 결과를 JSON 파일로 저장한다.
 * 개선 전과 세션 전송 직렬화 적용 후 동일한 시나리오로 비교한다.
 */
export function handleSummary(result) {
    const summary = {
        testRunDurationMs: result.state.testRunDurationMs,
        checks: result.metrics.checks,
        sentMessages: result.metrics.broadcast_sent_messages,
        receivedMessages: result.metrics.broadcast_received_messages,
        websocketErrors: result.metrics.broadcast_websocket_errors,
        close1011: result.metrics.broadcast_close_1011,
        normalCloses: result.metrics.broadcast_normal_closes
    };

    return {
        'peformace-tests/results/websocket-broadcast-result.json':
            JSON.stringify(summary, null, 2),

        stdout:
            'WebSocket Broadcast 동시성 테스트가 완료되었습니다.\n'
    };
}
