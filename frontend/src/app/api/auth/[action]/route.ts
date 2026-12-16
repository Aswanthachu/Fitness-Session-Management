import { failure, proxyApi } from "../../../../lib/proxyApi";

async function proxy(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  const { action } = await params;
  if (
    (request.method === "GET" && action === "me") ||
    (request.method === "POST" && (action === "login" || action === "logout"))
  ) {
    return proxyApi(request, `/api/auth/${action}`);
  }
  return failure(404, "NOT_FOUND", "Route not found.");
}

export { proxy as GET, proxy as POST };
