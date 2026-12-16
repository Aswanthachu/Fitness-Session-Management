const maxBodyBytes = 16 * 1024;

export function failure(status: number, code: string, message: string) {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function proxyApi(request: Request, endpoint: string) {
  const base = process.env.API_INTERNAL_URL || "http://127.0.0.1:4000";
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);

  const marker = request.headers.get("x-formline-request");
  if (marker === "1") headers.set("x-formline-request", marker);
  const session = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => /^formline_session=[A-Za-z0-9_-]{43}$/.test(part));
  if (session) headers.set("cookie", session);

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
    const url = new URL(endpoint, base);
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
    for (const cookie of response.headers.getSetCookie())
      resultHeaders.append("Set-Cookie", cookie);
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
