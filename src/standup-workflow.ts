import { WorkflowEntrypoint, WorkflowStep, WorkflowEvent } from 'cloudflare:workers';
import type { Env, StandupWorkflowParams, TeamMember, StatusUpdate } from './types';

interface AiTextResponse {
  response?: string;
}

// StandupWorkflow - orchestrates daily standup process
export class StandupWorkflow extends WorkflowEntrypoint<Env, StandupWorkflowParams> {
  async run(event: WorkflowEvent<StandupWorkflowParams>, step: WorkflowStep) {
    const { standupDate, roomId } = event.payload;
    const workflowInstanceId = `workflow-${standupDate}-${Date.now()}`;

    // Start session
    await step.do('start-standup-session', async () => {
      const roomStub = this.env.STANDUP_ROOM.idFromName(roomId);
      const room = this.env.STANDUP_ROOM.get(roomStub);
      await room.fetch('https://internal/start-standup', {
        method: 'POST',
        body: JSON.stringify({ workflowInstanceId })
      });
      return { started: true, date: standupDate };
    });

    // Check pending members
    const pendingCheck = await step.do('check-pending-members', async () => {
      const roomStub = this.env.STANDUP_ROOM.idFromName(roomId);
      const room = this.env.STANDUP_ROOM.get(roomStub);
      const response = await room.fetch('https://internal/pending');
      const result = await response.json() as { success: boolean; data: TeamMember[] };
      return { pendingMembers: result.data, pendingCount: result.data.length };
    });

    // Generate reminders for pending members
    if (pendingCheck.pendingCount > 0) {
      const reminders = await step.do('generate-reminders', async () => {
        const reminderPromises = pendingCheck.pendingMembers.map(async (member: TeamMember) => {
          const aiResponse = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              { role: 'system', content: 'Generate short, friendly standup reminders. Under 100 words.' },
              { role: 'user', content: `Remind ${member.name} to submit their standup for ${standupDate}.` }
            ],
            max_tokens: 150
          }) as AiTextResponse;

          return { memberId: member.id, memberName: member.name, reminder: aiResponse.response || '' };
        });
        return Promise.all(reminderPromises);
      });
      console.log('Generated reminders:', reminders);
    }

    // Wait for submissions or timeout
    let allSubmitted = false;
    try {
      await step.waitForEvent('await-all-submissions', { type: 'all-submitted', timeout: '2 hours' });
      allSubmitted = true;
    } catch (e) {
      console.log('Cutoff reached, proceeding with available updates');
    }

    // Fetch all updates
    const updates = await step.do('fetch-all-updates', async () => {
      const roomStub = this.env.STANDUP_ROOM.idFromName(roomId);
      const room = this.env.STANDUP_ROOM.get(roomStub);
      const response = await room.fetch(`https://internal/updates?date=${standupDate}`);
      const result = await response.json() as { success: boolean; data: StatusUpdate[] };
      return result.data;
    });

    // Generate digest
    const digest = await step.do('generate-digest', async () => {
      if (updates.length === 0) return 'No updates submitted today.';

      const updateText = updates.map(u => `${u.memberName}: ${u.content}`).join('\n');
      const aiResponse = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        messages: [
          { role: 'system', content: 'Summarize standup updates concisely. Use bullet points. Under 300 words.' },
          { role: 'user', content: `Summarize these updates for ${standupDate}:\n\n${updateText}` }
        ],
        max_tokens: 500
      }) as AiTextResponse;

      return aiResponse.response || 'Unable to generate digest.';
    });

    // Identify blockers
    const blockers = await step.do('identify-blockers', async () => {
      if (updates.length === 0) return [];

      const updateText = updates.map(u => `${u.memberName}: ${u.content}`).join('\n');
      const aiResponse = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        messages: [
          { role: 'system', content: 'Extract blockers from standup updates. Return JSON array of strings. Empty array if none.' },
          { role: 'user', content: `Find blockers:\n\n${updateText}` }
        ],
        max_tokens: 300
      }) as AiTextResponse;

      try {
        const parsed = JSON.parse(aiResponse.response || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    });

    // Complete standup
    await step.do('complete-standup', async () => {
      const roomStub = this.env.STANDUP_ROOM.idFromName(roomId);
      const room = this.env.STANDUP_ROOM.get(roomStub);
      await room.fetch('https://internal/complete-standup', {
        method: 'POST',
        body: JSON.stringify({ digest, blockers })
      });
      return { completed: true };
    });

    return { standupDate, totalUpdates: updates.length, allSubmitted, digest, blockers };
  }
}
