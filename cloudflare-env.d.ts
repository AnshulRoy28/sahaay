declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    OPENROUTER_API_KEY?: string;
    OPENROUTER_MODEL?: string;
    EMBEDDING_MODEL?: string;
    SARVAM_API_KEY?: string;
    FIRECRAWL_API_KEY?: string;
    SARVAM_STT_MODEL?: string;
    SARVAM_TTS_MODEL?: string;
    SARVAM_TTS_SPEAKER?: string;
    TEACHER_EMAILS?: string;
  }
}
