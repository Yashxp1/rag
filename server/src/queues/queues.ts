import { Queue } from "bullmq";
import { connection } from "../config/redis";

export const uploadQueue = new Queue("uploads", {
  connection: { ...connection, maxRetriesPerRequest: 1, enableOfflineQueue: false },
});

export const extractFramesQueue = new Queue("extract-frames", {
  connection: { ...connection, maxRetriesPerRequest: 1, enableOfflineQueue: false },
});
