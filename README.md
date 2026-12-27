# Home Renovation Command Center

Private, web-based command center for a concurrent **kitchen and master bathroom remodel**, built with **Next.js (App Router + TypeScript + Tailwind CSS)**, **NextAuth Google OAuth**, **PostgreSQL + `pgvector` (Drizzle ORM)**, **Vercel Blob**, and **Google Gemini (`gemini-4-neon` + `gemini-embedding-001`)**.

## Features
- **Private Access (`ALLOWED_EMAILS`):** Every page and `/api/*` route is protected by NextAuth middleware + server-side session checks, restricted strictly to household emails listed in `ALLOWED_EMAILS`.
- **Document & Email Vault (RAG) (`/documents`):** Upload PDFs (contracts, architectural layouts, permits, appliance specs) or paste Gmail threads. Files store in Vercel Blob, split into ~800-char overlapping chunks (falling back to `gemini-4-neon` multimodal extraction for drawing-heavy PDFs), embed with `gemini-embedding-001`, and answer questions via streaming `gemini-4-neon` with clickable source PDF citations and conflict alerts.
- **Appliance & Material Comparison (`/compare`):** Side-by-side matrix with exact dimensions (W × D × H), cutout/clearance/CFM notes, pricing, status tracking, **"Auto-Fill from Spec PDF"** extraction, and one-click **"Check Against Layout"** RAG verification.
- **Milestone & Relocation Timeline (`/timeline`):** Horizontal Gantt-style schedule grouped by room with the temporary relocation window shaded vertically across every track and inline status cycling (`planned` → `in_progress` → `completed`).

## Environment Variables
Copy `.env.example` to `.env.local` and configure:
- `DATABASE_URL` — Neon or Supabase PostgreSQL connection string with `pgvector` enabled
- `BLOB_READ_WRITE_TOKEN` — Vercel Blob read/write token
- `GEMINI_API_KEY` — Google AI Studio API key
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — Google OAuth 2.0 credentials
- `NEXTAUTH_SECRET` — Random 32-byte secret (`openssl rand -base64 32`)
- `NEXTAUTH_URL` — `http://localhost:3000` locally or `https://<your-app>.vercel.app`
- `ALLOWED_EMAILS` — Comma-separated household Gmail allowlist

## Database Setup
```bash
npm run db:migrate
```
(The SQL migration in `src/db/migrations/0000_init.sql` enables `pgvector`, creates enums, tables, and the HNSW cosine-similarity index.)

## Development & Verification
```bash
npm install
npm run test       # Vitest unit tests (allowlist, chunking, extractor, timeline)
npm run typecheck  # TypeScript strict check
npm run build      # Production Next.js build
npm run dev        # Local development server
```
