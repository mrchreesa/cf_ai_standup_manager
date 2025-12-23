import type { DurableObjectNamespace, Ai, Workflow } from '@cloudflare/workers-types';

export interface Env {
  AI: Ai;
  STANDUP_ROOM: DurableObjectNamespace;
  STANDUP_WORKFLOW: Workflow;
}

export interface TeamMember {
  id: string;
  name: string;
  joinedAt: number;
}

export interface StatusUpdate {
  id: string;
  memberId: string;
  memberName: string;
  content: string;
  submittedAt: number;
  standupDate: string;
}

export interface StandupState {
  date: string;
  startedAt: number;
  completedAt: number | null;
  teamMembers: TeamMember[];
  submittedIds: string[];
  pendingIds: string[];
  updates: StatusUpdate[];
  digest: string | null;
  blockers: string[];
  workflowInstanceId: string | null;
}

export interface StandupWorkflowParams {
  standupDate: string;
  roomId: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export type WSMessageType = 
  | 'member_joined'
  | 'update_submitted'
  | 'standup_started'
  | 'digest_ready'
  | 'reminder_sent'
  | 'state_sync';

export interface WSMessage {
  type: WSMessageType;
  payload: unknown;
  timestamp: number;
}
