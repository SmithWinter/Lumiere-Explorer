import { LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";

export const LUMIERE_ROOT_CATEGORY_ID = "wiki-root";

export type FlowContextCategorySegment = {
  id: string;
  label: string;
};

export type FlowContextOption = {
  id: string;
  title: string;
  href: string;
  categoryPath: FlowContextCategorySegment[];
};

export type FlowContextTreeFlow = FlowContextOption & {
  kind: "flow";
};

export type FlowContextTreeNode = {
  kind: "category";
  id: string;
  label: string;
  children: FlowContextTreeNode[];
  flows: FlowContextTreeFlow[];
};

function normalizeQuery(value: string): string {
  return value.trim().toLocaleLowerCase("vi");
}

function withRootSegment(categoryPath: FlowContextCategorySegment[]): FlowContextCategorySegment[] {
  const firstSegment = categoryPath[0];

  if (firstSegment?.id === LUMIERE_ROOT_CATEGORY_ID) {
    return categoryPath;
  }

  return [
    { id: LUMIERE_ROOT_CATEGORY_ID, label: LUMIERE_ROOT_CATEGORY_LABEL },
    ...categoryPath,
  ];
}

function matchesQuery(option: FlowContextOption, normalizedQuery: string): boolean {
  if (!normalizedQuery) {
    return true;
  }

  return [option.title, ...option.categoryPath.map((segment) => segment.label)]
    .join(" ")
    .toLocaleLowerCase("vi")
    .includes(normalizedQuery);
}

function createCategoryNode(segment: FlowContextCategorySegment): FlowContextTreeNode {
  return {
    kind: "category",
    id: segment.id,
    label: segment.label,
    children: [],
    flows: [],
  };
}

export function buildFlowContextTree(
  options: FlowContextOption[],
  query = "",
): FlowContextTreeNode | null {
  const normalizedQuery = normalizeQuery(query);
  const matchingOptions = options.filter((option) => matchesQuery(option, normalizedQuery));

  if (matchingOptions.length === 0) {
    return null;
  }

  const root = createCategoryNode(withRootSegment(matchingOptions[0].categoryPath)[0]);

  matchingOptions.forEach((option) => {
    const categoryPath = withRootSegment(option.categoryPath);
    let currentNode = root;

    categoryPath.slice(1).forEach((segment) => {
      let childNode = currentNode.children.find((child) => child.id === segment.id);

      if (!childNode) {
        childNode = createCategoryNode(segment);
        currentNode.children.push(childNode);
      }

      currentNode = childNode;
    });

    currentNode.flows.push({ kind: "flow", ...option, categoryPath });
  });

  return root;
}
