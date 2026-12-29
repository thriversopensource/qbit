import { CategoryModel, type CategoryRecord } from '../models/category.model.js';

export const categoryRepository = {
  /** Waits for the unique index, which is what makes concurrent inserts safe. */
  ready: async () => {
    await CategoryModel.init();
  },
  list: () => CategoryModel.find().sort({ key: 1 }).lean<CategoryRecord[]>().exec(),
  count: () => CategoryModel.countDocuments().exec(),
  exists: async (name: string) => (await CategoryModel.exists({ name })) !== null,
  create: async (name: string): Promise<CategoryRecord> =>
    (await CategoryModel.create({ name, key: name.toLowerCase() })).toObject(),
  remove: async (id: string) => (await CategoryModel.deleteOne({ _id: id })).deletedCount === 1,
};
