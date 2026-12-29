import { UserModel, type UserRecord } from '../models/user.model.js';

type NewUser = Pick<UserRecord, 'email' | 'passwordHash' | 'displayName' | 'role'> & { emailVerified: boolean };

export const userRepository = {
  create: async (user: NewUser): Promise<UserRecord> => (await UserModel.create(user)).toObject(),

  findById: (id: string) => UserModel.findById(id).lean<UserRecord>().exec(),

  /** Includes the hash, which every other query leaves out. */
  findByEmailWithHash: (email: string) =>
    UserModel.findOne({ email }).select('+passwordHash').lean<UserRecord>().exec(),

  findByEmail: (email: string) => UserModel.findOne({ email }).lean<UserRecord>().exec(),

  markVerified: async (id: string): Promise<void> => {
    await UserModel.updateOne({ _id: id }, { $set: { emailVerified: true } }).exec();
  },

  setPassword: async (id: string, passwordHash: string): Promise<void> => {
    await UserModel.updateOne({ _id: id }, { $set: { passwordHash } }).exec();
  },

  /** The link came by email, so using it also confirms the address. */
  resetPassword: async (id: string, passwordHash: string): Promise<void> => {
    await UserModel.updateOne({ _id: id }, { $set: { passwordHash, emailVerified: true } }).exec();
  },

  findByIdWithHash: (id: string) => UserModel.findById(id).select('+passwordHash').lean<UserRecord>().exec(),

  rename: (id: string, displayName: string) =>
    UserModel.findByIdAndUpdate(id, { $set: { displayName } }, { returnDocument: 'after' })
      .lean<UserRecord>()
      .exec(),

  setPendingEmail: async (id: string, email: string): Promise<void> => {
    await UserModel.updateOne({ _id: id }, { $set: { pendingEmail: email } }).exec();
  },

  /** False when another request replaced the pending address in the meantime. */
  applyPendingEmail: async (id: string, email: string): Promise<boolean> => {
    const update = { $set: { email, emailVerified: true }, $unset: { pendingEmail: 1 } };
    return (await UserModel.updateOne({ _id: id, pendingEmail: email }, update).exec()).matchedCount === 1;
  },

  upsertByEmail: (user: NewUser) =>
    UserModel.findOneAndUpdate({ email: user.email }, { $set: user }, { upsert: true, returnDocument: 'after' })
      .lean<UserRecord>()
      .orFail()
      .exec(),
};
