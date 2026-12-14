import type { Request, Response } from "express";
import { saveUpload, removeUpload } from "../config/storage";
import { prisma } from "../config/prisma";
import { extractFramesQueue, uploadQueue } from "../queues/queues";

const formats = new Map(Object.entries({
  txt: "text/plain", md: "text/markdown", pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  wav: "audio/wav", mp3: "audio/mpeg", m4a: "audio/mp4",
  mp4: "video/mp4", avi: "video/x-msvideo", mov: "video/quicktime",
  webm: "video/webm", mkv: "video/x-matroska",
}));

export const uploadFile = async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ success: false, message: "Please provide a file to upload" });
  }
  if (!file.buffer.length) {
    return res.status(400).json({ success: false, message: "Empty file" });
  }
  const chatId = req.params?.chatId ?? req.body?.chatId ?? req.query?.chatId;
  if (chatId !== undefined && (typeof chatId !== "string" || !chatId.trim())) {
    return res.status(400).json({ success: false, message: "Invalid chat ID" });
  }
  const extension = file.originalname.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase() ?? "";
  const filetype = formats.get(extension) ??
    (/^(audio|video)\//.test(file.mimetype) || [...formats.values()].includes(file.mimetype)
      ? file.mimetype : undefined);
  if (!filetype) {
    return res.status(415).json({ success: false, message: "Unsupported file format" });
  }

  let storagePath: string | undefined;
  let documentId: string | undefined;
  try {
    if (chatId && !await prisma.chat.findUnique({ where: { id: chatId } })) {
      return res.status(404).json({ success: false, message: "Chat not found" });
    }
    const key = crypto.randomUUID() + (formats.has(extension) ? "." + extension : "");
    storagePath = await saveUpload(file.buffer, key);
    const document = await prisma.document.create({
      data: {
        name: file.originalname,
        filetype,
        storagePath,
        status: "QUEUED",
        chatDocuments: {
          create: {
            chat: chatId ? { connect: { id: chatId } } :
              { create: { title: file.originalname.slice(0, 40) } },
          },
        },
      },
      include: { chatDocuments: { select: { chatId: true } } },
    });
    documentId = document.id;
    const queue = filetype.startsWith("video/") ? extractFramesQueue : uploadQueue;
    await queue.add("process-document", {
      documentId, storagePath, filetype, fileName: document.name,
    }, { jobId: documentId, removeOnComplete: 100, removeOnFail: 100 });

    return res.status(202).json({
      success: true,
      message: "File uploaded. Processing started.",
      documentId,
      chatId: document.chatDocuments[0]!.chatId,
    });
  } catch (error) {
    console.error("Upload failed", error);
    if (documentId) {
      await prisma.document.updateMany({
        where: { id: documentId, status: "QUEUED" }, data: { status: "FAILED" },
      }).catch(console.error);
    } else if (storagePath) {
      await removeUpload(storagePath).catch(console.error);
    }
    return res.status(502).json({ success: false, message: "Unable to store or queue the upload" });
  }
};

export const getDocuments = async (_req: Request, res: Response) => {
  try {
    const documents = await prisma.document.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: { chunks: true, chatDocuments: true },
        },
      },
    });

    return res.status(200).json({
      success: true,
      documents,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: "Error fetching documents",
    });
  }
};

export const getDocumentById = async (req: Request, res: Response) => {
  try {
    const documentId = Array.isArray(req.params.documentId)
      ? req.params.documentId[0]
      : req.params.documentId;

    if (!documentId) {
      return res.status(400).json({
        success: false,
        message: "Document ID is required",
      });
    }

    const document = await prisma.document.findUnique({
      where: { id: documentId },
      include: {
        chunks: {
          orderBy: { chunkIndex: "asc" },
          select: {
            id: true,
            chunkIndex: true,
            page: true,
            createdAt: true,
          },
        },
        chatDocuments: true,
      },
    });

    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found",
      });
    }

    return res.status(200).json({
      success: true,
      document,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: "Error fetching document",
    });
  }
};
