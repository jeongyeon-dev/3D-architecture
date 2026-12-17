/* 
 * 프로젝트를 자동 생성하고, 가상의 user들을 가입시켜 "편집자" 권한 부여 
 * 이미 프로젝트가 있다면 기존 프로젝트를 사용 
 */
import http from 'k6/http';
import ws from 'k6/ws';
import { check, sleep } from 'k6';

/* helpers 폴더 기준으로 테스트용 오브젝트 데이터를 읽는다. */
const OBJECT_FIXTURES = JSON.parse(open('../data/object-data.json'));
const API_BASE_URL = __ENV.API_BASE_URL || 'http://localhost:8000';
const WS_BASE_URL = __ENV.WS_BASE_URL || 'ws://localhost:8000';
const TEST_PROJECT_TITLE = __ENV.TEST_PROJECT_TITLE || 'k6-object-edit-test';


/* JWT 인증 헤더를 만든다. */
function createAuthHeaders(accessToken) {
    return {
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`
        }
    };
}


/* 로그인 사용자가 접근 가능한 프로젝트에서 테스트 프로젝트를 찾는다. */
export function findTestProject(accessToken) {
    const response = http.get(
        `${API_BASE_URL}/projects`,
        createAuthHeaders(accessToken)
    );

    if (response.status !== 200) {
        throw new Error(
            `프로젝트 조회 실패: ${response.status}, ${response.body}`
        );
    }

    const projects = response.json();

    return projects.find(
        (project) => project.title === TEST_PROJECT_TITLE
    );
}


/* 테스트 프로젝트가 없다면? => 새로운 프로젝트를 생성 */
export function createTestProject(accessToken) {
    const response = http.post(
        `${API_BASE_URL}/projects/create`,
        JSON.stringify({
            title: TEST_PROJECT_TITLE
        }),
        createAuthHeaders(accessToken)
    );

    if (response.status !== 200 && response.status !== 201) {
        throw new Error(
            `테스트 프로젝트 생성 실패: ${response.status}`
        );
    }

    return response.json();
}


/* 테스트 프로젝트가 있으면 재사용하고, 없으면 생성 */
export function ensureTestProject(accessToken) {
    const existingProject = findTestProject(accessToken);

    if (existingProject) {
        return existingProject;
    }

    return createTestProject(accessToken);
}


/*
 * 테스트 사용자가 프로젝트 멤버인지 확인한다.
 * 이미 멤버라면 아무 작업도 하지 않고,
 * 멤버가 아니라면 EDITOR 권한으로 초대한다.
 */
export function ensureProjectMembers(
    projectId,
    ownerToken,
    users
) {
    for (const user of users) {
        /*
         * 이 URL과 요청 필드는 현재 회원 초대 API에 맞춰야 한다.
         * users에는 userId가 포함되어 있어야 한다.
         */
        const response = http.put(
            `${API_BASE_URL}/projects/members/role`,
            JSON.stringify({
                user_id: user.userId,
                project_id: projectId,
                role: 'EDITOR'
            }),
            createAuthHeaders(ownerToken)
        );

        /*
         * 200: 새로 초대하거나 기존 권한 확인 완료
         * 409: 이미 등록된 사용자로 간주
         */
        if (response.status !== 200 && response.status !== 409) {
            throw new Error(
                `${user.username}: 프로젝트 멤버 준비 실패 ` +
                `(${response.status})`
            );
        }
    }
}


/* 테스트 프로젝트에 저장된 현재 오브젝트 목록을 가져온다. */
export function getProjectObjects(projectId, accessToken) {
    const response = http.get(
        `${API_BASE_URL}/projects/${projectId}`,
        createAuthHeaders(accessToken)
    );

    if (response.status !== 200) {
        throw new Error(
            `프로젝트 오브젝트 조회 실패: ${response.status}`
        );
    }

    const result = response.json();

    /*
     * 프로젝트 API 반환 형태에 맞춰 하나만 남기면 된다.
     */
    if (Array.isArray(result)) {
        return result;
    }

    return result.objects || [];
}


/* WebSocket으로 테스트용 오브젝트 하나를 생성하고 영속화한다. */
function createTestObject(
    socket,
    projectId,
    fixture
) {
    const objectId = fixture.id;

    const objectData = {
        id: objectId,
        type: 'roof',
        data: fixture
    };

    socket.send(JSON.stringify({
        type: 'OBJECT_CREATE_START',
        projectId,
        objectId,
        parentObjectId: null
    }));

    socket.send(JSON.stringify({
        type: 'OBJECT_CREATE_TRANSFORM',
        projectId,
        objectId,
        parentObjectId: null,
        data: objectData
    }));

    socket.send(JSON.stringify({
        type: 'OBJECT_CREATE_END',
        projectId,
        objectId,
        parentObjectId: null,
        data: objectData
    }));
}


/*
 * 기존 오브젝트 ID와 fixture ID를 비교한다.
 * 존재하지 않는 오브젝트만 WebSocket으로 생성한다.
 */
export function ensureTestObjects(
    projectId,
    accessToken
) {
    const currentObjects = getProjectObjects(projectId, accessToken);

    const existingObjectIds = new Set(
        currentObjects.map((object) => object.id)
    );

    const missingFixtures = OBJECT_FIXTURES.filter(
        (fixture) => !existingObjectIds.has(fixture.id)
    );

    if (missingFixtures.length === 0) {
        return OBJECT_FIXTURES.map((fixture) => fixture.id);
    }

    const socketUrl =
        `${WS_BASE_URL}/ws/cursor` +
        `?projectId=${projectId}` +
        `&token=${accessToken}`;

    const response = ws.connect(socketUrl, {}, (socket) => {
        socket.on('open', () => {
            for (const fixture of missingFixtures) {
                createTestObject(
                    socket,
                    projectId,
                    fixture
                );
            }

            /*
             * 마지막 메시지가 서버에서 처리될 시간을 잠시 확보한다.
             */
            socket.setTimeout(() => {
                socket.close();
            }, 500);
        });
    });

    check(response, {
        'fixture WebSocket 연결 성공':
            (result) => result && result.status === 101
    });

    sleep(0.5);

    return OBJECT_FIXTURES.map((fixture) => fixture.id);
}


/*
 * 총괄 함수:
 * 프로젝트, 멤버, 오브젝트를 모두 준비하고
 * 실제 편집 시나리오에서 사용할 정보를 반환한다.
 */
export function prepareProjectFixture(users) {
    
    /* 1. 테스트 소유자 기반으로 프로젝트 준비 */
    const owner = users[0];
    const project = ensureTestProject(
        owner.accessToken
    );

    /* 2. 나머지 초대된 사용자에게 "편집자" 권한 유무 검사 및 수행 */
    ensureProjectMembers(
        project.id,
        owner.accessToken,
        users.slice(1)
    );

    /* 3. 시뮬레이션에서 조작될 프로젝트 내 object를 준비 및 수행
       : 정확히는 OBJECT_CREATE를 먼저 수행을 하는 것
       : 이후 시뮬레이션에서 OBJECT_TRANSFORM이 측정 대상이기 때문 */
    const objectIds = ensureTestObjects(
        project.id,
        owner.accessToken
    );

    return {
        projectId: project.id,

        assignments: users.map((user, index) => ({
            userId: user.userId,
            username: user.username,
            accessToken: user.accessToken,
            objectId: objectIds[index],
            initialData: OBJECT_FIXTURES[index]
        }))
    };
}
