import type { Request } from 'express';
import { AppError } from './app-error';

export function getRouteParam(req: Request, name: string): string {
  const value = req.params[name];

  if (typeof value !== 'string' || value.length === 0) {
    throw new AppError(400, 'INVALID_PARAM', `Parameter ${name} tidak valid.`);
  }

  return value;
}
