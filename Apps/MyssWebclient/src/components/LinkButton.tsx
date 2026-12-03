import { Link, type LinkProps } from "react-router";

import styles from "./LinkButton.module.css";

/**
 * A route link drawn as the design system's link button (Button with
 * variant="link"): underlined link text, button height, no side padding.
 *
 * Not the design system's own Link or Button: going to another page is a
 * link, not a button, and the design system's Link leaves the page with a
 * full load, as this app gives react-aria no router.
 */
export default function LinkButton({
  className,
  ...props
}: Readonly<LinkProps>) {
  return (
    <Link
      {...props}
      className={
        className ? `${styles.linkButton} ${className}` : styles.linkButton
      }
    />
  );
}
