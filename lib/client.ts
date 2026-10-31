export async function api<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1/${path}`, { ...options, headers: { ...(options?.body && typeof options.body === "string" ? { "Content-Type": "application/json" } : {}), ...options?.headers } });
  let data: { error?: string };
  try { data = await response.json() as { error?: string }; }
  catch { throw new Error(response.status === 413 ? "This file is too large. Please upload a smaller PDF unit." : "The server returned an unreadable response. Please retry."); }
  if (!response.ok) throw Object.assign(new Error(data.error || "We couldn't complete that action. Please try again."), { status: response.status });
  return data as T;
}
export const post = <T = unknown>(path: string, data: unknown) => api<T>(path, { method: "POST", body: JSON.stringify(data) });
