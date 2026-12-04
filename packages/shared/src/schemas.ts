import { z } from 'zod';
import {
  CONSOLE_ENTRIES_MAX,
  CONSOLE_TEXT_MAX,
  LANGUAGE_MAX,
  RAW_MAX,
  TITLE_MAX,
  USER_AGENT_MAX,
  sanitizeText,
  sanitizeUrl
} from './context-sanitize';
import { revealInvisibleCharacters } from './text';

export const SCREENSHOT_STATUSES = ['ok', 'capture_failed', 'too_large', 'upload_failed'] as const;

export const consoleEntrySchema = z.object({
  level: z.enum(['error', 'warn']),
  text: z.string().transform((text) => sanitizeText(text, CONSOLE_TEXT_MAX)),
  time: z.string()
});

export const contextSnapshotSchema = z.object({
  url: z.string().transform(sanitizeUrl),
  title: z.string().transform((title) => sanitizeText(title, TITLE_MAX)),
  userAgent: z.string().transform((userAgent) => sanitizeText(userAgent, USER_AGENT_MAX)),
  viewport: z.object({
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative()
  }),
  language: z.string().transform((language) => sanitizeText(language, LANGUAGE_MAX)),
  console: z.array(consoleEntrySchema).transform((entries) => entries.slice(-CONSOLE_ENTRIES_MAX)),
  screenshotRef: z.string().max(300).optional(),
  screenshotStatus: z.enum(SCREENSHOT_STATUSES).optional(),
  replayRef: z.string().max(300).optional()
});

export const REPORTER_CONSENT_VERSION = 1;

export const reporterContactSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  consent: z.literal(true),
  consentVersion: z.literal(REPORTER_CONSENT_VERSION)
}).strict();

export const submitPayloadSchema = z.object({
  raw: z.string().min(1).max(RAW_MAX).transform(revealInvisibleCharacters),
  context: contextSnapshotSchema,
  clientSubmissionId: z.string().uuid().optional(),
  turnstileToken: z.string().min(1).max(2048).optional(),
  grant: z.string().min(1).max(200).optional(),
  hp: z.string().max(200).optional(),
  // An invalid reporter block is dropped, never the report: losing a bug report is worse than losing the contact.
  reporter: reporterContactSchema.optional().catch(undefined)
});

export const ATTACHMENT_KINDS = ['screenshot', 'replay'] as const;

export const reportGrantRequestSchema = z.object({
  turnstileToken: z.string().min(1).max(2048).optional(),
  clientSubmissionId: z.string().uuid(),
  attachments: z.array(z.enum(ATTACHMENT_KINDS)).max(2)
});

export const reportGrantSchema = z.object({
  grant: z.string().min(1),
  tickets: z.object({
    screenshot: z.string().min(1).optional(),
    replay: z.string().min(1).optional()
  })
});

export const distilledReportSchema = z.object({
  title: z.string().min(1).max(200),
  category: z.enum(['bug', 'confusing', 'idea', 'other']),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  summary: z.string().min(1).max(2000),
  suggested_cause: z.string().max(1000).optional(),
  steps: z.array(z.string().min(1).max(300)).max(10),
  provider: z.string().max(100).optional()
});

export const submitResponseSchema = z.object({
  id: z.string().min(1),
  ok: z.literal(true)
});

export const uploadResponseSchema = z.object({
  key: z.string().min(1)
});

export const widgetThemeSchema = z.object({
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'accentColor must be a 6-digit hex color like #4ade80'),
  position: z.enum(['bottom-right', 'bottom-left']),
  launcher: z.enum(['dino', 'bubble', 'pill']),
  surface: z.enum(['dark', 'light']),
  consentStyle: z.enum(['wizard', 'checkboxes', 'prompts']),
  title: z.string().trim().min(1).max(60),
  placeholder: z.string().trim().min(1).max(200),
  welcomeMessage: z.string().trim().min(1).max(120),
  buttonLabel: z.string().trim().min(1).max(30),
  tags: z.array(z.object({
    id: z.string().regex(/^[a-z0-9_-]{1,24}$/, 'tag id must be a lowercase slug'),
    label: z.string().min(1).max(20)
  })).max(6)
});

export const widgetThemePatchSchema = widgetThemeSchema.partial();

export type WidgetTheme = z.infer<typeof widgetThemeSchema>;
export type WidgetThemePatch = z.infer<typeof widgetThemePatchSchema>;

export type ScreenshotStatus = (typeof SCREENSHOT_STATUSES)[number];
export type ConsoleEntry = z.infer<typeof consoleEntrySchema>;
export type ContextSnapshot = z.infer<typeof contextSnapshotSchema>;
export type SubmitPayload = z.infer<typeof submitPayloadSchema>;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];
export type ReportGrantRequest = z.infer<typeof reportGrantRequestSchema>;
export type ReportGrant = z.infer<typeof reportGrantSchema>;
export type DistilledReport = z.infer<typeof distilledReportSchema>;
export type SubmitResponse = z.infer<typeof submitResponseSchema>;
export type UploadResponse = z.infer<typeof uploadResponseSchema>;
export type ReporterContact = z.infer<typeof reporterContactSchema>;
