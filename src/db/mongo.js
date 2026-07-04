import mongoose from 'mongoose';
import { config } from '../config/index.js';
import { logger } from '../config/logger.js';

const log = logger.child({ mod: 'mongo' });

let connected = false;

export async function connectMongo() {
  if (connected) return mongoose.connection;
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  connected = true;
  log.info({ uri: maskUri(config.MONGO_URI) }, 'MongoDB connected');
  return mongoose.connection;
}

export async function disconnectMongo() {
  if (!connected) return;
  await mongoose.disconnect();
  connected = false;
}

function maskUri(uri) {
  return uri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@');
}
