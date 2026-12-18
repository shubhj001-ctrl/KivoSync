# Kivo Sync

**Kivo Sync** is an ephemeral, real-time synchronized media room web application where friends can watch YouTube videos, queue music in a shared audio lounge, co-browse websites together, and talk over WebRTC voice chat—with zero account registration required.

## Key Features

- **Synchronized Watch Party**: Frame-locked YouTube playback with automatic drift correction, host/co-admin transport controls, and quick in-room search & playlists.
- **Music Lounge**: Shared audio queue with playback controls, live track history, equalizer visualizers, and optional smart similar-song recommendations.
- **Co-Browsing Web Viewer**: Synchronized website navigation and shared in-page click/scroll interaction mirroring across connected participants, with optional server-proxy mode for sites that restrict embedding.
- **Peer-to-Peer Voice Chat**: WebRTC live audio rooms with adaptive jitter buffering, speaking indicators, and host moderation controls.
- **Ephemeral Rooms & Host Waiting Lobby**: 4-digit room codes with water-droplet entry feedback, invite links, and a host approval lobby. All room state stays in active memory and clears automatically after inactivity.
- **Expressive Live Chat**: Typing indicators, quoted message replies, quick polls, GIFs/stickers, floating reactions, mobile buzz alerts, and 5 synchronized room mood themes alongside light/dark UI modes.
- **Publisher & Monetization Ready**: Dedicated `/about`, `/privacy`, `/terms`, and `/contact` pages, dynamic `/ads.txt`, `/robots.txt`, and `/sitemap.xml` endpoints, Schema.org metadata, and policy-safe Google AdSense landing slots.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Motion (`motion/react`), Lucide Icons
- **Backend & Real-Time Sync**: Node.js, Express, `ws` WebSockets, `esbuild` production bundle
- **Media & Voice**: YouTube IFrame Player API, WebRTC (`RTCPeerConnection`), `@google/genai` (server-side music suggestions)

## Getting Started

### Prerequisites

- Node.js 20+ (or compatible runtime)
- npm or Bun

### Installation & Local Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a `.env` file from `.env.example` and configure any optional variables you need:

   ```bash
   cp .env.example .env
   ```

3. Start the full-stack development server (Express + WebSockets + Vite middleware on port `3000`):

   ```bash
   npm run dev
   ```

4. Open `http://localhost:3000` in your browser.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts `server.ts` with Vite middleware in development mode on port `3000`. |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`). |
| `npm run build` | Builds the Vite frontend into `dist/` and bundles `server.ts` to `dist/server.cjs`. |
| `npm start` | Runs the production server (`node dist/server.cjs`). |
| `npm run clean` | Removes build artifacts (`dist/`). |

## Environment Variables

See `.env.example` for full details:

- `GEMINI_API_KEY`: Optional Gemini API key used server-side for similar song suggestions in Music Lounge.
- `APP_URL`: Public deployment URL used for canonical links, `robots.txt`, and `sitemap.xml`.
- `GOOGLE_CLIENT_ID`: Optional Google OAuth 2.0 Web Client ID.
- `VITE_ADSENSE_CLIENT_ID`: Google AdSense publisher client ID (`ca-pub-...`) injected for verification and editorial ad slots when configured.
- `ADSENSE_PUBLISHER_ID`: Google AdSense publisher ID (`pub-...`) served at `/ads.txt` (auto-derived from `VITE_ADSENSE_CLIENT_ID` if omitted).
- `VITE_ADSENSE_LANDING_SLOT` / `VITE_ADSENSE_FAQ_SLOT`: Optional AdSense display slot IDs shown exclusively on landing, FAQ, and About pages.
- `VITE_CONTACT_EMAIL`: Public support contact email displayed on `/contact` and `/privacy` (defaults to `support@kivosync.app`).

## Project Structure

```text
├── index.html              # HTML entry point, fonts, SEO & OpenGraph metadata
├── server.ts               # Express server, WebSocket room engine, web proxy & crawler routes
├── .env.example            # Environment variable template
├── package.json            # Dependencies and build/dev scripts
└── src/
    ├── App.tsx             # Root application, WebSocket/WebRTC sync & public page routing
    ├── index.css           # Obsidian Atelier design tokens & theme/mood stylesheets
    ├── types.ts            # Shared TypeScript interfaces
    ├── components/         # UI modules (RoomJoinModal, Header, players, ChatSidebar, LegalPages, etc.)
    ├── data/               # Curated music catalog data
    ├── hooks/              # Theme & WebRTC voice chat hooks
    ├── services/           # Room session, YouTube search & Gemini recommendation helpers
    └── utils/              # WebRTC jitter buffer, audio cues, AdSense helpers & icons
```

## Public & Crawler Routes

- `/` — Main Kivo Sync lobby (Create / Join rooms, interactive preview, workflow, capabilities, and FAQ)
- `/about` — Product overview and architecture summary
- `/privacy` — Privacy policy, ephemeral storage details, and Google AdSense cookie opt-out disclosures
- `/terms` — Terms of use and copyright guidelines
- `/contact` — Public support contact page
- `/ads.txt`, `/robots.txt`, `/sitemap.xml` — Dynamic crawler and verification endpoints served by `server.ts`
