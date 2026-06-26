# Project Progress: AI Lead Qualification Auditor

This document maintains the context, design decisions, and status of the AI Lead Qualification Auditor application.

## Project Summary
Build a web application that allows users to upload a CSV/XLSX file of leads, enrich them using Exa.ai, score them using local rules + enrichment signals, and classify them using Gemini 1.5 Flash to generate a downloadable report.

---

## Completed Tasks

1.  **Next.js Project Set Up**:
    - Initialized Next.js App Router project using TypeScript and Tailwind CSS v4.
    - Updated project name to `lead-qualification-auditor`.
2.  **Environment Configuration**:
    - Created `.env.local` template for configuring `EXA_API_KEY` and `GEMINI_API_KEY`.
3.  **Local Rule-Based Scoring Engine** (`src/lib/scoring.ts`):
    - Normalized incoming spreadsheet headers (name, email, company, website, title).
    - Calculated pre-enrichment local score (up to 80 points):
      - Business Email = +25 pts
      - Website provided = +15 pts
      - Company Name provided = +15 pts
      - Job Title matches Founder/CEO/Director/President = +25 pts
    - Calculated final score (adds +20 pts post-enrichment if Exa resolves the company).
    - Mapped scores to lead categories:
      - **Qualified**: >= 80
      - **Warm**: 50 - 79
      - **Review**: 30 - 49
      - **Reject**: < 30
4.  **Exa.ai API Integration** (`src/lib/exa.ts`):
    - **With website**: Calls `/contents` (`exa.getContents`) using highlights to fetch key snippets cost-effectively.
    - **Without website**: Calls `/search` (`exa.search`) with `outputSchema` (to extract industry, company size, and description) in a single request.
    - Bypasses raw HTML scraping to save tokens and avoid scraping latency.
5.  **Gemini API Helper** (`src/lib/gemini.ts`):
    - Integrates **Gemini 1.5 Flash** for rapid, low-cost text generation.
    - Generates a concise (max 2 sentences, <40 words) reasoning explanation for each lead category.
    - Generates a professional 2-3 sentence executive batch takeaway summary.
6.  **Backend API Routes**:
    - `src/app/api/audit-batch/route.ts`: Processes leads in parallel using `Promise.all`.
    - `src/app/api/summary/route.ts`: Synthesizes batch results metrics.
7.  **Frontend Dashboard UI** (`src/app/page.tsx`):
    - Uploader drag-and-drop zone supporting CSV and Excel spreadsheets.
    - Configurable batch processing size (3, 5, 8, 10 concurrency) to prevent Serverless timeouts.
    - Live progress bar showing active auditing states.
    - Metrics stats cards with dynamic category filtering.
    - Full searchable data table and visual detail modals.
    - Dynamic download option for exporting the report back to a styled Excel (`.xlsx`) sheet.
8.  **Compilation & Build Validation**:
    - Successfully validated with production compilation (`npm run build`).
    - Currently running development server (`npm run dev`) locally on `http://localhost:3000`.

---

## Codebase Map

- **Scoring Engine**: [src/lib/scoring.ts](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/src/lib/scoring.ts)
- **Exa Wrapper**: [src/lib/exa.ts](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/src/lib/exa.ts)
- **Gemini Wrapper**: [src/lib/gemini.ts](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/src/lib/gemini.ts)
- **Batch API Route**: [src/app/api/audit-batch/route.ts](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/src/app/api/audit-batch/route.ts)
- **Summary API Route**: [src/app/api/summary/route.ts](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/src/app/api/summary/route.ts)
- **Dashboard Interface**: [src/app/page.tsx](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/src/app/page.tsx)
- **Layout Styles**: [src/app/globals.css](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/src/app/globals.css) & [src/app/layout.tsx](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/src/app/layout.tsx)
- **Environment Template**: [.env.local](file:///c:/Users/Anurag/Desktop/Projects/lead%20qualification%20agent/.env.local)

---

## Local Verification Setup

1.  Add API keys into `.env.local`.
2.  Run `npm run dev` (starts on port 3000).
3.  Upload a lead file containing name, email, company, title, or website details to audit the leads.
