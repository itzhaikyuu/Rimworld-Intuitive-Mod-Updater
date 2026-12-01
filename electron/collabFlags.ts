export interface CollabRepoFlags {
  description?: string | null;
  archived?: boolean;
  topics?: string[];
}

/**
 * "Not recommended" comes from GitHub itself, so removing the marker (topic,
 * archived state or description wording) unflags the repo on the next refresh.
 * There is intentionally no list of repo names here: a hardcoded name would
 * keep warning after the Collaboration Project has cleared it.
 */
export function isRepoNotRecommended(repo: CollabRepoFlags): boolean {
  const description = (repo.description ?? '').toLowerCase();
  const topics = Array.isArray(repo.topics) ? repo.topics : [];

  const hasFlagTopic = topics.some((topic) => {
    const normalized = topic.trim().toLowerCase();
    return (
      normalized === 'not-recommended' ||
      normalized === 'deprecated' ||
      normalized.endsWith('-not-recommended') ||
      normalized.endsWith('-deprecated')
    );
  });

  return (
    Boolean(repo.archived) ||
    description.includes('not recommended') ||
    description.includes('deprecated') ||
    description.includes('archived') ||
    hasFlagTopic
  );
}
