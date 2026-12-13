# CheqMate Security Architecture & Checklist

All 20 production security controls implemented in CheqMate:

1. **Hide API Keys:** `GEMINI_API_KEY` is strictly server-side (`process.env.GEMINI_API_KEY`), never exposed via `NEXT_PUBLIC_*`.
2. **Environment Variable Validation:** `.env.example` documents every variable cleanly; `.env.local` is excluded from Git.
3. **Check Keys in Git:** `.gitignore` blocks `.env`, `.env*.local`, and `*.pem`. **Action for you:** Rotate your Gemini API key in Google AI Studio if it was ever shared in chat/logs.
4. **Protect Admin Routes:** `src/middleware.ts` blocks `/admin/*` with `403 Forbidden` by default.
5. **Authentication:** Supabase Auth with Email/Password, Google, and Apple OAuth using secure **PKCE flow** (`flowType: "pkce"`).
6. **User Permissions:** Strict ownership checks (`auth.uid() = created_by` / `owner_id`) on every table.
7. **Sanitize User Inputs:** `src/lib/security.ts` strips control characters, neutralizes `<`/`>`, caps string lengths, and clamps numeric amounts.
8. **XSS Protection:** Strict `Content-Security-Policy` header, zero `dangerouslySetInnerHTML`, React auto-escaping, and input sanitization.
9. **SQL Injection Protection:** 100% parameterized Supabase queries and typed PostgreSQL RPC functions (zero dynamic SQL concatenation).
10. **Database Rules (RLS):** `supabase/schema.sql` enables Row Level Security on every table with `WITH CHECK`, numeric/length `CHECK` constraints, and scoped `share_code` RPCs (zero open `USING (true)` policies).
11. **Rate Limiting:** Per-IP sliding-window rate limits in `src/lib/security.ts` (`12 scans / 10 min`, `35 AI chat requests / 10 min`) returning `429 Too Many Requests` with `Retry-After`.
12. **Spending Cap:** Built-in `MAX_DAILY_SCANS` & `MAX_DAILY_ASSIGNS` guards in `src/lib/security.ts`. Also set a hard monthly budget alert/cap in **Google Cloud Billing** and **Vercel Usage Limits**.
13. **Secure File Uploads:** Strict MIME allowlist, 4 MB cap, and **magic-byte verification** (JPEG/PNG/WebP header check) on every uploaded receipt.
14. **CSRF Protection:** Same-origin `Origin` vs `Host` enforcement on all state-changing `/api/*` requests in `src/middleware.ts` and API handlers.
15. **CORS Settings:** Strict same-origin policy — no wildcard `Access-Control-Allow-Origin: *`.
16. **HTTPS Enforcement:** `Strict-Transport-Security` (HSTS preload) + automatic HTTP→HTTPS 301 redirect in production middleware.
17. **Security Headers:** Full OWASP header suite in `next.config.ts` (`HSTS`, `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`).
18. **Secure Cookies & Sessions:** PKCE OAuth flow + `poweredByHeader: false`.
19. **Disable Debug Mode:** `productionBrowserSourceMaps: false`, `poweredByHeader: false`, and generic sanitized API error messages (no stack traces sent to clients).
20. **Production Settings:** Verified clean `next build` with zero TypeScript errors and zero secrets in the GitHub upload folder.
