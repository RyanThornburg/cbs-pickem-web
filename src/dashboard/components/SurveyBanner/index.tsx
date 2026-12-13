import { useEffect, useState } from "react";
import { GetActiveSurvey } from "../../data/GetSurvey";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import ui from "../../ui/ui.module.css";
import {
  parseCachedSurvey,
  shouldShowSurvey,
  SURVEY_CACHE_KEY,
  SURVEY_DISMISSED_KEY,
} from "./survey";
import styles from "./SurveyBanner.module.css";

// localStorage keeps the last survey between visits; sessionStorage keeps a
// dismissal for this visit only (until the tab closes).
const store = (area: () => Storage) => ({
  get: (key: string) => {
    try {
      return area().getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string | null) => {
    try {
      if (value === null) area().removeItem(key);
      else area().setItem(key, value);
    } catch {
      // Private mode etc.: it just isn't remembered.
    }
  },
});
const saved = store(() => localStorage);
const thisVisit = store(() => sessionStorage);

// The strip itself. Admin › Survey shows it as a preview, without
// `onDismiss`, so its close button does nothing there.
export function SurveyStrip({
  url,
  onTake,
  onDismiss,
}: {
  url: string;
  onTake?: () => void;
  onDismiss?: () => void;
}) {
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
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onTake}
        className={styles.link}
      >
        Take it
        <Icon name="OpenInNew" size="inherit" className={styles.linkIcon} />
        <span className={ui.visuallyHidden}> (opens in a new tab)</span>
      </a>
      <IconButton
        aria-label="Dismiss the survey"
        onClick={onDismiss}
        className={styles.dismiss}
      >
        <Icon name="Close" size="small" />
      </IconButton>
    </aside>
  );
}

// A slim strip above the header linking to the survey set on Admin ›
// Survey. Closing it or opening the survey hides it for the rest of this
// visit; it shows again on the next one.
export default function SurveyBanner() {
  const [survey, setSurvey] = useState(() =>
    parseCachedSurvey(saved.get(SURVEY_CACHE_KEY))
  );
  const [dismissedId, setDismissedId] = useState(() =>
    thisVisit.get(SURVEY_DISMISSED_KEY)
  );

  useEffect(() => {
    // Dismissals used to last for good, in localStorage; drop the old one.
    saved.set(SURVEY_DISMISSED_KEY, null);
    let cancelled = false;
    GetActiveSurvey().then(
      (latest) => {
        if (cancelled) return;
        setSurvey(latest);
        saved.set(SURVEY_CACHE_KEY, latest ? JSON.stringify(latest) : null);
      },
      // Can't reach it: keep whatever the cache said.
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!survey || !shouldShowSurvey(survey, dismissedId, new Date())) {
    return null;
  }

  const dismiss = () => {
    setDismissedId(survey.id);
    thisVisit.set(SURVEY_DISMISSED_KEY, survey.id);
  };

  return <SurveyStrip url={survey.url} onTake={dismiss} onDismiss={dismiss} />;
}
