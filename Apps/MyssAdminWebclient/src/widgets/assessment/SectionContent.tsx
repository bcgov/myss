import AnswerItem from "./AnswerItem";
import styles from "./SectionContent.module.css";
import { SECTION_STATUS_LABELS } from "./labels";
import type { useMarking } from "./useMarking";
import type { WorkspaceSection } from "@/hooks/useAssessment";

/** One section: its questions in form order, each with its mark. */
export default function SectionContent({
  section,
  number,
  canMark,
  earlierSubmission,
  marking,
}: Readonly<{
  section: WorkspaceSection;
  /** The section's number in the navigator. */
  number: number;
  canMark: boolean;
  /** True on an earlier submission, which is read-only. */
  earlierSubmission: boolean;
  marking: ReturnType<typeof useMarking>;
}>) {
  return (
    <section aria-labelledby="assessment-section-heading">
      <h2 id="assessment-section-heading" className={styles.heading}>
        {number}. {section.title}
      </h2>
      <p className={styles.status}>
        Status: {SECTION_STATUS_LABELS[section.status]}
        {earlierSubmission && " · Earlier submission, read-only"}
      </p>
      <ul className={styles.list}>
        {section.items.map((item) => (
          <AnswerItem
            key={item.key}
            item={item}
            shown={marking.shownMark(item.key, item.mark)}
            feedback={marking.feedback(item.key)}
            canMark={canMark}
            onChoose={(mark) => marking.choose(item.key, item.mark, mark)}
          />
        ))}
      </ul>
    </section>
  );
}
