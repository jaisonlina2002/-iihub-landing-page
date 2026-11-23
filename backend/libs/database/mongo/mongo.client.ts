import { type Db, MongoClient } from 'mongodb';

/**
 * One MongoDB connection pool per process, shared by every store that needs it.
 *
 * The Master Doc (7.2.3) and the database schema reference keep high-volume,
 * document-shaped data in MongoDB: messages, notifications, peer-circle session
 * data, post analytics and system logs. PostgreSQL stays the source of truth for
 * accounts, posts, money and audit.
 *
 * Configuration, from the environment:
 *   MONGODB_URL                      full connection string, wins when set
 *   MONGO_HOST / MONGO_PORT          otherwise (defaults localhost:27017)
 *   MONGO_USER / MONGO_PASSWORD      root user created by the mongo container
 *   MONGO_DB                         database name (default "iihub"; tests use one per run and worker)
 *
 * Stores call acquire() when their module starts and release() when it stops; the
 * pool closes when the last one lets go, so a test module or the app shuts down
 * cleanly without a stray socket keeping the process alive.
 */
let client: MongoClient | null = null;
let connecting: Promise<MongoClient> | null = null;
let holders = 0;

export function mongoUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (env.MONGODB_URL) return env.MONGODB_URL;
  const host = env.MONGO_HOST || 'localhost';
  const port = env.MONGO_PORT || '27017';
  const user = env.MONGO_USER;
  const password = env.MONGO_PASSWORD;
  const auth = user && password ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@` : '';
  return `mongodb://${auth}${host}:${port}/${auth ? '?authSource=admin' : ''}`;
}

export function mongoDbName(env: NodeJS.ProcessEnv = process.env): string {
  return env.MONGO_DB || 'iihub';
}

async function connect(): Promise<MongoClient> {
  if (client) return client;
  if (!connecting) {
    connecting = new MongoClient(mongoUrl(), {
      // A small pool per process: notification reads and writes are short, and
      // several API replicas share one MongoDB.
      maxPoolSize: Number(process.env.MONGO_POOL_SIZE) || 20,
      serverSelectionTimeoutMS: 5_000,
    })
      .connect()
      .then((c) => {
        client = c;
        return c;
      })
      .finally(() => {
        connecting = null;
      });
  }
  return connecting;
}

/** Registers a user of the pool and returns the database. */
export async function acquireMongo(): Promise<Db> {
  holders += 1;
  try {
    return (await connect()).db(mongoDbName());
  } catch (error) {
    holders -= 1;
    throw error;
  }
}

/** Lets go of the pool; the last holder closes it. */
export async function releaseMongo(): Promise<void> {
  holders = Math.max(0, holders - 1);
  if (holders > 0 || !client) return;
  const closing = client;
  client = null;
  await closing.close();
}
