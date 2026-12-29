import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const categorySchema = new Schema({
  name: { type: String, required: true, trim: true },
  /** Lower-case name: makes "Python" and "python" the same category. */
  key: { type: String, required: true, unique: true },
});

export type CategoryRecord = InferSchemaType<typeof categorySchema> & { _id: Types.ObjectId };
export const CategoryModel = model('Category', categorySchema);
