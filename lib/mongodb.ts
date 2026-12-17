import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI!;

if (!MONGODB_URI) {
  throw new Error("Please define MONGODB_URI in .env.local");
}

type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };

const store = global as typeof global & { mongoose?: Cache };
const cached: Cache = (store.mongoose ??= { conn: null, promise: null });

async function connectDB() {
  if (cached.conn) return cached.conn;

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI).then((mongoose) => {
      return mongoose;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null; // otherwise the failed attempt is reused until a restart
    throw error;
  }
  return cached.conn;
}

export default connectDB;
