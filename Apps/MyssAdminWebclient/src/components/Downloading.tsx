import { ProgressCircle } from "@bcgov/design-system-react-components";

/**
 * Shown inside a Download button while its download runs; React Aria's
 * Button announces a pending state through it.
 */
export default function Downloading() {
  return (
    <ProgressCircle isIndeterminate size="small" aria-label="Downloading" />
  );
}
