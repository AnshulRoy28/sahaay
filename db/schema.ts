import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";

export const classrooms = sqliteTable("classrooms", {
  id: text("id").primaryKey(), ownerId: text("owner_id").notNull(),
  name: text("name").notNull(), grade: integer("grade").notNull(),
  subject: text("subject").notNull(), code: text("code").notNull().unique(),
  createdAt: integer("created_at").notNull(),
});
export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(), classroomId: text("classroom_id").notNull().references(() => classrooms.id),
  title: text("title").notNull(), filename: text("filename").notNull(),
  pageCount: integer("page_count").notNull(), checksum: text("checksum").notNull(),
  status: text("status").notNull(), method: text("method").notNull(),
  warning: text("warning"), createdAt: integer("created_at").notNull(),
}, (t) => [index("documents_classroom_idx").on(t.classroomId)]);
export const chunks = sqliteTable("chunks", {
  id: text("id").primaryKey(), documentId: text("document_id").notNull().references(() => documents.id),
  page: integer("page").notNull(), pageLabel: text("page_label").notNull(),
  content: text("content").notNull(), embedding: text("embedding"), embeddingModel: text("embedding_model"),
}, (t) => [index("chunks_document_idx").on(t.documentId)]);
export const topics = sqliteTable("topics", {
  id: text("id").primaryKey(), classroomId: text("classroom_id").notNull().references(() => classrooms.id),
  title: text("title").notNull(), createdAt: integer("created_at").notNull(),
});
export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(), topicId: text("topic_id").notNull().references(() => topics.id),
  role: text("role").notNull(), content: text("content").notNull(), language: text("language").notNull(),
  sources: text("sources").notNull().default("[]"), mode: text("mode").notNull().default("ai"),
  createdAt: integer("created_at").notNull(),
}, (t) => [index("messages_topic_idx").on(t.topicId)]);
export const sessions = sqliteTable("sessions", {
  hash: text("hash").primaryKey(), classroomId: text("classroom_id").notNull().references(() => classrooms.id),
  expiresAt: integer("expires_at").notNull(),
});
export const limits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(), count: integer("count").notNull(), expiresAt: integer("expires_at").notNull(),
});
