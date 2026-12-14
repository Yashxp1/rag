# Folio dashboard

The dashboard lets you upload files, inspect indexing progress, and ask questions against a specific set of documents. It uses Next.js, React, and Tailwind CSS. The browser calls the Express API directly.

## Start the dashboard

Start the API and workers using the [project setup guide](../README.md#run-locally). Run these commands from the client directory.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and check the connection indicator. The default API host is `http://localhost:4001`. A Connected status confirms that the API responds to `/api/health`. Indexing also requires working database, queue, and model connections.

To change the default host, create `client/.env.local` with the server origin. Leave off the `/api` suffix.

```dotenv
NEXT_PUBLIC_SERVER_URL=http://localhost:4001
```

Restart the development server after editing the file. For a production build, set this value before running `npm run build`. The **Server address** field in **Settings** overrides the address for the current page. Changing it resets the selected chat and active forms. Use a trusted host because the browser sends files and questions directly to it.

## Choose a workflow

| Goal | Steps |
| --- | --- |
| Ask about one file | Choose **New chat** and **Attach file**, or drag a file into the question box. Wait for indexing, then press Enter to send. Shift+Enter inserts a line break. |
| Compare several files | Attach a file, then use **Sources** to add existing files or upload more. |
| Search the library | Choose **New chat** and ask a question with **All files** selected. The conversation keeps links to the files that were ready at that time. |
| Resume a chat | Pick a recent chat or press Ctrl+K to search titles. On mobile, open the sidebar from the top left. |
| Inspect an endpoint | Open [API reference](http://localhost:3000/api-reference) to search routes and copy request bodies. Go to **Settings** and choose **Request log** for actual traffic. |

The chat page checks pending uploads every five seconds. Open **File library** to check status or click a filename for details. If indexing fails, check the server logs.

## Debug a request

- **Offline** Check the server address in Settings and confirm the API is reachable from the browser.
- **No indexed context** Verify that the selected chat has at least one linked document marked `DONE`.
- **Timeout** The client waits 15 seconds for GET requests and three minutes for POST requests. Check the document list or chat history before retrying because the server may have finished the request.
- **Failed query** The message stays in the editor so you can retry without retyping it.

The response log keeps the last 50 calls in page memory. It can include questions, answers, and document names. Clear it before sharing your screen. Keep API keys and database credentials in `server/.env`.

## Development

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run lint` | Run ESLint |
| `npm run build` | Compile and type-check the production dashboard |
| `npm start` | Serve an existing production build |

`app/page.tsx` manages navigation, host selection, and the response log. `app/api.ts` handles requests and timeouts. Shared views live in `app/components/`. The API reference lives in `app/api-reference/page.tsx`. Update `app/routes-data.ts` when the [server API](../README.md#http-api) changes.
