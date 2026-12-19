import http from 'k6/http';

const API_BASE_URL =
    __ENV.API_BASE_URL || 'http://localhost:8000';

/* Spring Actuator에서 현재 DB 저장 누적 횟수를 조회한다. */
export function getDbWriteCount(accessToken) {
    const response = http.get(
        `${API_BASE_URL}/actuator/metrics/object.db.write`,
        {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        }
    );

    if (response.status === 404) {
        return 0;
    }

    if (response.status !== 200) {
        throw new Error(
            `DB 저장 횟수 조회 실패: ${response.status}`
        );
    }

    const count = response
        .json()
        .measurements
        .find((measurement) =>
            measurement.statistic === 'COUNT'
        );

    return count?.value ?? 0;
}