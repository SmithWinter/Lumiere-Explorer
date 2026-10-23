export function scrollTerminalToLatest(node: HTMLDivElement, behavior: ScrollBehavior = "auto") {
  node.scrollTo({ top: node.scrollHeight, behavior });
}
