import {
  healthResponseSchema,
  type HealthResponse,
  type PaginationMeta,
} from '@event-platform/shared';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<ApiSuccess<T>> {
  const response = await fetch(`/api/v1${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
    ...init,
  });

  const payload = (await response.json().catch(() => null)) as ApiResponse<T> | null;

  if (!payload) {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Respons API tidak valid.');
  }

  if (!response.ok || !payload.success) {
    const failure = payload as ApiFailure;
    throw new ApiError(
      response.status,
      failure.error?.code ?? 'API_ERROR',
      failure.error?.message ?? 'Terjadi kesalahan pada API.',
      failure.error?.details,
    );
  }

  return payload;
}

export async function apiUpload<T>(path: string, formData: FormData): Promise<ApiSuccess<T>> {
  const response = await fetch(`/api/v1${path}`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });

  const payload = (await response.json().catch(() => null)) as ApiResponse<T> | null;

  if (!payload) {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Respons API tidak valid.');
  }

  if (!response.ok || !payload.success) {
    const failure = payload as ApiFailure;
    throw new ApiError(
      response.status,
      failure.error?.code ?? 'API_ERROR',
      failure.error?.message ?? 'Terjadi kesalahan pada API.',
      failure.error?.details,
    );
  }

  return payload;
}

export async function fetchHealth(): Promise<HealthResponse['data']> {
  const response = await fetch('/health', {
    headers: { Accept: 'application/json' },
  });

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(response.status, 'HEALTH_UNAVAILABLE', 'API belum siap.');
  }

  const parsed = healthResponseSchema.safeParse(payload);

  if (!parsed.success) {
    throw new ApiError(500, 'INVALID_HEALTH_RESPONSE', 'Respons health check tidak valid.');
  }

  return parsed.data.data;
}
