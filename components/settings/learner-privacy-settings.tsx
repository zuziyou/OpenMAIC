'use client';

import { useEffect, useState } from 'react';
import { Pencil, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/lib/hooks/use-i18n';
import type { IcebreakerState } from '@/lib/icebreaker/types';

type Profile = Pick<IcebreakerState, 'goal' | 'interestDomain' | 'nickname'>;

export function LearnerPrivacySettings() {
  const { t } = useI18n();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const label = (name: string) => t(`settings.learnerPrivacy.${name}`);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/icebreaker', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('profile read failed');
        const values: Profile = await response.json();
        if (!controller.signal.aborted) setProfile(values);
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [loadAttempt]);

  async function saveGoal(goal: string | null) {
    if (saving) return;
    setSaving(true);
    setSaveError(false);
    try {
      const response = await fetch('/api/icebreaker', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal }),
      });
      if (!response.ok) throw new Error('profile write failed');
      const saved: Pick<Profile, 'goal'> = await response.json();
      setProfile((previous) => previous && { ...previous, goal: saved.goal });
      setEditing(false);
      setDraft('');
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  if (loadError)
    return (
      <div role="alert" className="flex items-center gap-3 text-sm text-muted-foreground">
        {label('loadError')}
        <Button
          variant="outline"
          onClick={() => {
            setLoadError(false);
            setLoadAttempt((value) => value + 1);
          }}
        >
          {t('common.retry')}
        </Button>
      </div>
    );
  if (!profile)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('common.loading')}
      </p>
    );

  return (
    <section
      aria-labelledby="learner-about-you"
      className="max-w-2xl rounded-2xl border bg-card p-4 text-card-foreground sm:p-6"
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-xl bg-accent text-accent-foreground">
          <UserRound className="size-4" aria-hidden="true" />
        </span>
        <h3 id="learner-about-you" className="font-semibold">
          {label('about')}
        </h3>
      </div>
      <div className="border-y py-4">
        <p className="mb-2 text-sm font-medium">{label('goal')}</p>
        {editing ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveGoal(draft.trim() || null);
            }}
          >
            <Input
              autoFocus
              maxLength={300}
              value={draft}
              aria-label={label('goal')}
              onChange={(event) => setDraft(event.target.value)}
              disabled={saving}
            />
            <div className="mt-2 flex gap-2">
              <Button type="submit" size="sm" disabled={saving}>
                {label('save')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  setSaveError(false);
                }}
              >
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <p aria-live="polite" className="text-sm break-words">
              {profile.goal || label('unset')}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setDraft(profile.goal ?? '');
                  setEditing(true);
                  setSaveError(false);
                }}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                {label('edit')}
              </Button>
              {profile.goal && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => void saveGoal(null)}
                >
                  {label('forget')}
                </Button>
              )}
            </div>
          </>
        )}
        {saveError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {label('saveError')}
          </p>
        )}
      </div>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        {[
          [label('interest'), profile.interestDomain],
          [label('nickname'), profile.nickname],
        ].map(([key, value]) => (
          <div key={key}>
            <dt className="text-xs text-muted-foreground">{key}</dt>
            <dd className="mt-1 text-sm break-words">{value || label('unset')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
