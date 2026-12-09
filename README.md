# AYEN Lottery Mini App

Telegram-first lottery application built with React 19 and Vite 6, based on the Lotex React template.

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Local development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the development server:

   ```bash
   npm run dev
   ```

3. Open the local URL printed by Vite.

## Environment variables

Copy `.env.example` to `.env.local` when Supabase is configured. Only the Supabase project URL and publishable/anon key belong in the browser environment. Never put the Supabase service-role key in a `VITE_` variable.

## Current status

- Customer-facing routes reduced to Home, Tickets, Wallet, Profile and Contest Details.
- A responsive Mini App shell and bottom navigation are in place.
- Home contest cards currently use clearly labelled demonstration data.
- Supabase, Telegram authentication, purchases and payments are not connected yet.

Legacy Lotex components and assets remain in the repository as reusable source material, but their old marketing routes are no longer registered in the app.
