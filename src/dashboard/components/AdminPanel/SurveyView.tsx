import { FormEvent, ReactNode, useEffect, useState } from "react";
import { AdminUnauthorizedError } from "../../data/GetAdminStatus";
import { GetSurveyConfig, SaveSurveyConfig } from "../../data/GetSurvey";
import { SurveyConfig } from "../../types";
import { Button } from "../../ui/Button";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { formatUpdated } from "../../utils/updatedTime";
import LoadError from "../shared/LoadError";
import { SurveyStrip } from "../SurveyBanner";
import TabIntro from "../TabIntro";
import TabSkeleton from "../TabSkeleton";
import { AdminActions, LogoutButton } from "./AdminControls";
import { TextField } from "./FormFields";
import {
  draftFromConfig,
  draftToInput,
  endWarning,
  localZoneName,
  sameAsSaved,
  SurveyDraft,
  surveyStatus,
  surveyStatusText,
  urlProblem,
} from "./surveyUtils";
import styles from "./SurveyView.module.css";

// Admin › Survey: the link the site-wide survey banner opens, whether it
// shows, and when it stops on its own. Saved by the Worker in its own
// namespace; the banner reads it on every page load.

export default function SurveyView({ viewSwitch }: { viewSwitch: ReactNode }) {
  // undefined while loading; null once loaded with nothing saved yet.
  const [config, setConfig] = useState<SurveyConfig | null | undefined>();
  const [draft, setDraft] = useState<SurveyDraft>(() => draftFromConfig(null));
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    GetSurveyConfig().then(
      (data) => {
        if (cancelled) return;
        setConfig(data);
        setDraft(draftFromConfig(data));
        setError(null);
      },
      (err: Error) => !cancelled && setError(err)
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const now = new Date();
  const problem = urlProblem(draft);
  const warning = endWarning(draft, now);
  const unchanged = config !== undefined && sameAsSaved(draft, config);
  const linkChanged =
    !!config?.url && draft.url.trim() !== "" && draft.url.trim() !== config.url;

  const update = (patch: Partial<SurveyDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setJustSaved(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (problem || unchanged) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await SaveSurveyConfig(draftToInput(draft));
      setConfig(saved);
      setDraft(draftFromConfig(saved));
      setJustSaved(true);
    } catch (err) {
      if (err instanceof AdminUnauthorizedError) setError(err);
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const unauthorized = error instanceof AdminUnauthorizedError;
  const status = config === undefined ? null : surveyStatus(config, now);
  const previewUrl = problem ? null : draft.url.trim();

  return (
    <>
      <TabIntro
        title="Admin"
        meta={
          config?.updated_at
            ? `Survey · saved ${formatUpdated(config.updated_at)}`
            : "Survey"
        }
        actions={
          <AdminActions>
            {viewSwitch}
            <LogoutButton />
          </AdminActions>
        }
      />
      <div className={styles.page}>
        {unauthorized ? (
          <LoadError
            title="Your admin session has expired or you're not signed in."
            detail="Sign in again to see or change the survey."
            actions={
              <Button variant="outlined" size="small" href="/admin?view=survey">
                Sign in
              </Button>
            }
          />
        ) : error && config === undefined ? (
          <LoadError
            title="Can't load the survey settings"
            detail={error.message}
            onRetry={() => setAttempt((n) => n + 1)}
          />
        ) : null}

        {config === undefined && !error && (
          <TabSkeleton shape="rows" label="Loading the survey settings" />
        )}

        {config !== undefined && !unauthorized && (
          <>
            <p
              className={[
                styles.status,
                status?.kind === "on" && styles.statusOn,
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {status && surveyStatusText(status)}
            </p>

            <form
              onSubmit={submit}
              aria-label="Survey banner"
              className={styles.form}
            >
              <TextField
                id="survey-url"
                label="Survey link"
                type="url"
                value={draft.url}
                onChange={(url) => update({ url })}
                placeholder="https://forms.gle/…"
                error={problem !== null && draft.url.trim() !== ""}
                helperText={
                  problem && draft.url.trim() !== ""
                    ? problem
                    : linkChanged
                      ? "A new link shows the banner again to everyone, including people who closed the last one."
                      : "Closing the banner or opening the survey hides it for that person until the link changes."
                }
                inputProps={{ maxLength: 500 }}
                className={styles.urlField}
              />

              <div className={styles.row}>
                <span aria-hidden className={styles.rowLabel}>
                  Banner
                </span>
                <SegmentedControl
                  value={draft.enabled ? "on" : "off"}
                  onChange={(v) => update({ enabled: v === "on" })}
                  label="Show the survey banner"
                  segments={[
                    { value: "off", children: "Off" },
                    { value: "on", children: "On" },
                  ]}
                />
              </div>

              {draft.enabled && (
                <TextField
                  id="survey-ends"
                  label={`Turn off at (${localZoneName()})`}
                  type="datetime-local"
                  value={draft.endsLocal}
                  onChange={(endsLocal) => update({ endsLocal })}
                  shrink
                  helperText={
                    warning ??
                    "Optional. Leave it empty to keep the banner up until you turn it off."
                  }
                  error={warning !== null}
                  className={styles.endField}
                />
              )}

              <div className={styles.buttons}>
                <Button
                  type="submit"
                  // Outlined until there's something to save: the theme's
                  // disabled contained button is dark text on a dark fill.
                  variant={unchanged || problem ? "outlined" : "contained"}
                  size="small"
                  disabled={saving || unchanged || problem !== null}
                >
                  {saving ? "Saving…" : "Save"}
                </Button>
                {!unchanged && (
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={saving}
                    onClick={() => {
                      setDraft(draftFromConfig(config));
                      setSaveError(null);
                    }}
                  >
                    Undo changes
                  </Button>
                )}
                <span role="status" className={styles.saved}>
                  {justSaved && unchanged ? "Saved" : ""}
                </span>
              </div>
              {problem && draft.url.trim() === "" && draft.enabled && (
                <p className={styles.hint}>{problem} to turn it on.</p>
              )}
              {saveError && (
                <p role="alert" className={styles.saveError}>
                  Couldn't save: {saveError}. Nothing changed; try again.
                </p>
              )}
            </form>

            {previewUrl && (
              <section
                aria-labelledby="survey-preview"
                className={styles.preview}
              >
                <h3 id="survey-preview" className={styles.previewTitle}>
                  Preview
                </h3>
                <SurveyStrip url={previewUrl} />
                <p className={styles.hint}>
                  Sits above the header on every tab but this one. Phones show
                  “Quick survey · 2 min”.
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}
