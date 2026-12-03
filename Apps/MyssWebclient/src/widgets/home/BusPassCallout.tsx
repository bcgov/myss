import { Link } from "@bcgov/design-system-react-components";

import Callout from "@/components/Callout";
import { useFeature } from "@/hooks/useFeatures";
import { paths } from "@/routes/paths";
import styles from "./BusPassCallout.module.css";

const busPassProgramUrl =
    "https://www2.gov.bc.ca/gov/content/family-social-supports/income-assistance/on-assistance/bus-pass";

export default function BusPassCallout() {
    const v1 = useFeature("BusPass");
    const v2 = useFeature("BusPassV2");
    if (!v1 && !v2) return null;
    return (
        <section className={styles.band} aria-label="BC Bus Pass">
            <div className={styles.column}>
                <Callout title="Need a bus pass?" variant="lightBlue">
                    <div className={styles.content}>
                        <p>
                            Apply for a bus pass online. Learn more about the{" "}
                            <Link href={busPassProgramUrl}>bus pass program</Link>.
                        </p>
                        <Link href={paths.busPass} isButton buttonVariant="secondary">
                            Apply for a bus pass
                        </Link>
                    </div>
                </Callout>
            </div>
        </section>
    );
}
