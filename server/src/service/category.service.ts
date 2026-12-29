import type { CategoryRecord } from '../models/category.model.js';
import { categoryRepository } from '../repository/category.repository.js';
import { HttpError } from '../utils/http-error.js';
import { isDuplicateKey } from '../utils/mongo-error.js';

const DEFAULTS = ['DSA', 'JavaScript', 'System Design', 'General'];

const toDto = ({ _id, name }: CategoryRecord) => ({ id: String(_id), name });

export const categoryService = {
  list: async () => (await categoryRepository.list()).map(toDto),
  names: async () => (await categoryRepository.list()).map(({ name }) => name),
  exists: (name: string) => categoryRepository.exists(name),

  async add(name: string) {
    try {
      return toDto(await categoryRepository.create(name));
    } catch (err) {
      if (isDuplicateKey(err)) throw new HttpError(409, 'CATEGORY_EXISTS', 'This category already exists');
      throw err;
    }
  },

  /** Quizzes store the name itself, so the ones that use a removed category keep it. */
  async remove(id: string) {
    if ((await categoryRepository.count()) <= 1) {
      throw new HttpError(409, 'LAST_CATEGORY', 'Keep at least one category');
    }
    if (!(await categoryRepository.remove(id))) {
      throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
    }
  },

  /** Fills an empty database on first start. Both API nodes may run this at the same time. */
  async ensureDefaults() {
    await categoryRepository.ready();
    if ((await categoryRepository.count()) > 0) return;
    for (const name of DEFAULTS) {
      await categoryRepository.create(name).catch((err: unknown) => {
        if (!isDuplicateKey(err)) throw err;
      });
    }
  },
};
