import { DurableObject } from 'cloudflare:workers';
import type { Env, TeamMember, StatusUpdate, StandupState, WSMessage } from './types';

// StandupRoom - Durable Object for standup state management
export class StandupRoom extends DurableObject<Env> {
  private sessions: Set<WebSocket> = new Set();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.initializeDatabase();
  }

  // Initialize SQLite tables
  private initializeDatabase(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS team_members (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        joined_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS status_updates (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        member_name TEXT NOT NULL,
        content TEXT NOT NULL,
        submitted_at INTEGER NOT NULL,
        standup_date TEXT NOT NULL,
        FOREIGN KEY (member_id) REFERENCES team_members(id)
      );

      CREATE TABLE IF NOT EXISTS standup_sessions (
        date TEXT PRIMARY KEY,
        started_at INTEGER NOT NULL,
        completed_at INTEGER,
        digest TEXT,
        blockers TEXT,
        workflow_instance_id TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_updates_date ON status_updates(standup_date);
      CREATE INDEX IF NOT EXISTS idx_updates_member ON status_updates(member_id);
    `);
  }

  // Handle HTTP requests
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocket(request);
    }

    try {
      if (path === '/join' && request.method === 'POST') {
        return this.handleJoinTeam(request);
      }
      if (path === '/submit' && request.method === 'POST') {
        return this.handleSubmitUpdate(request);
      }
      if (path === '/status' && request.method === 'GET') {
        return this.handleGetStatus();
      }
      if (path === '/history' && request.method === 'GET') {
        const days = parseInt(url.searchParams.get('days') || '7');
        return this.handleGetHistory(days);
      }
      if (path === '/pending' && request.method === 'GET') {
        return this.handleGetPending();
      }
      if (path === '/updates' && request.method === 'GET') {
        const date = url.searchParams.get('date') || this.getTodayDate();
        return this.handleGetUpdates(date);
      }
      if (path === '/start-standup' && request.method === 'POST') {
        return this.handleStartStandup(request);
      }
      if (path === '/complete-standup' && request.method === 'POST') {
        return this.handleCompleteStandup(request);
      }
      if (path === '/members' && request.method === 'GET') {
        return this.handleGetMembers();
      }
      return new Response('Not found', { status: 404 });
    } catch (error) {
      console.error('StandupRoom error:', error);
      return Response.json({ success: false, error: String(error) }, { status: 500 });
    }
  }

  // WebSocket connection handler
  private handleWebSocket(request: Request): Response {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    this.sessions.add(server);

    const state = this.getCurrentState();
    server.send(JSON.stringify({
      type: 'state_sync',
      payload: state,
      timestamp: Date.now()
    } as WSMessage));

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    console.log('WebSocket message:', message);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean): Promise<void> {
    this.sessions.delete(ws);
  }

  // Broadcast to all connected clients
  private broadcast(message: WSMessage): void {
    const data = JSON.stringify(message);
    for (const ws of this.sessions) {
      try {
        ws.send(data);
      } catch (e) {
        this.sessions.delete(ws);
      }
    }
  }

  // Join team
  private async handleJoinTeam(request: Request): Promise<Response> {
    const { name } = await request.json<{ name: string }>();
    
    if (!name?.trim()) {
      return Response.json({ success: false, error: 'Name is required' }, { status: 400 });
    }

    const id = crypto.randomUUID();
    const joinedAt = Date.now();

    this.ctx.storage.sql.exec(
      'INSERT INTO team_members (id, name, joined_at) VALUES (?, ?, ?)',
      id, name.trim(), joinedAt
    );

    const member: TeamMember = { id, name: name.trim(), joinedAt };
    this.broadcast({ type: 'member_joined', payload: member, timestamp: Date.now() });

    return Response.json({ success: true, data: member });
  }

  // Submit update
  private async handleSubmitUpdate(request: Request): Promise<Response> {
    const { memberId, content } = await request.json<{ memberId: string; content: string }>();

    if (!memberId || !content) {
      return Response.json({ success: false, error: 'Member ID and content required' }, { status: 400 });
    }

    const memberRows = this.ctx.storage.sql.exec(
      'SELECT name FROM team_members WHERE id = ?', memberId
    ).toArray();

    if (memberRows.length === 0) {
      return Response.json({ success: false, error: 'Member not found' }, { status: 404 });
    }

    const memberName = memberRows[0].name as string;
    const standupDate = this.getTodayDate();
    const id = crypto.randomUUID();
    const submittedAt = Date.now();

    this.ctx.storage.sql.exec(
      `INSERT INTO status_updates (id, member_id, member_name, content, submitted_at, standup_date)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET content = ?, submitted_at = ?`,
      id, memberId, memberName, content, submittedAt, standupDate, content, submittedAt
    );

    const update: StatusUpdate = { id, memberId, memberName, content, submittedAt, standupDate };
    this.broadcast({ type: 'update_submitted', payload: update, timestamp: Date.now() });

    return Response.json({ success: true, data: update });
  }

  // Get status
  private handleGetStatus(): Response {
    return Response.json({ success: true, data: this.getCurrentState() });
  }

  // Get current state
  private getCurrentState(): StandupState {
    const today = this.getTodayDate();

    const memberRows = this.ctx.storage.sql.exec(
      'SELECT id, name, joined_at FROM team_members ORDER BY joined_at'
    ).toArray();

    const teamMembers: TeamMember[] = memberRows.map(row => ({
      id: row.id as string,
      name: row.name as string,
      joinedAt: row.joined_at as number
    }));

    const updateRows = this.ctx.storage.sql.exec(
      'SELECT id, member_id, member_name, content, submitted_at FROM status_updates WHERE standup_date = ?',
      today
    ).toArray();

    const updates: StatusUpdate[] = updateRows.map(row => ({
      id: row.id as string,
      memberId: row.member_id as string,
      memberName: row.member_name as string,
      content: row.content as string,
      submittedAt: row.submitted_at as number,
      standupDate: today
    }));

    const submittedIds = updates.map(u => u.memberId);
    const pendingIds = teamMembers.filter(m => !submittedIds.includes(m.id)).map(m => m.id);

    const sessionRows = this.ctx.storage.sql.exec(
      'SELECT started_at, completed_at, digest, blockers, workflow_instance_id FROM standup_sessions WHERE date = ?',
      today
    ).toArray();

    const session = sessionRows[0];

    return {
      date: today,
      startedAt: session?.started_at as number || 0,
      completedAt: session?.completed_at as number || null,
      teamMembers,
      submittedIds,
      pendingIds,
      updates,
      digest: session?.digest as string || null,
      blockers: session?.blockers ? JSON.parse(session.blockers as string) : [],
      workflowInstanceId: session?.workflow_instance_id as string || null
    };
  }

  // Get pending members
  private handleGetPending(): Response {
    const state = this.getCurrentState();
    const pendingMembers = state.teamMembers.filter(m => state.pendingIds.includes(m.id));
    return Response.json({ success: true, data: pendingMembers });
  }

  // Get updates for date
  private handleGetUpdates(date: string): Response {
    const updateRows = this.ctx.storage.sql.exec(
      'SELECT id, member_id, member_name, content, submitted_at, standup_date FROM status_updates WHERE standup_date = ?',
      date
    ).toArray();

    const updates: StatusUpdate[] = updateRows.map(row => ({
      id: row.id as string,
      memberId: row.member_id as string,
      memberName: row.member_name as string,
      content: row.content as string,
      submittedAt: row.submitted_at as number,
      standupDate: row.standup_date as string
    }));

    return Response.json({ success: true, data: updates });
  }

  // Get team members
  private handleGetMembers(): Response {
    const memberRows = this.ctx.storage.sql.exec(
      'SELECT id, name, joined_at FROM team_members ORDER BY joined_at'
    ).toArray();

    const members: TeamMember[] = memberRows.map(row => ({
      id: row.id as string,
      name: row.name as string,
      joinedAt: row.joined_at as number
    }));

    return Response.json({ success: true, data: members });
  }

  // Start standup session
  private async handleStartStandup(request: Request): Promise<Response> {
    const { workflowInstanceId } = await request.json<{ workflowInstanceId?: string }>();
    const today = this.getTodayDate();
    const startedAt = Date.now();

    this.ctx.storage.sql.exec(
      `INSERT INTO standup_sessions (date, started_at, workflow_instance_id)
       VALUES (?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET started_at = ?, workflow_instance_id = ?`,
      today, startedAt, workflowInstanceId || null, startedAt, workflowInstanceId || null
    );

    this.broadcast({ type: 'standup_started', payload: { date: today, startedAt, workflowInstanceId }, timestamp: Date.now() });

    return Response.json({ success: true, data: { date: today, startedAt } });
  }

  // Complete standup with digest
  private async handleCompleteStandup(request: Request): Promise<Response> {
    const { digest, blockers } = await request.json<{ digest: string; blockers: string[] }>();
    const today = this.getTodayDate();
    const completedAt = Date.now();

    this.ctx.storage.sql.exec(
      `UPDATE standup_sessions SET completed_at = ?, digest = ?, blockers = ? WHERE date = ?`,
      completedAt, digest, JSON.stringify(blockers), today
    );

    this.broadcast({ type: 'digest_ready', payload: { date: today, digest, blockers, completedAt }, timestamp: Date.now() });

    return Response.json({ success: true, data: { digest, blockers } });
  }

  // Get history
  private handleGetHistory(days: number): Response {
    const sessionRows = this.ctx.storage.sql.exec(
      `SELECT date, started_at, completed_at, digest, blockers
       FROM standup_sessions WHERE date >= date('now', '-' || ? || ' days') ORDER BY date DESC`,
      days
    ).toArray();

    const history = sessionRows.map(row => ({
      date: row.date as string,
      startedAt: row.started_at as number,
      completedAt: row.completed_at as number | null,
      digest: row.digest as string | null,
      blockers: row.blockers ? JSON.parse(row.blockers as string) : []
    }));

    return Response.json({ success: true, data: history });
  }

  private getTodayDate(): string {
    return new Date().toISOString().split('T')[0];
  }
}
