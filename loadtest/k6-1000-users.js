// Load test: 1000 users using the app at the same time.
//
// Install k6 (Windows):   winget install k6 --source winget
// Run against the site:   k6 run -e BASE_URL=https://usermanagementsystem.koreacentral.cloudapp.azure.com loadtest/k6-1000-users.js
//
// What one virtual user does (like a real person in the User Panel):
//   1. logs in once (test account created in setup)
//   2. every 5-15 seconds calls an API with its access token
//   3. when the token expires (401) it refreshes, like the browser does
//
// Note: creates ONE account "loadtest-<time>@example.com" in the database.
// Run it at a quiet time; it puts real load on the server.

import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:8081';
const PASSWORD = 'LoadTest123';

export const options = {
  scenarios: {
    users: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 1000 },  // ramp up to 1000 users
        { duration: '3m', target: 1000 },  // hold 1000 users
        { duration: '30s', target: 0 },    // ramp down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],        // less than 1% errors
    http_req_duration: ['p(95)<800'],      // 95% of requests faster than 800 ms
  },
};

const JSON_HEADERS = { 'Content-Type': 'application/json', Origin: BASE };

export function setup() {
  const email = `loadtest-${Date.now()}@example.com`;
  const res = http.post(`${BASE}/api/auth/signup`,
    JSON.stringify({ name: 'Load Test', email, password: PASSWORD }),
    { headers: JSON_HEADERS });
  check(res, { 'test account created': (r) => r.status === 201 });
  return { email };
}

function login(email) {
  const res = http.post(`${BASE}/api/auth/login`,
    JSON.stringify({ email, password: PASSWORD }),
    { headers: JSON_HEADERS, tags: { name: 'login' } });
  check(res, { 'login 200': (r) => r.status === 200 });
  return res.status === 200 ? res.json('accessToken') : null;
}

export default function (data) {
  // one login per virtual user, then keep using the token
  if (!__ITER || !globalThis.token) {
    globalThis.token = login(data.email);
    if (!globalThis.token) { sleep(5); return; }
  }

  let res = http.get(`${BASE}/api/auth/me`, {
    headers: { Authorization: `Bearer ${globalThis.token}` },
    tags: { name: 'me' },
  });

  if (res.status === 401) {
    // access token expired -> refresh with the HttpOnly cookie (k6 keeps cookies per VU)
    const r = http.post(`${BASE}/api/auth/refresh`, null, { headers: { Origin: BASE }, tags: { name: 'refresh' } });
    globalThis.token = r.status === 200 ? r.json('accessToken') : login(data.email);
    res = http.get(`${BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${globalThis.token}` },
      tags: { name: 'me' },
    });
  }
  check(res, { 'me 200': (r) => r.status === 200 });

  sleep(5 + Math.random() * 10);  // a real user is not clicking all the time
}
