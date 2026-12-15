import type { Request, Response } from "express";
import { indexQuery } from "../lib/search-vectors";
import { createEmbeddings } from "../services/ai/embeddings";
import { prisma } from "../config/prisma";
import { ollamaModel } from "../services/ai/ollama";

export const createChat = async (req: Request, res: Response) => {
  try {
    const { title } = req.body ?? {};
    if (title !== undefined && typeof title !== "string") {
      return res.status(400).json({ success: false, message: "Invalid title" });
    }

    const chat = await prisma.chat.create({
      data: {
        title: title?.trim() || "New Chat",
      },
    });

    return res.status(201).json({
      success: true,
      chat,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: "Something went wrong while creating chat",
    });
  }
};

export const getChats = async (req: Request, res: Response) => {
  try {
    const chats = await prisma.chat.findMany({
      orderBy: { createdAt: "desc" },
    });
    return res.status(200).json({ success: true, chats });
  } catch (error) {
    console.log(error);
    return res
      .status(500)
      .json({ success: false, message: "Error fetching chats" });
  }
};

export const getChatMessages = async (req: Request, res: Response) => {
  try {
    const chatId = Array.isArray(req.params.chatId)
      ? req.params.chatId[0]
      : req.params.chatId;
    const chat = await prisma.chat.findUnique({
      where: { id: chatId },
      include: {
        chatDocuments: true,
        messages: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    });

    if (!chat) {
      return res
        .status(404)
        .json({ success: false, message: "Chat not found" });
    }

    return res.status(200).json({ success: true, chat });
  } catch (error) {
    console.log(error);
    return res
      .status(500)
      .json({ success: false, message: "Error fetching chat messages" });
  }
};

export const attachDocumentToChat = async (req: Request, res: Response) => {
  try {
    const chatId = Array.isArray(req.params.chatId)
      ? req.params.chatId[0]
      : req.params.chatId;
    const { documentId } = req.body ?? {};

    if (!chatId || typeof documentId !== "string" || !documentId.trim()) {
      return res.status(400).json({
        success: false,
        message: "chatId and documentId are required",
      });
    }

    const chatDocument = await prisma.chatDocument.upsert({
      where: { chatId_documentId: { chatId, documentId } },
      update: {},
      create: {
        chatId,
        documentId,
      },
    });

    return res.status(200).json({ success: true, chatDocument });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2003") {
      return res.status(404).json({ success: false, message: "Chat or document not found" });
    }
    console.log(error);
    return res.status(500).json({
      success: false,
      message: "Error attaching document to chat",
    });
  }
};

export const sendMessage = async (req: Request, res: Response) => {
  const started = performance.now();
  const timings: Record<string, number> = {};
  let stageStart = started;
  let stage = "validation";
  function startStage(next: string) {
    const now = performance.now();
    timings[stage] = Math.round(now - stageStart);
    stageStart = now;
    stage = next;
  }
  try {
    const chatId = req.params?.chatId ?? req.body?.chatId;
    const message = req.body?.message;
    if (typeof message !== "string" || !message.trim() ||
        (chatId !== undefined && (typeof chatId !== "string" || !chatId.trim()))) {
      return res.status(400).json({ success: false, message: "Invalid message or chat ID" });
    }

    startStage("history");
    const chat = chatId ? await prisma.chat.findUnique({
      where: { id: chatId },
      select: {
        messages: {
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 10,
          select: { role: true, content: true },
        },
      },
    }) : null;
    if (chatId && !chat) {
      return res.status(404).json({ success: false, message: "Chat not found" });
    }

    // A new library query keeps the same set of sources on follow-up turns.
    startStage("documents");
    const documents = await prisma.document.findMany({
      where: {
        status: "DONE",
        ...(chatId ? { chatDocuments: { some: { chatId } } } : {}),
      },
      select: { id: true },
    });
    const ids = documents.map(doc => doc.id);
    if (!ids.length) {
      return res.status(409).json({
        success: false,
        message: "No indexed documents available. Attach a document and wait until its status is DONE.",
      });
    }

    const history = (chat?.messages ?? []).reverse().map(m => ({
      role: m.role === "USER" ? "user" as const : "assistant" as const,
      content: m.content,
    }));
    startStage("embedding");
    const embedding = await createEmbeddings(message);
    startStage("pinecone");
    const result = await indexQuery(embedding, ids);
    const passages = result.matches.flatMap(match => {
      const text = match.metadata?.text;
      return typeof text === "string" && text.trim() ? [text] : [];
    });
    if (!passages.length) {
      return res.status(409).json({ success: false, message: "No indexed text found. Retry after indexing finishes." });
    }
    startStage("ollama");
    const answer = (await ollamaModel(message, history, passages.join("\n\n"))).trim();
    if (!answer) throw new Error("Empty model response");

    startStage("save");
    const messages = [
      { role: "USER" as const, content: message },
      { role: "ASSISTANT" as const, content: answer },
    ];
    let newChat = null;
    if (chatId) {
      await prisma.message.createMany({ data: messages.map(m => ({ ...m, chatId })) });
    } else {
      newChat = await prisma.chat.create({
        data: {
          title: message.trim().slice(0, 30),
          messages: { create: messages },
          chatDocuments: { create: ids.map(documentId => ({ documentId })) },
        },
      });
    }
    startStage("response");
    return res.status(201).json({
      success: true, answer, chatId: chatId ?? newChat?.id, newChat,
    });
  } catch (error) {
    console.error("Chat request failed", error);
    return res.status(500).json({ success: false, message: "Could not generate or save the answer" });
  } finally {
    startStage("done");
    console.info("[RAG] Query", {
      status: res.statusCode,
      totalMs: Math.round(performance.now() - started),
      stagesMs: timings,
    });
  }
};
