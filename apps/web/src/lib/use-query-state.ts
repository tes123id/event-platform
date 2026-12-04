import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useQueryState(
  key: string,
  defaultValue = '',
): [string, (value: string, options?: { replace?: boolean }) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const value = searchParams.get(key) ?? defaultValue;

  const setValue = useCallback(
    (next: string, options?: { replace?: boolean }) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          if (next) {
            params.set(key, next);
          } else {
            params.delete(key);
          }
          return params;
        },
        { replace: options?.replace ?? true },
      );
    },
    [key, setSearchParams],
  );

  return [value, setValue];
}

export function useQueryFilters(): (
  updates: Record<string, string | number | null | undefined>,
) => void {
  const [, setSearchParams] = useSearchParams();

  return useCallback(
    (updates: Record<string, string | number | null | undefined>) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          for (const [key, value] of Object.entries(updates)) {
            if (value === undefined || value === null || value === '') {
              params.delete(key);
            } else {
              params.set(key, String(value));
            }
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
}

export function useQueryNumberState(
  key: string,
  defaultValue = 1,
): [number, (value: number, options?: { replace?: boolean }) => void] {
  const [raw, setRaw] = useQueryState(key, '');
  const parsed = Number(raw);
  const value = Number.isInteger(parsed) && parsed > 0 ? parsed : defaultValue;

  const setValue = useCallback(
    (next: number, options?: { replace?: boolean }) => {
      setRaw(next > 1 ? String(next) : '', options);
    },
    [setRaw],
  );

  return [value, setValue];
}
