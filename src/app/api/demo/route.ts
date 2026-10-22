import { z } from 'zod';
import { route, readJson, HttpError } from '@/lib/http';
import { demoStatus, runDemo } from '@/lib/demo';

export const GET = route(async () => demoStatus(), { perm: 'settings.manage' });

const Body = z.object({ action: z.enum(['load', 'reset', 'remove']), confirm: z.string().default('') });
export const POST = route(async ({ req, user }) => {
  const b = await readJson(req, Body);
  if (b.action !== 'load' && b.confirm !== b.action.toUpperCase()) throw new HttpError(400, 'confirm', `Type ${b.action.toUpperCase()} to confirm.`);
  await runDemo(user, b.action);
  return demoStatus();
}, { perm: 'settings.manage' });

// Building a year of demo data takes a few seconds.
export const maxDuration = 60;
