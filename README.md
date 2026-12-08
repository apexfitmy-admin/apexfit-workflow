# APEXFIT Workflow

Jersey sublimation order workflow: Mockup → Submit Job → Payment → Artwork → Operation → Printing → Delivery → Completed.

Static web app (no build step) using **Supabase** (login, database, image storage, live updates), hosted on **Vercel**.

## Files
- `index.html`: the app
- `shim.js`: connects the app to Supabase (login screen, data, uploads, downloads)
- `config.js`: Supabase Project URL and anon / publishable key
- `supabase/schema.sql`: tables, security rules and storage bucket

## Setup (one time)
1. **Supabase**: open SQL Editor, paste `supabase/schema.sql`, change `OWNER_EMAIL` to the owner's email, and run it.
2. **Supabase > Authentication > URL Configuration**: set Site URL to the Vercel address (for confirm and reset emails).
3. **config.js**: fill in `SUPABASE_URL` and `SUPABASE_ANON_KEY` (Project Settings > API). Never use the service_role key.
4. **Vercel**: Add New Project → Import this repo → Framework: Other → Deploy. No environment variables needed.

## Staff access
1. Staff open the Vercel link and press **Create an account** (email + password).
2. They choose their team and nickname, then send a request.
3. The owner (Account) approves it in the **Team** tab.

Purchase Cost and Profit are readable only by Account (enforced by database rules).
