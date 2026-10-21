import { route, readJson } from '@/lib/http';
import { CategorySchema } from '@/lib/schemas';
import { listCategories, saveCategory } from '@/lib/users';

export const PUT = route<{ id: string }>(async ({ req, params }) => {
  await saveCategory(await readJson(req, CategorySchema), params.id);
  return { categories: await listCategories(true) };
}, { roles: ['admin', 'finance'] });
