import { route, readJson } from '@/lib/http';
import { CategorySchema } from '@/lib/schemas';
import { listCategories, saveCategory } from '@/lib/users';

export const GET = route(async ({ req }) => ({ categories: await listCategories(new URL(req.url).searchParams.get('all') === '1') }));
export const POST = route(async ({ req }) => { await saveCategory(await readJson(req, CategorySchema)); return { categories: await listCategories(true) }; }, { roles: ['admin', 'finance'] });
