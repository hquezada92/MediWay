// MediWay k6 smoke & baseline load test.
// Usage:
//   k6 run -e BASE_URL=http://localhost:5080 \
//          -e EMAIL=doctor@democlinic.local \
//          -e PASSWORD='MediWay#Dev1' \
//          infra/loadtest/smoke.k6.js

import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: 10 },
    { duration: '30s', target: 25 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],     // < 1% errors
    http_req_duration: ['p(95)<300', 'p(99)<800'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5080';
const EMAIL = __ENV.EMAIL || 'doctor@democlinic.local';
const PASSWORD = __ENV.PASSWORD || 'MediWay#Dev1';

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  check(loginRes, { 'login succeeded (200)': (r) => r.status === 200 });
  const body = loginRes.json();
  return { token: body.accessToken };
}

export default function (data) {
  const headers = {
    Authorization: `Bearer ${data.token}`,
    'X-Correlation-ID': `k6-${__VU}-${__ITER}`,
  };

  const ready = http.get(`${BASE_URL}/ready`);
  check(ready, { '/ready is 200': (r) => r.status === 200 });

  const patients = http.get(`${BASE_URL}/api/v1/patients?page=1&pageSize=20`, { headers });
  check(patients, { 'patients list is 200': (r) => r.status === 200 });

  const appointments = http.get(`${BASE_URL}/api/v1/appointments?page=1&pageSize=20`, { headers });
  check(appointments, { 'appointments list is 200': (r) => r.status === 200 });

  sleep(0.5);
}
