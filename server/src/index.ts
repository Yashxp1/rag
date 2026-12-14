import "dotenv/config";
import express from "express";
import { MulterError } from "multer";
import cors from "cors";
import { uploadRoute } from "./routes/upload.route";
import { chatRoute } from "./routes/chat.route";
import "./workers/document.worker";
import "./workers/video.worker";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    status: "online",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api", uploadRoute);
app.use("/api", chatRoute);

const handleError: express.ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof MulterError) {
    const large = error.code === "LIMIT_FILE_SIZE";
    return res.status(large ? 413 : 400).json({
      success: false, message: large ? "File exceeds 50 MiB" : error.message,
    });
  }
  const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
  res.status(status).json({ success: false, message: status === 500 ? "Server error" : "Invalid request body" });
};
app.use(handleError);

const PORT = Number(process.env.PORT || 4001);

app.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
});
