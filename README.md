# 🎯 Async Daily Standup Manager

An AI-powered team productivity agent that autonomously collects status updates, synthesizes them, and identifies blockers. Built for the Cloudflare AI Agent Challenge.

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare)
![Durable Objects](https://img.shields.io/badge/Durable-Objects-F38020?logo=cloudflare)
![Workers AI](https://img.shields.io/badge/Workers-AI-F38020?logo=cloudflare)
![Workflows](https://img.shields.io/badge/Cloudflare-Workflows-F38020?logo=cloudflare)

## 🌟 Features

- **AI-Powered Digest**: Llama 3.3 70B automatically summarizes team updates
- **Blocker Detection**: AI identifies and highlights blocking issues
- **Voice Input**: Submit updates using Speech-to-Text
- **Real-time Updates**: WebSocket-powered live dashboard
- **Scheduled Workflows**: Daily standup automation at 9:00 AM UTC
- **Smart Reminders**: AI-generated personalized reminder messages

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Frontend (Pages)                         │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │
│  │ Chat UI     │  │ Voice Input │  │ Real-time WebSocket │ │
│  └─────────────┘  └─────────────┘  └─────────────────────┘ │
└────────────────────────────┬────────────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────────┐
│                    Worker (API Routes)                       │
│  ┌─────────┐  ┌────────────┐  ┌──────────────────────────┐ │
│  │ /join   │  │ /submit    │  │ Cron Trigger (9:00 AM)   │ │
│  └─────────┘  └────────────┘  └──────────────────────────┘ │
└────────────────────────────┬────────────────────────────────┘
           │                 │
           ▼                 ▼
┌──────────────────┐  ┌────────────────────────────────────────┐
│  Durable Object  │  │           Cloudflare Workflow          │
│  ┌────────────┐  │  │  ┌──────────────────────────────────┐  │
│  │StandupRoom │  │  │  │ 1. Check pending members         │  │
│  │            │  │◄─┤  │ 2. Generate AI reminders         │  │
│  │ - SQLite   │  │  │  │ 3. Wait for submissions (2 hrs)  │  │
│  │ - WebSocket│  │  │  │ 4. Generate AI digest            │  │
│  └────────────┘  │  │  │ 5. Identify blockers             │  │
└──────────────────┘  │  └──────────────────────────────────┘  │
                      └────────────────────────────────────────┘
                                        │
                                        ▼
                      ┌────────────────────────────────────────┐
                      │            Workers AI                   │
                      │         (Llama 3.3 70B)                 │
                      └────────────────────────────────────────┘
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- Cloudflare account with Workers AI access
- Wrangler CLI (`npm install -g wrangler`)

### Installation

```bash
# Clone the repository
git clone https://github.com/mrchreesa/cf_ai_standup_manager.git
cd cf_ai_standup_manager

# Install dependencies
npm install

# Login to Cloudflare
npx wrangler login
```

### Local Development

```bash
# Run development server with Durable Objects support
npm run dev

# The app will be available at http://localhost:8787
```

### Testing Cron Trigger

```bash
# Test the scheduled standup workflow
npm run test-cron
```

### Deploy to Cloudflare

```bash
npm run deploy
```

## 📝 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/join` | Join the team |
| POST | `/api/submit` | Submit status update |
| GET | `/api/status` | Get current standup status |
| GET | `/api/members` | List team members |
| GET | `/api/pending` | Get pending members |
| GET | `/api/history?days=7` | Get standup history |
| GET | `/api/trigger-standup` | Manually trigger workflow |
| WS | `/ws` | WebSocket connection |

## 🔧 Configuration

### Cron Schedule

The standup workflow runs at 9:00 AM UTC on weekdays. Modify in `wrangler.toml`:

```toml
[triggers]
crons = ["0 9 * * 1-5"]  # Mon-Fri at 9:00 AM UTC
```

### Workflow Timeout

The workflow waits 2 hours for all submissions. Modify in `src/standup-workflow.ts`:

```typescript
await step.waitForEvent('await-all-submissions', {
  type: 'all-submitted',
  timeout: '2 hours'  // Adjust as needed
});
```

## 🧠 AI Prompts

See [PROMPTS.md](./PROMPTS.md) for all AI prompts used in this project.

## 🛠️ Tech Stack

| Component | Technology |
|-----------|------------|
| Backend | Cloudflare Workers |
| State | Durable Objects (SQLite) |
| Orchestration | Cloudflare Workflows |
| AI | Workers AI (Llama 3.3 70B) |
| Frontend | Vanilla JS, CSS3, HTML5 |
| Voice | Web Speech API |
| Real-time | WebSockets |

## 📁 Testing the Workflow

Here's how to test the full workflow quickly:

1. Trigger the Workflow Manually
Open a new terminal and run:

bash
curl http://localhost:8787/api/trigger-standup
Or just visit in your browser: http://localhost:8787/api/trigger-standup

This starts the workflow immediately (instead of waiting for the 9 AM cron).

2. Quick Test Flow
In the browser (http://localhost:8787):
Join as "Alice"
Submit an update: "Yesterday: Fixed login bug. Today: Working on API. Blocker: Waiting for design approval."
Open a new incognito/private window:
Join as "Bob"
Submit: "Yesterday: Deployed to staging. Today: Code reviews. No blockers."
Check the status:
bash
curl http://localhost:8787/api/status | jq
3. Force Complete (Skip 2-Hour Wait)
The workflow normally waits 2 hours. To skip this during testing, you can reduce the timeout in 
src/standup-workflow.ts
:

typescript
// Change this:
timeout: '2 hours'

// To this for testing:
timeout: '30 seconds'
Then restart the dev server and trigger again.

4. Watch the Logs
In your terminal running wrangler dev, you'll see:

"Started standup workflow"
"Generated reminders" (if anyone is pending)
"Standup cutoff reached" (after timeout)
AI-generated digest and blockers
The digest will appear in the UI automatically via WebSocket once complete! 🎯