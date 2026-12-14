import IORedis from "ioredis";

export const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: Number(process.env.REDIS_PORT || 6379),
};

export const redis = new IORedis({
  ...connection,
  maxRetriesPerRequest: null,
});
