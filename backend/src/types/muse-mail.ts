// === CUSTOM: Muse Mail Collaboration & Customer Analysis Types ===

export type MuseMailDirection = "inbound" | "outbound_muse" | "outbound_human" | "draft_muse";

export type MuseTakeoverStatus = "ai_active" | "human_takeover" | "paused";

export type MuseIntentGrade = "A" | "B" | "C" | "";

export interface MuseThreadAiAnalysis {
  intentGrade: "A" | "B" | "C";
  stage: string;
  summary: string;
  customerNeeds: string[];
  museCommitments: string[];
  risksAndBlockers: string[];
  nextActions: string[];
  suggestTakeover: boolean;
  suggestTakeoverReason: string;
  analyzedMessageCount: number;
  modelName: string;
  updatedAt: string;
}

export interface MuseMailThread {
  id: string;
  teamId: string;
  mailbox: string;
  customerEmail: string;
  customerDomain: string;
  customerName: string;
  company: string;
  country: string;
  customerId: string;
  leadId: string;
  ownerId: string;
  ownerName: string;
  takeoverStatus: MuseTakeoverStatus;
  takeoverBy: string;
  takeoverAt: string;
  takeoverReason: string;
  subjectLatest: string;
  snippetLatest: string;
  lastDirection: MuseMailDirection;
  lastMessageAt: string;
  messageCount: number;
  inboundCount: number;
  museReplyCount: number;
  humanReplyCount: number;
  unreadCount: number;
  intentGrade: MuseIntentGrade;
  stageLabel: string;
  aiAnalysis: MuseThreadAiAnalysis | null;
  aiAnalyzedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface MuseMailMessage {
  id: string;
  threadId: string;
  teamId: string;
  mailbox: string;
  externalMessageId: string;
  externalThreadId: string;
  direction: MuseMailDirection;
  fromEmail: string;
  fromName: string;
  toEmail: string;
  ccEmails: string[];
  subject: string;
  bodyText: string;
  bodyHtml: string;
  museRuleName: string;
  museDecision: string;
  museRawMeta?: Record<string, unknown>;
  sentAt: string;
  createdAt: string;
}

export interface MuseWebhookConfig {
  webhookSecret: string;
  autoCreateLead: boolean;
  autoAnalyzeOnNewMessage: boolean;
  defaultTeamId: string;
  updatedAt: string;
}
