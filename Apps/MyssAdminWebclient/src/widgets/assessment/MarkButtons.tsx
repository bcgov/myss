import { ToggleButton } from "@bcgov/design-system-react-components";

import toggles from "./toggles.module.css";
import styles from "./MarkButtons.module.css";
import { MARK_LABELS, MARKS } from "./labels";
import type { AnswerMark } from "@/hooks/useAssessment";

/**
 * The three marks of one answer, as toggle buttons in a group named after
 * the question, so a screen reader says which question each belongs to.
 * The pressed one is the mark shown; pressing it again clears it.
 */
export default function MarkButtons({
  question,
  mark,
  isDisabled,
  onChoose,
}: Readonly<{
  question: string;
  mark: AnswerMark | null;
  isDisabled: boolean;
  onChoose: (mark: AnswerMark) => void;
}>) {
  return (
    <div
      role="group"
      aria-label={`Mark ${question}`}
      className={`${styles.group} ${toggles.toggles}`}
    >
      {MARKS.map((value) => (
        <ToggleButton
          key={value}
          size="small"
          isSelected={mark === value}
          isDisabled={isDisabled}
          onChange={() => onChoose(value)}
        >
          {mark === value && (
            <span aria-hidden="true" className={styles.tick}>
              ✓
            </span>
          )}
          {MARK_LABELS[value]}
        </ToggleButton>
      ))}
    </div>
  );
}
