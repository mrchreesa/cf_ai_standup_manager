import type { Env } from './types';
import { StandupRoom } from './standup-room';
import { StandupWorkflow } from './standup-workflow';

export { StandupRoom, StandupWorkflow };

const DEFAULT_ROOM_ID = 'default-team-room';

export default {
  // Handle HTTP requests
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    if (path.startsWith('/api/')) {
      return this.handleApiRoute(request, env, path, corsHeaders);
    }

    if (path === '/ws') {
      const roomId = url.searchParams.get('room') || DEFAULT_ROOM_ID;
      const roomStub = env.STANDUP_ROOM.idFromName(roomId);
      const room = env.STANDUP_ROOM.get(roomStub);
      const wsUrl = new URL(request.url);
      wsUrl.pathname = '/';
      return room.fetch(wsUrl.toString(), { headers: request.headers, method: request.method });
    }

    return new Response('Not Found', { status: 404 });
  },

  // API route handler
  async handleApiRoute(
    request: Request,
    env: Env,
    path: string,
    corsHeaders: Record<string, string>
  ): Promise<Response> {
    const url = new URL(request.url);
    const roomId = url.searchParams.get('room') || DEFAULT_ROOM_ID;
    const roomStub = env.STANDUP_ROOM.idFromName(roomId);
    const room = env.STANDUP_ROOM.get(roomStub);

    try {
      let data: string;
      let status = 200;

      switch (path) {
        case '/api/join': {
          const res = await room.fetch('https://internal/join', { method: 'POST', body: await request.text() });
          data = await res.text();
          status = res.status;
          break;
        }
        case '/api/submit': {
          const res = await room.fetch('https://internal/submit', { method: 'POST', body: await request.text() });
          data = await res.text();
          status = res.status;
          const statusRes = await room.fetch('https://internal/status');
          const statusData = await statusRes.json() as { data: { pendingIds: string[] } };
          if (statusData.data.pendingIds.length === 0) {
            await this.signalAllSubmitted(env, roomId);
          }
          break;
        }
        case '/api/status': {
          const res = await room.fetch('https://internal/status');
          data = await res.text();
          status = res.status;
          break;
        }
        case '/api/members': {
          const res = await room.fetch('https://internal/members');
          data = await res.text();
          status = res.status;
          break;
        }
        case '/api/pending': {
          const res = await room.fetch('https://internal/pending');
          data = await res.text();
          status = res.status;
          break;
        }
        case '/api/history': {
          const days = url.searchParams.get('days') || '7';
          const res = await room.fetch(`https://internal/history?days=${days}`);
          data = await res.text();
          status = res.status;
          break;
        }
        case '/api/digest': {
          const res = await room.fetch('https://internal/status');
          data = await res.text();
          status = res.status;
          break;
        }
        case '/api/trigger-standup': {
          const triggerRes = await this.triggerStandupWorkflow(env, roomId);
          data = await triggerRes.text();
          status = triggerRes.status;
          break;
        }
        default:
          return new Response(JSON.stringify({ error: 'Not found' }), {
            status: 404,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
      }

      return new Response(data, { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    } catch (error) {
      console.error('API error:', error);
      return new Response(JSON.stringify({ success: false, error: String(error) }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  },

  // Cron trigger - starts daily standup workflow
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    console.log('Cron fired:', controller.cron);
    const standupDate = new Date().toISOString().split('T')[0];
    try {
      const instance = await env.STANDUP_WORKFLOW.create({ params: { standupDate, roomId: DEFAULT_ROOM_ID } });
      console.log('Workflow started:', instance.id);
    } catch (error) {
      console.error('Failed to start workflow:', error);
    }
  },

  // Manual workflow trigger
  async triggerStandupWorkflow(env: Env, roomId: string): Promise<Response> {
    const standupDate = new Date().toISOString().split('T')[0];
    try {
      const instance = await env.STANDUP_WORKFLOW.create({ params: { standupDate, roomId } });
      return new Response(JSON.stringify({ success: true, data: { workflowId: instance.id, standupDate } }));
    } catch (error) {
      return new Response(JSON.stringify({ success: false, error: String(error) }), { status: 500 });
    }
  },

  // Signal workflow that all members submitted
  async signalAllSubmitted(env: Env, roomId: string): Promise<void> {
    try {
      const roomStub = env.STANDUP_ROOM.idFromName(roomId);
      const room = env.STANDUP_ROOM.get(roomStub);
      const statusRes = await room.fetch('https://internal/status');
      const status = await statusRes.json() as { data: { workflowInstanceId: string | null } };
      if (status.data.workflowInstanceId) {
        const instance = await env.STANDUP_WORKFLOW.get(status.data.workflowInstanceId);
        await instance.sendEvent({ type: 'all-submitted', payload: { timestamp: Date.now() } });
      }
    } catch (error) {
      console.error('Failed to signal workflow:', error);
    }
  }
};
