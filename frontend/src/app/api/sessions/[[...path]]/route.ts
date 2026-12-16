import { failure, proxyApi } from "../../../../lib/proxyApi";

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
  return proxyApi(request, ["/api/sessions", ...path].join("/"));
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
};
