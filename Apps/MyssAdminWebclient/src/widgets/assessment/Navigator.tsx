import { Button } from "@bcgov/design-system-react-components";

import styles from "./Navigator.module.css";
import { SECTION_STATUS_LABELS } from "./labels";
import type { WorkspaceSection } from "@/hooks/useAssessment";

/** What the bottom pane shows: the Overview, or one section by id. */
export type WorkspaceView =
  { kind: "overview" } | { kind: "section"; id: string };

/**
 * Overview, then each section numbered, with its status as text. Collapsed,
 * only the button to expand it remains.
 */
export default function Navigator({
  sections,
  view,
  onSelect,
  isCollapsed,
  onCollapsedChange,
}: Readonly<{
  sections: WorkspaceSection[];
  view: WorkspaceView;
  onSelect: (view: WorkspaceView) => void;
  isCollapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}>) {
  const toggle = (
    <Button
      variant="tertiary"
      size="small"
      aria-expanded={!isCollapsed}
      // Only while the list is there to control.
      aria-controls={isCollapsed ? undefined : "assessment-navigator-list"}
      onPress={() => onCollapsedChange(!isCollapsed)}
    >
      {isCollapsed ? "Show navigator" : "Hide navigator"}
    </Button>
  );

  // One tree for both states, so the toggle stays mounted and keeps focus.
  return (
    <nav
      aria-label="Navigator"
      className={isCollapsed ? styles.collapsed : styles.host}
    >
      <div className={styles.header}>
        {!isCollapsed && <h2 className={styles.title}>Navigator</h2>}
        {toggle}
      </div>
      {!isCollapsed && (
        <ul id="assessment-navigator-list" className={styles.list}>
          <li>
            <button
              type="button"
              className={styles.entry}
              aria-current={view.kind === "overview" ? "page" : undefined}
              onClick={() => onSelect({ kind: "overview" })}
            >
              <span className={styles.name}>Overview</span>
            </button>
          </li>
          {sections.map((section, index) => (
            <li key={section.id}>
              <button
                type="button"
                className={styles.entry}
                aria-current={
                  view.kind === "section" && view.id === section.id
                    ? "page"
                    : undefined
                }
                onClick={() => onSelect({ kind: "section", id: section.id })}
              >
                <span className={styles.name}>
                  {index + 1}. {section.title}
                </span>
                <span className={styles.status}>
                  {SECTION_STATUS_LABELS[section.status]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
