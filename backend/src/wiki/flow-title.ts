export const MAX_FLOW_TITLE_LENGTH = 120;

export function normalizeFlowTitle(title: string) {
  return title.trim().toLocaleLowerCase("vi");
}

function titleWithSuffix(baseTitle: string, suffix: number) {
  const suffixText = ` ${suffix}`;
  const baseLength = Math.max(0, MAX_FLOW_TITLE_LENGTH - suffixText.length);
  return `${baseTitle.slice(0, baseLength).trimEnd()}${suffixText}`;
}

/**
 * Allocates the first available numbered title and records it in the shared
 * normalized-name set so subsequent clones in the same operation cannot reuse it.
 */
export function allocateNextFlowTitle(title: string, usedTitleKeys: Set<string>) {
  const baseTitle = title.trim();
  const baseKey = normalizeFlowTitle(baseTitle);
  if (baseTitle.length <= MAX_FLOW_TITLE_LENGTH && !usedTitleKeys.has(baseKey)) {
    usedTitleKeys.add(baseKey);
    return baseTitle;
  }

  let suffix = 2;
  while (true) {
    const candidate = titleWithSuffix(baseTitle, suffix);
    const candidateKey = normalizeFlowTitle(candidate);
    if (!usedTitleKeys.has(candidateKey)) {
      usedTitleKeys.add(candidateKey);
      return candidate;
    }
    suffix += 1;
  }
}
