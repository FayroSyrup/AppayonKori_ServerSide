import { MongoClient } from "mongodb";

let promise;
let db;

// reuse one connection, this matters on vercel
export async function connectDB() {
  if (db) return db;
  if (!promise) {
    promise = new MongoClient(process.env.MONGODB_URI)
      .connect()
      .then((client) => (db = client.db(process.env.DB_NAME)))
      .catch((error) => {
        promise = undefined;
        throw error;
      });
  }
  return promise;
}

export const getDB = () => db;
