export type Config = { llm: boolean; speech: boolean; ocr: boolean; teacher: boolean; user: { name: string; email: string } | null };
export type Classroom = { id: string; name: string; grade: number; subject: string; code?: string; document_count?: number };
export type Textbook = { id: string; title: string; filename: string; page_count: number; status: string; method: string; warning: string | null; chunk_count: number; embedded_count: number };
export type Topic = { id: string; title: string; created_at: number };
export type Source = { id: string; title: string; page: number; pageLabel: string; excerpt: string; url: string };
export type Message = { id: string; role: string; content: string; language: string; sources: Source[]; mode: string; suggested_follow_up?: string };
export type Extracted = { pages: { page: number; label: string; text: string }[]; markdown: string; pageCount: number; method: string; warning?: string };
