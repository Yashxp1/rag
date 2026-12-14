"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ChevronDown, Search } from "lucide-react";
import { Brand, CopyButton } from "../components/Shared";
import { AVAILABLE_API_ROUTES as routes } from "../routes-data";
import { DEFAULT_SERVER_URL } from "../api";

export default function Reference() {
  const [query, setQuery] = useState("");
  const results = routes.filter((r) =>
    (r.method + " " + r.path + " " + r.description)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <main className="reference">
      <div className="row">
        <Brand />
        <Link className="outline" href="/">
          <ArrowLeft />
          Back to chat
        </Link>
      </div>
      <h1>API reference</h1>
      <p>
        Default server <code>{DEFAULT_SERVER_URL}</code>
      </p>
      <label className="searchBar">
        <Search />
        <input
          placeholder="Search endpoints"
          aria-label="Search endpoints"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {results.length} of {routes.length}
      </label>
      {results.map((r) => (
        <section key={r.method + r.path}>
          <div className="route">
            <b className={r.method}>{r.method}</b>
            <code>{r.path}</code>
            <CopyButton value={r.path} label="Copy endpoint" />
          </div>
          <p>{r.description}</p>
          {r.urlParams && <p>{r.urlParams}</p>}
          {r.queryParams && <p>{r.queryParams}</p>}
          {r.requestBody ? (
            <>
              <div className="row">
                <strong>Request body</strong>
                <small>{r.contentType}</small>
                <CopyButton value={r.requestBody} label="Copy body" />
              </div>
              <pre>{r.requestBody}</pre>
            </>
          ) : (
            <small>No request body</small>
          )}
          <details>
            <summary>
              <ChevronDown />
              Example response
            </summary>
            <pre>{r.responseSample}</pre>
          </details>
        </section>
      ))}
      {!results.length && <p>No matching endpoints. Try chat or upload.</p>}
    </main>
  );
}
