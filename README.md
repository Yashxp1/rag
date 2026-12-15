# Multimodal RAG

Ask questions about documents, recordings, and videos from a Next.js dashboard. Upload a file to start a conversation, link several files to one chat, or search the whole indexed library.

**Where your data goes**

The server keeps originals on disk and stores extracted chunks, chat history, and document links in PostgreSQL. Gemini receives extracted text and questions to generate embeddings. Pinecone stores vectors with chunk text and source metadata. Ollama generates answers and describes video frames. The default Ollama address is local.

The API has no authentication or per-user isolation. Use it within a trusted workspace and choose files you can send to the configured services.

## Inspect an answer

Choose Top K (1 to 10, default 5) beside the composer. Open **Inspect retrieval** below a new answer to review its ranked passages, similarity scores and inference timings. Copy the snapshot as JSON using the copy button in the panel. Saved chats retain the exact passages sent with each new answer, including after the index changes. Older replies have no snapshot. The time shown ends before the database write. More passages and longer chats can exceed the context window.

Both chat POST routes accept an optional integer `topK` and return `inspection`. Apply migrations and regenerate Prisma when updating an existing checkout. Treat stored snapshots and exports as document content, since they contain complete excerpts.

See the [NovaTech HR policy evaluation guide](server/evaluation/README.md).

## Run locally

### 1. Prepare the services

| Component | What to prepare |
| --- | --- |
| Runtime | Bun for the server and Node.js with npm for the dashboard |
| PostgreSQL | A running instance and an empty database such as `rag_db` |
| Redis | A running instance for the BullMQ job queues |
| Gemini | An API key with access to `gemini-embedding-2` |
| Pinecone | An API key with permission to create and use an index |
| Ollama | Start Ollama and run `ollama pull qwen3.5:2b` for chat. For video descriptions, also pull the model configured in `OLLAMA_MODEL`. |

You can try a text file first. For media, install FFmpeg and configure a whisper.cpp executable and model for transcription. Video descriptions require an Ollama model that supports images.

### 2. Configure the server

Create `server/.env`. Replace the example database credentials and API keys, and match the index name to your Pinecone project.

```dotenv
DATABASE_URL=postgresql://user:password@127.0.0.1:5432/rag_db
GEMINI_API_KEY=replace_me
PINECONE_API_KEY=replace_me
PINECONE_INDEX_NAME=rag-app

PORT=4001
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
UPLOAD_DIR=uploads
OLLAMA_URI=http://127.0.0.1:11434
OLLAMA_CHAT_MODEL=qwen3.5:2b
OLLAMA_MODEL=gemma3:4b

# For audio and video
FFMPEG_PATH=ffmpeg
WHISPER_PATH=/path/to/whisper-cli
WHISPER_MODEL_PATH=/path/to/ggml-base.bin
```

Keep credentials in the server environment. On Windows, use paths such as `C:/tools/whisper/whisper-cli.exe`.

### 3. Start the API and workers

From the repository root, run the following in one terminal.

```sh
cd server
bun install --frozen-lockfile
bunx prisma generate
bunx prisma migrate deploy
bun run pinecone:setup
bun run dev
```

The setup command creates a serverless dense index in AWS `us-east-1` with 1,024 dimensions and cosine similarity. It uses `PINECONE_INDEX_NAME` and leaves existing indexes untouched. If that name belongs to a document-schema index, choose a new name before running setup.

The server starts both BullMQ workers in the same process. Open [the health endpoint](http://localhost:4001/api/health) to confirm the HTTP server is responding. This check does not test the database, queues, or models.

### 4. Start the dashboard

In a second terminal, start from the repository root.

```sh
cd client
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). See the [dashboard guide](client/README.md) for host configuration, session management, and request logs.

## Try a first query

1. Create `notes.txt` containing the sentence "The library closes at 6 pm on Fridays."
2. Choose **New chat**, then **Attach file** and select the text file.
3. Wait for indexing to finish. The attached file appears above the question box.
4. Ask "When does the library close on Friday?" The answer should mention 6 pm.

An upload returns `202 Accepted` with a `documentId` and `chatId`. The dashboard checks pending documents every five seconds while the chat page is open.

### Which files does a chat search?

| How you start | Sources available to the chat |
| --- | --- |
| Upload without a chat ID | A new chat linked to that file |
| Upload to an existing chat | The new file joins the chat's existing sources |
| Use the pencil beside Recent chats | Attach or upload documents before asking a question |
| Send a question without a chat ID | All documents marked `DONE` at that time. The new chat keeps those links for follow-ups |

Existing chats search only linked documents marked `DONE`. The server retrieves up to five matching passages and supplies the latest ten messages in chronological order to Ollama. A question with no available indexed context returns HTTP `409`.

Chat uses `OLLAMA_CHAT_MODEL` with thinking disabled and a 4,096-token context window shared by the passages, conversation and answer. Long conversations can exceed this window. Video frame descriptions use `OLLAMA_MODEL` separately.

The server logs `[RAG] Query` with total and per-stage durations in milliseconds, including partial timings for failed requests. The `[RAG] Ollama` entry breaks down model loading, prompt processing and generation within the Ollama stage and includes token counts.

## How indexing works

```mermaid
flowchart LR
    UI[Next.js dashboard] --> API[Bun and Express]
    API -->|originals| Disk[(Local uploads)]
    API -->|jobs| Queue[BullMQ and Redis]
    Queue --> Workers[Document and video workers]
    Disk --> Workers
    Workers -->|chunks and status| DB[(PostgreSQL)]
    Workers -->|extracted text| Gemini[Gemini embeddings]
    Gemini -->|chunk vectors| Index[(Pinecone)]
    API <-->|chat history and document links| DB
    API -->|question| Gemini
    Gemini -->|query vector| API
    API <-->|filtered search and passages| Index
    API <-->|context and answer| Ollama[Ollama]
```

Each upload accepts one file up to **50 MiB**. Processing moves from `QUEUED` to `PROCESSING` and ends in `DONE` or `FAILED`.

- **Documents** include TXT, Markdown, PDF, DOCX, PPTX, and XLSX. The parser reads plain text directly and uses officeparser with OCR enabled for supported binary documents.
- **Audio** uses whisper.cpp. FFmpeg converts inputs that need normalization to mono 16 kHz WAV.
- **Video** combines audio transcription with descriptions of up to 24 frames sampled at 50-second intervals. Either source can supply usable text. Long videos may have visual content beyond the sampled frames.

The worker splits text into chunks of up to 1,000 characters with a target overlap of 200. It embeds up to five chunks concurrently and writes batches of up to 100 vectors to Pinecone.

## HTTP API

Open the [searchable API reference](http://localhost:3000/api-reference) for examples of every request and response. The default base URL is `http://localhost:4001/api`. Uploads use `multipart/form-data` with a `document` file field. Other POST requests use JSON.

| Method | Path | Input or result |
| --- | --- | --- |
| GET | `/health` | Process status, uptime, and timestamp |
| POST | `/upload` | File and optional `chatId`. Returns document and chat IDs |
| POST | `/upload/chat/:chatId` | File for an existing chat |
| GET | `/documents` | Documents, processing states, and chunk and chat counts |
| GET | `/documents/:documentId` | Document details, chunk metadata, and chat links |
| POST | `/chats` | Optional `title`. Creates an empty chat |
| GET | `/chats` | Chats ordered newest first |
| GET | `/chats/:chatId` | Chat and messages in chronological order |
| POST | `/chats/:chatId/documents` | `documentId`. Repeating the same link is safe |
| POST | `/chat` | `message` and optional `chatId` |
| POST | `/chat/:chatId` | `message` for an existing conversation |

### Example with curl

Run from a directory containing `notes.txt`. Replace `DOCUMENT_ID` and `CHAT_ID` with the IDs from the upload response. Wait for `DONE` before sending the question.

```sh
curl -F "document=@notes.txt" http://localhost:4001/api/upload
curl http://localhost:4001/api/documents/DOCUMENT_ID
curl -H "Content-Type: application/json" -d '{"message":"When does the library close on Friday?"}' http://localhost:4001/api/chat/CHAT_ID
```

## Storage and Docker

The first upload creates `server/uploads/`. A relative `UPLOAD_DIR` resolves from `server/`. Back up that directory alongside PostgreSQL and keep custom upload paths outside version control and the Docker build context.

If you previously stored files remotely, indexed text remains searchable. To reprocess an older file, copy the original into the upload directory under its `Document.storagePath` filename or upload it again.

To run just the API and workers in Docker, prepare the database migrations first. Prepare an environment file outside the repository with container-reachable service addresses and `UPLOAD_DIR=uploads`. Inside the container, `127.0.0.1` points to the container itself.

```sh
cd server
docker build -f dockerfile -t rag-server .
docker run --rm -p 127.0.0.1:4001:4001 --env-file /path/to/rag.env -v rag-uploads:/app/uploads rag-server
```

The image includes FFmpeg. Provide a Linux-compatible whisper.cpp executable and model inside the container for transcription. Database, Redis, Ollama, and the dashboard run separately.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Upload stays `QUEUED` | Check Redis host and port, then check the server terminal for worker connection errors. |
| Document becomes `FAILED` | Inspect worker logs for extraction errors, missing media tools, Gemini access, or Pinecone dimension mismatches. |
| HTTP `409` | Confirm the chat has a linked `DONE` document. If indexing just finished, retry after the vectors become searchable. |
| HTTP `413` or `415` | Check the 50 MiB limit and the file format. |
| Dashboard reports Offline | Check the API host and open `/api/health` directly. |

## Development checks

Run these commands from their respective directories.

| Directory | Commands |
| --- | --- |
| `server/` | `bun run typecheck`, `bun test`, `bunx prisma validate` |
| `client/` | `npm run lint`, `npm run build` |

Server tests cover controllers, local file handling, parsing, chunking, and worker behavior. They use mocks for external services. Use the first-query walkthrough to check a live installation.
