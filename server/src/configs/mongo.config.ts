import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectMongo(): Promise<void> {
  const uriHasCredentials = /^mongodb(\+srv)?:\/\/[^/]*@/.test(env.MONGODB_URI);
  const auth =
    !uriHasCredentials && env.MONGODB_USERNAME && env.MONGODB_PASSWORD
      ? { auth: { username: env.MONGODB_USERNAME, password: env.MONGODB_PASSWORD } }
      : {};
  await mongoose.connect(env.MONGODB_URI, {
    dbName: env.MONGODB_DB_NAME,
    serverSelectionTimeoutMS: 10_000,
    monitorCommands: env.NODE_ENV === 'test',
    ...auth,
  });
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
}
