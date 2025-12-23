# AI Prompts Used to Build This Project

This document contains all AI prompts used during development of the Async Daily Standup Manager, as well as the prompts used within the application itself.

---

## 🛠️ Development Prompts

### 1. Initial Project Setup

```
Do a deep dive. I need to build this short project for my job application:

"Async Daily Standup" Manager (The Team Productivity Agent)
This agent autonomously collects status updates from a team, synthesizes 
them, and identifies blockers. It solves the "meeting fatigue" problem 
using an AI workflow.

User Input (Pages + Realtime): A simple chat interface where team members 
submit updates via text or voice (using browser Speech-to-Text).

Memory/State (Durable Objects): The Durable Object acts as the "Meeting Room." 
It persistently stores the state of the current "standup" (who has submitted, 
who hasn't) and the history of past updates for context.

Workflow (Cloudflare Workflows):
- Trigger: At 9:00 AM, the Workflow starts.
- Step 1: It pings the Durable Object to see who hasn't submitted.
- Step 2: It uses the LLM (Llama 3.3) to generate personalized reminder 
  messages for team members who are late.
- Step 3: Once all updates are in (or at a cutoff time), the Workflow 
  triggers the LLM to summarize the updates into a "Daily Digest" and 
  highlights critical blockers.

The repository name must be prefixed with cf_ai_, must include a README.md 
file with project documentation and clear running instructions. 
AI-assisted coding is encouraged, but you must include AI prompts used 
in PROMPTS.md

Find additional documentation here: https://developers.cloudflare.com/agents/
```

---

### 2. Durable Object Implementation

```
Create a Durable Object called StandupRoom that:
- Uses SQLite storage for persistence
- Stores team members (id, name, joinedAt)
- Stores status updates (id, memberId, content, submittedAt, standupDate)
- Tracks standup sessions (date, startedAt, completedAt, digest, blockers)
- Supports WebSocket connections for real-time updates
- Has methods: submitUpdate, getPendingMembers, getAllUpdates, getHistory
- Broadcasts state changes to all connected WebSocket clients
```

---

### 3. Workflow Implementation

```
Create a Cloudflare Workflow called StandupWorkflow that:
1. Extends WorkflowEntrypoint
2. Takes standupDate and roomId as parameters
3. Step 1: Start standup session in Durable Object
4. Step 2: Check who hasn't submitted using DO.fetch()
5. Step 3: Generate AI reminders for pending members using Workers AI Llama 3.3
6. Step 4: Use step.waitForEvent with 2-hour timeout for 'all-submitted' event
7. Step 5: Fetch all updates from Durable Object
8. Step 6: Generate AI digest summarizing all updates
9. Step 7: Identify blockers using AI (return JSON array)
10. Step 8: Save digest and complete standup in Durable Object
```

---

### 4. Frontend UI

```
Create a modern chat-like frontend for the standup manager:
- Dark theme with glassmorphism effects
- Join panel: name input, join button
- Dashboard with grid layout:
  - Team status panel showing members with submitted/pending icons
  - Update form with textarea and voice input button
  - AI digest panel with blockers section
  - Updates feed showing all submitted updates
- Use Web Speech API for voice-to-text
- WebSocket connection for real-time updates
- Toast notifications for events
- Mobile responsive design
```

---

### 5. API Routes

```
Create API routes in the Worker:
- POST /api/join - Register new team member
- POST /api/submit - Submit status update
- GET /api/status - Get current standup state
- GET /api/members - List all team members
- GET /api/pending - Get members who haven't submitted
- GET /api/history - Get past standup summaries
- GET /api/trigger-standup - Manually trigger the workflow
- GET /ws - WebSocket endpoint for real-time updates

Include CORS headers and route requests through Durable Object
```

---

### 6. Wrangler Configuration

```
Configure wrangler.toml for:
- Project name: cf_ai_standup_manager
- Durable Object binding: STANDUP_ROOM -> StandupRoom
- Workflow binding: STANDUP_WORKFLOW -> StandupWorkflow
- Workers AI binding: AI
- Cron trigger: 0 9 * * 1-5 (9 AM UTC weekdays)
- Static assets from public/ directory
- SQLite migrations for Durable Object
```

---

## 🤖 In-App AI Prompts

### Reminder Generation

**System Prompt**:
```
You are a friendly team assistant. Generate short, encouraging reminder 
messages for team standup updates. Keep messages under 100 words, be warm 
but professional.
```

**User Prompt Template**:
```
Generate a friendly reminder for {memberName} to submit their daily 
standup update for {date}. Be encouraging but brief. Include a note 
about what to include (what they did yesterday, what they're doing 
today, any blockers).
```

---

### Daily Digest Generation

**System Prompt**:
```
You are a professional team lead summarizing daily standup updates. 
Create a concise, well-organized summary that:
1. Highlights key accomplishments
2. Notes ongoing work
3. Clearly identifies any blockers or issues
4. Keeps the summary under 300 words
Use bullet points for clarity.
```

**User Prompt Template**:
```
Please summarize the following team standup updates for {date}:

**{memberName1}**:
{update1}

**{memberName2}**:
{update2}
...
```

---

### Blocker Identification

**System Prompt**:
```
You are analyzing team standup updates to identify blockers.
Extract any blocking issues, dependencies, or problems that need attention.
Return a JSON array of strings, each describing a blocker.
If no blockers found, return an empty array [].
Only return valid JSON, no other text.
```

**User Prompt Template**:
```
Analyze these standup updates and identify any blockers, issues, or dependencies:

{memberName1}: {update1}
{memberName2}: {update2}
...
```

---

## 📝 Notes

- **AI Model**: `@cf/meta/llama-3.3-70b-instruct-fp8-fast` via Cloudflare Workers AI
- **Development Tool**: Claude (Anthropic) for AI-assisted coding
- **Prompt Design Principles**:
  - Concise to minimize token usage
  - Specific to get consistent outputs
  - Structured for JSON outputs where needed
