/** 메시지 송수신을 담당하는 부분이다 **/
import ws from 'k6/ws';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const WS_BASE_URL = __ENV.WS_BASE_URL || 'ws://localhost:8000';

export const socketMessageCount = new Counter('websocket_received_messages');
export const socketErrorCount = new Counter('websocket_errors');
export const lockDeniedCount = new Counter('object_lock_denied');


/* 프로젝트 ID와 JWT를 이용해 WebSocket 연결 주소를 만든다. */
export function buildSocketUrl(projectId, accessToken) {
    const project = encodeURIComponent(projectId);
    const token = encodeURIComponent(accessToken);

    return (
        `${WS_BASE_URL}/ws/cursor` +
        `?projectId=${project}` +
        `&token=${token}`
    );
}


/* 서버에서 받은 JSON 문자열을 객체로 변환한다. */
export function parseSocketMessage(rawMessage) {
    try {
        return JSON.parse(rawMessage);
    } catch (error) {
        socketErrorCount.add(1);
        console.error(
            `WebSocket 메시지 변환 실패: ${error.message}`
        );

        return null;
    }
}


/* 서버 메시지를 종류에 맞는 외부 handler로 전달한다. */
export function handleSocketMessage(rawMessage, handlers = {}) {
    const message = parseSocketMessage(rawMessage);

    if (!message) {
        return;
    }

    socketMessageCount.add(1);

    if (message.type === 'OBJECT_LOCK_DENIED') {
        lockDeniedCount.add(1);

        if (handlers.onLockDenied) {
            handlers.onLockDenied(message);
        }
    }

    if (handlers.onMessage) {
        handlers.onMessage(message);
    }

    const typeHandler = handlers[message.type];

    if (typeHandler) {
        typeHandler(message);
    }
}


/* JavaScript 객체를 JSON 문자열로 변환하여 소켓에 전송한다. */
export function sendSocketMessage(socket, message) {
    if (!socket) {
        throw new Error('WebSocket 객체가 없습니다.');
    }

    socket.send(JSON.stringify(message));
}


/** 클라이언트에서 보내는 메서드를 모방한 파트들 **/
/* 드래그 시작: 메시지를 전송 */
export function sendObjectDragStart(
    socket,
    projectId,
    objectId
) {
    sendSocketMessage(socket, {
        type: 'OBJECT_DRAG_START',
        projectId,
        objectId
    });
}


/* 드래그 중: 변경된 오브젝트 데이터를 전송. */
export function sendObjectTransform(
    socket,
    projectId,
    objectId,
    data
) {
    sendSocketMessage(socket, {
        type: 'OBJECT_TRANSFORM',
        projectId,
        objectId,
        data
    });
}


/* 드래그 종료: 최종 데이터를 전송 */
export function sendObjectDragEnd(
    socket,
    projectId,
    objectId,
    data
) {
    sendSocketMessage(socket, {
        type: 'OBJECT_DRAG_END',
        projectId,
        objectId,
        data
    });
}


/* 테스트 시나리오가 끝난 소켓을 정상적으로 종료한다. */
export function closeProjectSocket(socket) {
    if (socket) {
        socket.close();
    }
}


/*
 * websocket 연결 총괄 함수:
 * 프로젝트 WebSocket에 연결
 * 연결 시 => runScenario에 socket을 전달하여 편집 테스트를 시작
 */
export function connectProjectSocket(
    projectId,
    accessToken,
    handlers = {},
    runScenario
) {
    const socketUrl = buildSocketUrl(
        projectId,
        accessToken
    );

    const response = ws.connect(
        socketUrl,
        {
            tags: {
                name: 'project-websocket'
            }
        },
        (socket) => {
            socket.on('open', () => {
                if (handlers.onOpen) {
                    handlers.onOpen(socket);
                }

                if (runScenario) {
                    runScenario(socket);
                }
            });

            socket.on('message', (rawMessage) => {
                handleSocketMessage(
                    rawMessage,
                    handlers
                );
            });

            socket.on('error', (error) => {
                socketErrorCount.add(1);

                if (handlers.onError) {
                    handlers.onError(error);
                }
            });

            socket.on('close', () => {
                if (handlers.onClose) {
                    handlers.onClose();
                }
            });

            /* 시나리오 오류로 소켓이 남는 것을 방지한다. */
            socket.setTimeout(() => {
                closeProjectSocket(socket);
            }, 30000);
        }
    );

    check(response, {
        'WebSocket 연결 성공':
            (result) =>
                result !== null &&
                result.status === 101
    });

    return response;
}