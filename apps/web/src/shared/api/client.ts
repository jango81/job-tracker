import axios from 'axios';
import { getAccessToken } from './token-store';

const API_BASE_URL = '/api/v1';

/**
 * The single HTTP client of the app. Nothing else imports `axios` or calls `fetch`.
 *
 * Every request function takes `signal?: AbortSignal` and passes it on as
 * `api.get(url, { signal })`. Query hooks pass TanStack Query's signal through:
 * `queryFn: ({ signal }) => fetchX(signal)`, so leaving a page aborts its requests.
 */
export const api = axios.create({ baseURL: API_BASE_URL });

api.interceptors.request.use((config) => {
  // Read at request time, so a token set after this module loaded is used.
  const token = getAccessToken();
  if (token !== null) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptors are registered in this order, and axios runs them in
// registration order:
// 1. Token refresh on 401 (task 13.3). It must run BEFORE the problem mapper,
//    so a 401 is retried before it is turned into an error.
// 2. Problem Details mapper (task 13.1, step 2): turns `application/problem+json`
//    responses into a typed `ProblemDetailsError`.
