const maxBodyBytes = 16 * 1024;

function failure(status: number, code: string, message: string) {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function proxy(
  request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const { path = [] } = await params;
  if (
    path.length > 2 ||
    (path[0] && !/^[a-zA-Z0-9-]+$/.test(path[0])) ||
    (path.length === 2 && path[1] !== "status")
  ) {
    return failure(404, "NOT_FOUND", "Route not found.");
  }
  const base = process.env.API_INTERNAL_URL || "http://127.0.0.1:4000";
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);

  let body: Uint8Array<ArrayBuffer> | undefined;
  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBodyBytes) {
          await reader.cancel();
          return failure(
            413,
            "BODY_TOO_LARGE",
            "Send a JSON body under 16 KB.",
          );
        }
        chunks.push(value);
      }
      body = Buffer.concat(chunks, size);
    } catch {
      return failure(400, "BAD_REQUEST", "The request body could not be read.");
    } finally {
      reader.releaseLock();
    }
  }

  try {
    const url = new URL(["/api/sessions", ...path].join("/"), base);
    const response = await fetch(url, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    const resultHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const key of ["Content-Type", "Location"]) {
      const value = response.headers.get(key);
      if (value) resultHeaders.set(key, value);
    }
    return new Response(response.body, {
      status: response.status,
      headers: resultHeaders,
    });
  } catch {
    return failure(
      502,
      "API_UNAVAILABLE",
      "The session API is unavailable. Try again shortly.",
    );
  }
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
};
