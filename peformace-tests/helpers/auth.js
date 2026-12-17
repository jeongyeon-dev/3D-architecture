/** 테스트를 수행할 가상 유저를 load하는 과정을 담고 있다 **/

import http from 'k6/http';
import encoding from 'k6/encoding';

const API_BASE_URL = __ENV.API_BASE_URL || 'http://localhost:8000';

/* 로그인 수행 이후 반환값 제공 */
export function loginUser(user) {
    return http.post(
        `${API_BASE_URL}/auth/login`,
        JSON.stringify({
            username: user.username,
            password: user.password
        }),
        {
            headers: {
                'Content-Type': 'application/json'
            },
            tags: {
                name: 'auth-login'
            }
        }
    );
}

/* 화원가입 요청 함수: 존재하지 않는 유저의 경우 */
export function signupUser(user) {
    return http.post(
        `${API_BASE_URL}/auth/signup`,
        JSON.stringify({
            username: user.username,
            nickname: user.nickname,
            password: user.password
        }),
        {
            headers: {
                'Content-Type': 'application/json'
            },
            tags: {
                name: 'auth-signup'
            }
        }
    );
}

/* 응답에서 토큰 꺼내기 */
function getAccessToken(response, username) {
    const body = response.json();
    const accessToken = body.access_token;

    if (!accessToken) {
        throw new Error(`${username}: Access Token이 없습니다.`);
    }

    return accessToken;
}

/* JWT subject에 들어 있는 백엔드 userId를 꺼낸다. */
function getUserId(accessToken) {
    const payload = accessToken.split('.')[1];
    const decoded = encoding.b64decode(payload, 'rawurl', 's');
    return Number(JSON.parse(decoded).sub);
}

/*
 * 주 함수:
 * => 로그인을 우선 시도
 * => 계정이 없다면? .. 회원가입 후 다시 로그인
 * => 성공 시, Access Token을 반환
 */
export function ensureUser(user) {
    const loginResponse = loginUser(user);
    const loginBody = loginResponse.json();

    if (loginResponse.status === 200 && loginBody.success) {
        return getAccessToken(loginResponse, user.username);
    }

    if (loginResponse.status !== 200) {
        throw new Error(
            `${user.username}: 로그인 실패 (${loginResponse.status})`
        );
    }

    const signupResponse = signupUser(user);

    if (signupResponse.status !== 200 && signupResponse.status !== 201) {
        throw new Error(
            `${user.username}: 회원가입 실패 (${signupResponse.status})`
        );
    }

    const retryLoginResponse = loginUser(user);

    if (retryLoginResponse.status !== 200) {
        throw new Error(
            `${user.username}: 회원가입 후 로그인 실패 ` +
            `(${retryLoginResponse.status})`
        );
    }

    return getAccessToken(retryLoginResponse, user.username);
}

/* 테스트 사용자 전체 준비: 유저 정보와 accessToken 묶어서 반환 */
export function prepareUsers(users) {
    return users.map((user) => {
        const accessToken = ensureUser(user);

        return {
            ...user,
            userId: getUserId(accessToken),
            accessToken
        };
    });
}
