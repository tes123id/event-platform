import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler } from 'express';

export interface RequestWithId extends Request {
  id: string;
}

export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.header('x-request-id');
  const id = incoming && incoming.length <= 128 ? incoming : randomUUID();

  (req as RequestWithId).id = id;
  res.setHeader('x-request-id', id);
  next();
};
