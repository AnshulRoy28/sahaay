import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { AppError } from "./providers";

export function database() {
  if (!env.DB) throw new AppError(503, "The classroom database is not connected.");
  return env.DB;
}
export function bucket() {
  if (!env.BUCKET) throw new AppError(503, "Textbook storage is not connected.");
  return env.BUCKET;
}
export async function digest(value: string | ArrayBuffer) {
  const data = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data))).map(b => b.toString(16).padStart(2, "0")).join("");
}
export async function teacher() {
  const user = await getChatGPTUser();
  if (!user) throw new AppError(401, "Please sign in to open Teacher Studio.");
  const allowed = env.TEACHER_EMAILS?.split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  if (allowed?.length && !allowed.includes(user.email.toLowerCase())) throw new AppError(403, "Your email has not been given teacher access.");
  // New Sites are owner-private. Configure TEACHER_EMAILS before expanding the Site audience.
  return user;
}
export type ClassroomRow = { id: string; owner_id: string; name: string; grade: number; subject: string; code: string; created_at: number };
export async function classroomAccess(request: Request, id: string) {
  const row = await database().prepare("SELECT * FROM classrooms WHERE id = ?").bind(id).first<ClassroomRow>();
  if (!row) throw new AppError(404, "Classroom not found.");
  const user = await getChatGPTUser();
  if (user?.userId === row.owner_id) return row;
  const token = request.headers.get("cookie")?.match(/(?:^|;\s*)sahaay_session=([^;]+)/)?.[1];
  if (token) {
    const session = await database().prepare("SELECT classroom_id FROM sessions WHERE hash = ? AND expires_at > ?").bind(await digest(token), Date.now()).first<{ classroom_id: string }>();
    if (session?.classroom_id === id) return row;
  }
  throw new AppError(403, "Join this classroom with its code to continue.");
}
export async function ownedClassroom(id: string) {
  const user = await teacher();
  const row = await database().prepare("SELECT * FROM classrooms WHERE id = ? AND owner_id = ?").bind(id, user.userId).first<ClassroomRow>();
  if (!row) throw new AppError(404, "Classroom not found.");
  return row;
}
export async function rateLimit(key: string, maximum = 35) {
  const window = Math.floor(Date.now() / 60000);
  const result = await database().prepare("INSERT INTO rate_limits (key, count, expires_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count")
    .bind(`${key}:${window}`, Date.now() + 120000).first<{ count: number }>();
  if (result && result.count > maximum) throw new AppError(429, "A lot of questions at once! Please wait a minute and try again.");
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new AppError(403, "This request must come from the classroom website.");
}
export function reply(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
