import type {
  CollabHistoryResult,
  FcpCheckUpdatesResult,
  FcpGitStreamEvent,
  FcpReposResult,
} from '../src/types/mods';
import {
  checkCollabUpdates,
  ESCP_PROJECT_SPEC,
  FCP_PROJECT_SPEC,
  getCollabHistory,
  getCollabRepos,
  runCollabGitAction,
} from './collabProject';

export function getFcpRepos(): Promise<FcpReposResult> {
  return getCollabRepos(FCP_PROJECT_SPEC);
}

export function checkFcpUpdates(
  repos?: string[]
): Promise<FcpCheckUpdatesResult> {
  return checkCollabUpdates(FCP_PROJECT_SPEC, repos);
}

export function getFcpHistory(repo: string): Promise<CollabHistoryResult> {
  return getCollabHistory(FCP_PROJECT_SPEC, repo);
}

export function runFcpGitAction(
  action: 'install' | 'update' | 'update-all' | 'migrate',
  repo: string | undefined,
  emit: (event: FcpGitStreamEvent) => void
): Promise<void> {
  return runCollabGitAction(FCP_PROJECT_SPEC, action, repo, emit);
}

export function getEscpRepos(): Promise<FcpReposResult> {
  return getCollabRepos(ESCP_PROJECT_SPEC);
}

export function checkEscpUpdates(
  repos?: string[]
): Promise<FcpCheckUpdatesResult> {
  return checkCollabUpdates(ESCP_PROJECT_SPEC, repos);
}

export function getEscpHistory(repo: string): Promise<CollabHistoryResult> {
  return getCollabHistory(ESCP_PROJECT_SPEC, repo);
}

export function runEscpGitAction(
  action: 'install' | 'update' | 'update-all' | 'migrate',
  repo: string | undefined,
  emit: (event: FcpGitStreamEvent) => void
): Promise<void> {
  return runCollabGitAction(ESCP_PROJECT_SPEC, action, repo, emit);
}
