import type { Request, Response } from 'express';
import { getApiApp } from '../server/app.ts';

export default async function handler(req: Request, res: Response) {
  const app = await getApiApp();
  return app(req, res);
}
