import { CaretRight, FolderOpen } from "@phosphor-icons/react";

import { LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import type { WikiCategory } from "@/lib/wiki-types";

type DirectoryBreadcrumbProps = {
  currentCategory: WikiCategory | null;
  currentPath: WikiCategory[];
  navigateToCategory: (categoryId: string | null) => void;
};

export function DirectoryBreadcrumb({ currentCategory, currentPath, navigateToCategory }: DirectoryBreadcrumbProps) {
  return (
    <nav className="wiki-directory-breadcrumb" aria-label="Đường dẫn thư mục">
      <button
        className={!currentCategory ? "is-current" : ""}
        type="button"
        onClick={() => navigateToCategory(null)}
        aria-current={!currentCategory ? "page" : undefined}
      >
        <FolderOpen className="wiki-directory-navigation-icon" size={18} weight="duotone" aria-hidden="true" />
        <span>{LUMIERE_ROOT_CATEGORY_LABEL}</span>
      </button>
      {currentPath.map((category, index) => {
        const isCurrent = index === currentPath.length - 1;
        return (
          <span className="wiki-directory-breadcrumb-segment" key={category.id}>
            <CaretRight size={15} weight="bold" aria-hidden="true" />
            <button
              className={isCurrent ? "is-current" : ""}
              type="button"
              onClick={() => navigateToCategory(category.id)}
              aria-current={isCurrent ? "page" : undefined}
            >
              <FolderOpen className="wiki-directory-navigation-icon" size={18} weight="duotone" aria-hidden="true" />
              <span>{category.label}</span>
            </button>
          </span>
        );
      })}
    </nav>
  );
}
