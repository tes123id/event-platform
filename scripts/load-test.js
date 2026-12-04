/* global __ENV */
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  stages: [
    { duration: '30s', target: 25 },
    { duration: '1m', target: 75 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

export default function () {
  const events = http.get(`${BASE_URL}/api/v1/public/events?page=1&limit=12`);
  check(events, {
    'catalog 200': (response) => response.status === 200,
    'catalog success envelope': (response) => response.json('success') === true,
  });

  const health = http.get(`${BASE_URL}/health/ready`);
  check(health, {
    'readiness 200': (response) => response.status === 200,
  });

  sleep(1);
}
