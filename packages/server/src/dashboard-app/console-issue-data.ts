import { fetchIssueFixes } from './fixes-api';
import type { IssueFix } from './fixes-api';
import { fetchIssueGuidance } from './guidance-api';
import { ApiError, AuthError } from './http';
import { fetchIntegrations, fetchProjectGithub, fetchProjectLinear } from './integrations-api';
import { fetchCodingWorkflow } from './projects-api';
import { fetchIssue, fetchSubmission } from './submissions-api';
import type { IssueDetail, Submission } from './submissions-api';

export interface TrackerFlags {
  github: boolean;
  linear: boolean;
}

export interface IssueRole {
  slug: string;
  label: string;
}

export interface IssueLoad {
  submission: Submission;
  detail: IssueDetail | null;
  fixes: IssueFix[];
  trackers: TrackerFlags;
  codingWorkflow: boolean;
  roles: ReadonlyArray<IssueRole>;
}

export type IssueLoadResult = { kind: 'loaded'; load: IssueLoad } | { kind: 'missing' };

const NO_TRACKERS: TrackerFlags = { github: false, linear: false };

async function quietly<T>(task: Promise<T>, fallback: T): Promise<T> {
  try {
    return await task;
  } catch (error) {
    if (error instanceof AuthError) throw error;
    return fallback;
  }
}

export function loadTrackerFlags(projectId: string): Promise<TrackerFlags> {
  return quietly(
    Promise.all([fetchIntegrations(), fetchProjectGithub(projectId), fetchProjectLinear(projectId)]).then(([integrations, github, linear]) => ({
      github: Boolean(integrations.github && github.repo),
      linear: Boolean(integrations.linear && (linear.teamId || integrations.linear.teamId))
    })),
    NO_TRACKERS
  );
}

async function workflowReady(projectId: string): Promise<boolean> {
  const workflow = await fetchCodingWorkflow(projectId);
  return workflow.status === 'installed';
}

export interface LoadIssueOptions {
  id: string;
  isMember: boolean;
  submission?: Submission;
}

export async function loadIssue(options: LoadIssueOptions): Promise<IssueLoadResult> {
  let submission: Submission;
  if (options.submission) submission = options.submission;
  else {
    try {
      submission = await fetchSubmission(options.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return { kind: 'missing' };
      throw error;
    }
  }
  const issue = submission.issue;
  const [detail, fixes, trackers, codingWorkflow, roles] = await Promise.all([
    issue ? fetchIssue(issue.id) : Promise.resolve(null),
    issue ? fetchIssueFixes(issue.id).then((result) => result.fixes) : Promise.resolve([] as IssueFix[]),
    loadTrackerFlags(submission.projectId),
    options.isMember ? Promise.resolve(false) : quietly(workflowReady(submission.projectId), false),
    issue ? quietly(fetchIssueGuidance(issue.id).then((result) => result.roles), [] as IssueRole[]) : Promise.resolve([] as IssueRole[])
  ]);
  return { kind: 'loaded', load: { submission, detail, fixes, trackers, codingWorkflow, roles } };
}
