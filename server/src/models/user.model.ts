import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

export const ROLES = ['host', 'player'] as const;
export type Role = (typeof ROLES)[number];

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  displayName: { type: String, required: true, trim: true },
  role: { type: String, enum: ROLES, required: true, default: 'host' },
  /** Missing on accounts older than email confirmation, which count as confirmed. */
  emailVerified: { type: Boolean },
  /** Waiting for its owner to open the link sent there. */
  pendingEmail: { type: String, lowercase: true, trim: true },
  createdAt: { type: Date, default: () => new Date(), immutable: true },
});

export type UserRecord = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export const UserModel = model('User', userSchema);
