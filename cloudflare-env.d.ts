declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    ORLOFF_DEPLOYMENT?: string;
    ARTIST_EMAIL?: string;
    AUTH_CODE_SECRET?: string;
    RESEND_API_KEY?: string;
    EMAIL_FROM?: string;
  }
}
