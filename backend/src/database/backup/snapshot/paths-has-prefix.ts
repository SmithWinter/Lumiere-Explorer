
export function pathsHasPrefix(paths: Set<string>, prefix: string) {
  return [...paths].some((value) => value.startsWith(prefix));
}
