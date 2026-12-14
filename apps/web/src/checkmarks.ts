import type { Control } from "@forma/runtime";

export function checkmarks(nodes: Control[]): Control[] {
  return nodes.flatMap((node) =>
    node.children
      ? checkmarks(node.children)
      : node.kind === "checkbox" && node.scope?.list
        ? [node]
        : [],
  );
}
