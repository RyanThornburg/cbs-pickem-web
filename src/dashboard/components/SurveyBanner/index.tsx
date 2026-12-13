import { useState } from "react";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import {
  SURVEY,
  SURVEY_DISMISSED_KEY,
  shouldShowSurvey,
  type Survey,
} from "./survey";
import ui from "../../ui/ui.module.css";
import styles from "./SurveyBanner.module.css";

const readDismissed = () => {
  try {
    return localStorage.getItem(SURVEY_DISMISSED_KEY);
  } catch {
    return null;
  }
};

// A slim strip above the header linking to the pool survey (survey.ts).
// Closing it or opening the survey hides it for good on this browser.
export default function SurveyBanner({
  survey = SURVEY,
}: {
  survey?: Survey | null;
}) {
  const [show, setShow] = useState(() =>
    shouldShowSurvey(survey, readDismissed(), new Date())
  );
  if (!show || !survey) return null;

  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(SURVEY_DISMISSED_KEY, survey.id);
    } catch {
      // Private mode etc.: it just comes back next visit.
    }
  };

  return (
    <aside aria-label="Pool survey" className={styles.banner}>
      <p className={styles.text}>
        <strong className={styles.lead}>Quick survey</strong>
        <span className={styles.long}>
          : prizes, the entry fee and the site. Takes about 2 minutes.
        </span>
        <span className={styles.short}> · 2 min</span>
      </p>
      <a
        href={survey.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={dismiss}
        className={styles.link}
      >
        Take it
        <Icon name="OpenInNew" size="inherit" className={styles.linkIcon} />
        <span className={ui.visuallyHidden}> (opens in a new tab)</span>
      </a>
      <IconButton
        aria-label="Dismiss the survey"
        onClick={dismiss}
        className={styles.dismiss}
      >
        <Icon name="Close" size="small" />
      </IconButton>
    </aside>
  );
}
