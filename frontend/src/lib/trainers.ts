export type Trainer = { id: string; name: string; futureSessionCount: number };

export async function trainerRequest<T>(
  method = "GET",
  id?: string,
  name?: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`/api/trainers${id ? `/${id}` : ""}`, {
    method,
    signal,
    headers: { "X-Formline-Request": "1", ...(name !== undefined && { "Content-Type": "application/json" }) },
    body: name === undefined ? undefined : JSON.stringify({ name }),
  });
  if (!response.ok) {
    const result = await response.json();
    if (response.status === 401) window.dispatchEvent(new Event("formline:unauthorized"));
    throw new Error(result.error?.message ?? "Could not complete the trainer request.");
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()).data;
}
