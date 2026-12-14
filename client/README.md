# RAG dashboard

The dashboard lets you upload files, inspect indexing progress, and ask questions against a specific set of documents. It uses Next.js, React, and Tailwind CSS. The browser calls the Express API directly.

## Start the dashboard

Start the API and workers using the [project setup guide](../README.md#run-locally). Run these commands from the client directory.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and select **Ping**. The default API host is `http://localhost:4001`. An Online status confirms that the API responds to `/api/health`. Indexing also requires working database, queue, and model connections.

To change the default host, create `client/.env.local` with the server origin. Leave off the `/api` suffix.

```dotenv
NEXT_PUBLIC_SERVER_URL=http://localhost:4001
```

Restart the development server after editing the file. For a production build, set this value before running `npm run build`. The **Host** field overrides the address for the current page. Changing it resets the selected chat and active forms. Use a trusted host because the browser sends files and questions directly to it.

## Choose a workflow

| Goal | Steps |
| --- | --- |
| Ask about one file | In **Document Ingestion & Status**, leave the chat ID blank, upload the file, then select **Chat with this document** when indexing finishes. |
| Compare several files | Create a chat in **Chat Sessions**. In **Document Ingestion & Status**, upload to that chat or link existing documents. Open the session in **Chat & RAG Query**. |
| Search the library | In **Chat & RAG Query**, choose **Auto-Create New Chat** and ask a question. The chat keeps links to the documents that were ready at that time. |
| Inspect an endpoint | Use **Available API Routes** for request fields and example responses. Use **Live Response Log** to inspect actual requests, status codes, durations, and results. |

The document tab refreshes pending uploads every five seconds. A `202` response means the server accepted the upload. Wait for `DONE` before querying. If the document reaches `FAILED`, check the server logs.

## Debug a request

- **Offline** ? Check the Host field and confirm the API is reachable from the browser.
- **No indexed context** ? Verify that the selected chat has at least one linked document marked `DONE`.
- **Timeout** ? The client waits 15 seconds for GET requests and three minutes for POST requests. Check the document list or chat history before retrying because the server may have finished the request.
- **Failed query** ? The message stays in the editor so you can retry without retyping it.

The response log keeps the last 50 calls in page memory. It can include questions, answers, and document names. Clear it before sharing your screen. Keep API keys and database credentials in `server/.env`.

## Development

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run lint` | Run ESLint |
| `npm run build` | Compile and type-check the production dashboard |
| `npm start` | Serve an existing production build |

`app/page.tsx` manages navigation, host selection, and the response log. `app/api.ts` handles requests and timeouts. The tab components live in `app/components/`. Update `app/routes-data.ts` when the [server API](../README.md#http-api) changes.
