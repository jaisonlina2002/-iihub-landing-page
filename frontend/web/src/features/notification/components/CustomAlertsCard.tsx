'use client';

import { Bell, History, Mail, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import {
  createAlert,
  deleteAlert,
  listAlerts,
  lookupPlaces,
  parseAlert,
  updateAlert,
  type Alert,
  type AlertList,
  type ParsedAlert,
  type Place,
  type PlaceKind,
} from '@/features/notification/api/alerts';
import { getErrorMessage } from '@/shared/api-client/client';
import {
  MAX_ITEMS,
  POST_TYPE_OPTIONS,
  ROLE_OPTIONS,
  STATE_OPTIONS,
  defaultName,
  describeAlert,
  draftFromAlert,
  draftFromConditions,
  emptyDraft,
  hasConditions,
  titleCase,
  toConditions,
  type Draft,
  type PickedPlace,
} from '@/features/notification/custom-alerts/alerts';
import { openAlertsModal } from '@/features/notification/custom-alerts/modal';
import { formatDate } from '@/shared/utils/preferences';
import { SkeletonRegion } from '@/shared/ui/Skeleton';

const BUTTON =
  'inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY = `${BUTTON} bg-primary text-white hover:bg-primary-hover`;
const QUIET = `${BUTTON} border border-line-strong bg-white text-[#2b3a55] hover:bg-[#f4f7ff]`;
const INPUT =
  'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-primary focus:ring-4 focus:ring-primary/15';

function Switch({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${checked ? 'bg-primary' : 'bg-slate-300'}`}
    >
      <span aria-hidden="true" className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

function Chip({ children, onRemove, remove }: { children: ReactNode; onRemove: () => void; remove: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#eef2ff] py-1 pl-3 pr-1.5 text-[13px] font-semibold text-primary">
      {children}
      <button type="button" aria-label={remove} onClick={onRemove} className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[#dfe3ff]">
        <X className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
      </button>
    </span>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{label}</p>
      {children}
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

/** Type a word, press Enter or Add; it becomes a chip. */
function ChipInput({ label, values, onChange, placeholder, hint, format = (v) => v.trim().toLowerCase() }: { label: string; values: string[]; onChange: (next: string[]) => void; placeholder: string; hint?: string; format?: (value: string) => string }) {
  const [text, setText] = useState('');
  const add = () => {
    const value = format(text).replace(/^#/, '');
    if (!value || values.includes(value) || values.length >= MAX_ITEMS) return;
    onChange([...values, value]);
    setText('');
  };
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <input
          aria-label={label}
          value={text}
          maxLength={40}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
          className={INPUT}
        />
        <button type="button" onClick={add} disabled={!text.trim()} className={QUIET}>
          Add
        </button>
      </div>
      {values.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {values.map((v) => (
            <Chip key={v} remove={`Remove ${v}`} onRemove={() => onChange(values.filter((x) => x !== v))}>
              {v}
            </Chip>
          ))}
        </div>
      ) : null}
    </Field>
  );
}

/** Search approved colleges or organisations by name and pick several. */
function PlacePicker({ kind, label, picked, onChange, placeholder, extra }: { kind: PlaceKind; label: string; picked: PickedPlace[]; onChange: (next: PickedPlace[]) => void; placeholder: string; extra?: ReactNode }) {
  const [q, setQ] = useState('');
  const [options, setOptions] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setOptions([]);
      return;
    }
    const mine = ++seq.current;
    setBusy(true);
    const timer = setTimeout(() => {
      lookupPlaces(kind, text)
        .then((found) => {
          if (mine === seq.current) setOptions(found);
        })
        .catch(() => {
          if (mine === seq.current) setOptions([]);
        })
        .finally(() => {
          if (mine === seq.current) setBusy(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [q, kind]);

  const choose = (place: Place) => {
    if (picked.some((p) => p.id === place.id) || picked.length >= MAX_ITEMS) return;
    onChange([...picked, { id: place.id, name: place.name }]);
    setQ('');
    setOptions([]);
  };

  return (
    <Field label={label}>
      {extra}
      <input aria-label={label} value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} className={INPUT} autoComplete="off" />
      {busy ? <p className="mt-1 text-xs text-slate-500">Searching...</p> : null}
      {options.length ? (
        <ul role="listbox" aria-label={`${label} results`} className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          {options.map((o) => (
            <li key={o.id} role="option" aria-selected={false}>
              <button type="button" onClick={() => choose(o)} className="block w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-slate-50">
                <span className="font-semibold text-slate-900">{o.name}</span>
                {o.city ? <span className="ml-2 text-xs text-slate-500">{o.city}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : q.trim().length >= 2 && !busy ? (
        <p className="mt-1 text-xs text-slate-500">No match. Only approved pages can be picked.</p>
      ) : null}
      {picked.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {picked.map((p) => (
            <Chip key={p.id} remove={`Remove ${p.name}`} onRemove={() => onChange(picked.filter((x) => x.id !== p.id))}>
              {p.name}
            </Chip>
          ))}
        </div>
      ) : null}
    </Field>
  );
}

function Pills({ label, options, selected, onChange }: { label: string; options: ReadonlyArray<{ id: string; label: string }>; selected: string[]; onChange: (next: string[]) => void }) {
  return (
    <Field label={label}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = selected.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? selected.filter((x) => x !== o.id) : [...selected, o.id])}
              className={`min-h-[34px] cursor-pointer rounded-full border px-3 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on ? 'border-primary bg-primary text-white' : 'border-line-strong bg-white text-[#2b3a55] hover:bg-[#f4f7ff]'}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

function CheckLine({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode }) {
  return (
    <label className="mb-2 flex cursor-pointer items-center gap-2 text-sm text-slate-800">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 cursor-pointer accent-primary" />
      {children}
    </label>
  );
}

const EXAMPLES = 'For example: Data Analyst jobs around Trichy, or hackathons in Tamil Nadu';

/**
 * The alert editor. A new alert starts with a sentence in the person's own words; we read it,
 * show what we understood (and what we could not use), and they correct anything before saving.
 * Choosing the options directly is always possible too.
 */
function AlertEditor({
  initial,
  isNew,
  emailBlocked,
  saving,
  error,
  onSave,
  onCancel,
}: {
  initial: Draft;
  isNew: boolean;
  emailBlocked: boolean;
  saving: boolean;
  error: string | null;
  onSave: (draft: Draft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [stage, setStage] = useState<'write' | 'review'>(isNew ? 'write' : 'review');
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [notes, setNotes] = useState<ParsedAlert['ignored']>([]);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const read = async () => {
    setReading(true);
    setReadError(null);
    try {
      const parsed = await parseAlert(draft.text);
      setNotes(parsed.ignored);
      setDraft((d) => draftFromConditions(parsed.conditions, undefined, { name: d.name || parsed.suggestedName, text: d.text, email: d.email }));
      setStage('review');
    } catch (cause) {
      setReadError(getErrorMessage(cause));
    } finally {
      setReading(false);
    }
  };

  const wrap = 'space-y-4 rounded-2xl border border-line-strong bg-[#f8faff] p-4 sm:p-5';

  if (stage === 'write') {
    return (
      <form
        aria-label="Create an alert"
        onSubmit={(e) => {
          e.preventDefault();
          void read();
        }}
        className={wrap}
      >
        <Field label="Describe what you want to hear about" hint={EXAMPLES}>
          <textarea
            aria-label="Describe your alert"
            value={draft.text}
            maxLength={300}
            rows={3}
            onChange={(e) => set({ text: e.target.value })}
            placeholder="Data Analyst jobs around Trichy"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-primary focus:ring-4 focus:ring-primary/15 sm:text-sm"
          />
        </Field>
        <p className="text-xs leading-5 text-slate-500">
          We read your sentence into a few simple conditions and show them to you first. Nothing is saved until you press Save. Alerts only look at posts published after you save.
        </p>
        {readError ? (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {readError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={reading || !draft.text.trim()} className={PRIMARY}>
            {reading ? 'Reading...' : 'Preview'}
          </button>
          <button type="button" className={QUIET} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="min-h-[40px] cursor-pointer px-2 text-sm font-semibold text-primary hover:underline"
            onClick={() => {
              setNotes([]);
              setStage('review');
            }}
          >
            Choose the options myself
          </button>
        </div>
      </form>
    );
  }

  const addState = (state: string) => {
    if (!state || draft.placeStates.includes(state) || draft.placeStates.length >= MAX_ITEMS) return;
    set({ placeStates: [...draft.placeStates, state] });
  };

  return (
    <form
      aria-label={isNew ? 'Review your alert' : 'Edit alert'}
      onSubmit={(e) => {
        e.preventDefault();
        onSave(draft);
      }}
      className={wrap}
    >
      {draft.text.trim() ? (
        <div className="rounded-xl bg-white p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">You wrote</p>
          <p className="mt-1 break-words text-slate-900">&ldquo;{draft.text.trim()}&rdquo;</p>
          <button type="button" className="mt-1 cursor-pointer text-[13px] font-semibold text-primary hover:underline" onClick={() => setStage('write')}>
            Change my sentence
          </button>
        </div>
      ) : null}

      <div aria-label="What we understood" className="rounded-xl bg-white p-3 text-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">We will tell you about</p>
        <p className="mt-1 text-ink">{hasConditions(toConditions(draft)) ? describeAlert(toConditions(draft), { school: {}, org: {} }) : 'Nothing yet. Choose at least one condition below.'}</p>
      </div>

      {notes.length ? (
        <ul aria-label="What we could not use" className="space-y-1.5">
          {notes.map((note, i) => (
            <li
              key={i}
              role={note.level === 'unsupported' ? 'alert' : undefined}
              className={`rounded-lg px-3 py-2 text-[13px] leading-5 ${note.level === 'unsupported' ? 'border border-amber-300 bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-700'}`}
            >
              <span className="font-semibold">&ldquo;{note.text}&rdquo;</span> {note.reason}
            </li>
          ))}
        </ul>
      ) : null}

      <Pills label="Kind of post" options={POST_TYPE_OPTIONS} selected={draft.postTypes} onChange={(postTypes) => set({ postTypes })} />

      <ChipInput
        label="In the city"
        values={draft.placeCities}
        onChange={(placeCities) => set({ placeCities })}
        placeholder="A city, for example Trichy"
        format={(v) => v.split(',')[0]!.trim().toLowerCase()}
        hint="Where the post says it is, for example its location or venue."
      />
      <Field label="In the state">
        <select
          aria-label="Add a state"
          value=""
          onChange={(e) => addState(e.target.value)}
          className={INPUT}
        >
          <option value="">Add a state...</option>
          {STATE_OPTIONS.filter((s) => !draft.placeStates.includes(s)).map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </select>
        {draft.placeStates.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {draft.placeStates.map((s) => (
              <Chip key={s} remove={`Remove ${titleCase(s)}`} onRemove={() => set({ placeStates: draft.placeStates.filter((x) => x !== s) })}>
                {titleCase(s)}
              </Chip>
            ))}
          </div>
        ) : null}
      </Field>

      <ChipInput label="Mentions all of these words" values={draft.keywordsAll} onChange={(keywordsAll) => set({ keywordsAll })} placeholder="One word, for example python" hint="Every word must appear in the title or the start of the post." />
      <ChipInput label="Mentions any of these words" values={draft.keywords} onChange={(keywords) => set({ keywords })} placeholder="One word, for example solar" hint="At least one must appear." />
      <ChipInput label="Has the tag" values={draft.tags} onChange={(tags) => set({ tags })} placeholder="A tag, for example iot" />
      <CheckLine checked={draft.following} onChange={(following) => set({ following })}>
        Only organisations I follow
      </CheckLine>

      <details className="rounded-xl border border-[#e0e7fb] bg-white p-3">
        <summary className="cursor-pointer text-sm font-semibold text-ink">More options: who wrote the post</summary>
        <div className="mt-3 space-y-4">
          <PlacePicker
            kind="school"
            label="Studied at"
            picked={draft.schools}
            onChange={(schools) => set({ schools })}
            placeholder="Search a college or school"
            extra={<CheckLine checked={draft.schoolMe} onChange={(schoolMe) => set({ schoolMe })}>My school</CheckLine>}
          />
          <PlacePicker kind="org" label="Works at" picked={draft.orgs} onChange={(orgs) => set({ orgs })} placeholder="Search an organisation" />
          <ChipInput label="Lives in" values={draft.cities} onChange={(cities) => set({ cities })} placeholder="A city, for example Chennai" format={(v) => v.split(',')[0]!.trim().toLowerCase()} hint="The author's own city, from a public profile." />
          <CheckLine checked={draft.cityMe} onChange={(cityMe) => set({ cityMe })}>
            My city
          </CheckLine>
          <Pills label="Is a" options={ROLE_OPTIONS} selected={draft.roles} onChange={(roles) => set({ roles })} />
          <ChipInput label="Has skills" values={draft.skills} onChange={(skills) => set({ skills })} placeholder="A skill, for example python" />
        </div>
      </details>

      <Field label="Name (optional)">
        <input aria-label="Alert name" value={draft.name} maxLength={60} placeholder="For example: Jobs in Trichy" onChange={(e) => set({ name: e.target.value })} className={INPUT} />
      </Field>

      <fieldset className="rounded-xl bg-white p-3 text-sm text-slate-700">
        <legend className="px-1 text-[13px] font-semibold text-slate-700">How do you want to hear?</legend>
        <p className="mt-1.5 flex items-start gap-2">
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            <span className="font-semibold text-slate-900">Every match is kept in this window for 60 days.</span>
            <span className="block text-xs text-slate-500">It also appears in your notifications, unless you switch those off in the notification settings.</span>
          </span>
        </p>
        <label className={`mt-3 flex items-start gap-2 ${emailBlocked && !initial.email ? 'opacity-50' : 'cursor-pointer'}`}>
          <input
            type="checkbox"
            checked={draft.email}
            disabled={emailBlocked && !initial.email}
            onChange={(e) => set({ email: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          <span>
            Also email me these matches in my daily digest
            <span className="block text-xs text-slate-500">
              {emailBlocked && !initial.email
                ? 'You already have the most email alerts allowed. Turn one off first.'
                : 'Optional. The digest lists your 10 newest matches a day, at the hour you chose in the notification settings.'}
            </span>
          </span>
        </label>
      </fieldset>

      <p className="text-xs leading-5 text-slate-500">
        Alerts look at what a post says and where it is. When you pick conditions about the author, only authors with a public profile who allow it can match. They apply to posts published after you save.
      </p>

      {error ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className={PRIMARY}>
          {saving ? 'Saving...' : 'Save alert'}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className={QUIET}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * Custom alerts: the person describes what they want in their own words (we read it into simple
 * conditions they can correct), up to 5 alerts, any of which can also come by email. Each alert
 * shows how many posts it matched and when it last did; the matching posts are on /alerts.
 */
export default function CustomAlertsCard({ onViewMatches }: { onViewMatches?: (ruleId?: string) => void } = {}) {
  const viewMatches = onViewMatches ?? ((ruleId?: string) => openAlertsModal({ tab: 'matches', ruleId }));
  const [data, setData] = useState<AlertList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<'new' | string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(
    () =>
      listAlerts()
        .then((next) => {
          setData(next);
          setLoadError(null);
        })
        .catch(() => setLoadError('Your alerts could not be loaded.')),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) {
    return loadError ? (
      <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
        {loadError}
      </p>
    ) : (
      <SkeletonRegion label="Loading your alerts…" testId="settings-card-skeleton" className="py-1">
        <div className="space-y-3">
          {[0, 1].map((index) => (
            <div key={index} className="flex h-14 items-center justify-between gap-3 rounded-lg bg-primary-soft px-4">
              <div className="h-3.5 w-2/5 rounded bg-white" />
              <div className="h-6 w-11 rounded-full bg-white" />
            </div>
          ))}
        </div>
      </SkeletonRegion>
    );
  }

  const emailCount = data.items.filter((a) => a.email).length;
  const full = data.items.length >= data.limits.alerts;
  // Alerts made before the limit fell to 5 keep working; the person just cannot add one until under it.
  const overLimit = data.items.length > data.limits.alerts;
  const emailFull = emailCount >= data.limits.email;

  const save = async (draft: Draft) => {
    const conditions = toConditions(draft);
    if (!hasConditions(conditions)) {
      setFormError('Choose at least one condition for the alert.');
      return;
    }
    const name = draft.name.trim() || defaultName(conditions, data.labels);
    const flags = { bell: true, email: draft.email };
    const originalQuery = draft.text.trim();
    setSaving(true);
    setFormError(null);
    try {
      if (editing === 'new') await createAlert({ name, conditions, ...flags, ...(originalQuery ? { originalQuery } : {}) });
      else if (editing) await updateAlert(editing, { name, conditions, ...flags, originalQuery });
      setEditing(null);
      await load();
    } catch (cause) {
      setFormError(getErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  const patch = async (alert: Alert, change: { enabled?: boolean }) => {
    setRowError(null);
    try {
      await updateAlert(alert.id, change);
      await load();
    } catch (cause) {
      setRowError(getErrorMessage(cause));
    }
  };

  const remove = async (alert: Alert) => {
    setRowError(null);
    try {
      await deleteAlert(alert.id);
      setConfirmDelete(null);
      await load();
    } catch (cause) {
      setRowError(getErrorMessage(cause));
    }
  };

  const editingAlert = editing && editing !== 'new' ? data.items.find((a) => a.id === editing) : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Describe what you want to hear about, in your own words. Each alert tells you when a new post matches.{' '}
        <span className="font-semibold text-ink">
          {data.items.length} of {data.limits.alerts} alerts · {emailCount} by email
        </span>
      </p>

      {rowError ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {rowError}
        </p>
      ) : null}

      {data.items.length === 0 && editing === null ? (
        <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-slate-500">
          You have no alerts yet. Create one, for example &quot;Data Analyst jobs around Trichy&quot;.
        </p>
      ) : null}

      <ul className="space-y-2">
        {data.items.map((alert) =>
          editing === alert.id ? (
            <li key={alert.id}>
              <AlertEditor initial={editingAlert ? draftFromAlert(editingAlert, data.labels) : emptyDraft()} isNew={false} emailBlocked={emailFull} saving={saving} error={formError} onSave={(d) => void save(d)} onCancel={() => setEditing(null)} />
            </li>
          ) : (
            <li key={alert.id} className={`rounded-2xl border border-[#e6ecfb] px-4 py-3 ${alert.enabled ? '' : 'opacity-70'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words text-[15px] font-semibold text-ink">{alert.name}</p>
                  <p className="mt-0.5 break-words text-[13px] leading-5 text-muted">{describeAlert(alert.conditions, data.labels)}</p>
                  {alert.originalQuery ? <p className="mt-0.5 break-words text-xs italic text-slate-500">You wrote: &ldquo;{alert.originalQuery}&rdquo;</p> : null}
                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#eef2ff] px-2 py-0.5 text-primary">
                      <Bell className="h-3 w-3" aria-hidden="true" /> In your notifications
                    </span>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${alert.email ? 'bg-[#eef2ff] text-primary' : 'bg-slate-100 text-slate-600'}`}>
                      <Mail className="h-3 w-3" aria-hidden="true" /> {alert.email ? 'Email on' : 'Email off'}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 ${alert.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>{alert.enabled ? 'Active' : 'Paused'}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                      {alert.matchCount ?? 0} {alert.matchCount === 1 ? 'match' : 'matches'}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                      {alert.lastMatchedAt ? `Last matched ${formatDate(alert.lastMatchedAt)}` : 'No matches yet'}
                    </span>
                  </p>
                </div>
                <Switch checked={alert.enabled} label={`${alert.name} is on`} onChange={(enabled) => void patch(alert, { enabled })} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => viewMatches(alert.id)}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-primary hover:bg-[#eef2ff]"
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" /> View matches
                </button>
                <button type="button" className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-primary hover:bg-[#eef2ff]" onClick={() => { setFormError(null); setEditing(alert.id); }}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                </button>
                {confirmDelete === alert.id ? (
                  <>
                    <button type="button" className="min-h-[34px] cursor-pointer rounded-lg bg-rose-600 px-3 text-[13px] font-bold text-white hover:bg-rose-700" onClick={() => void remove(alert)}>
                      Confirm delete
                    </button>
                    <button type="button" className="min-h-[34px] cursor-pointer rounded-lg px-2 text-[13px] font-semibold text-slate-600 hover:bg-slate-100" onClick={() => setConfirmDelete(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button type="button" className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-rose-700 hover:bg-rose-50" onClick={() => setConfirmDelete(alert.id)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                  </button>
                )}
              </div>
            </li>
          ),
        )}
      </ul>

      {editing === 'new' ? (
        <AlertEditor initial={emptyDraft()} isNew emailBlocked={emailFull} saving={saving} error={formError} onSave={(d) => void save(d)} onCancel={() => setEditing(null)} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={full} className={PRIMARY} onClick={() => { setFormError(null); setEditing('new'); }}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Create an alert
          </button>
          <button type="button" onClick={() => viewMatches()} className="cursor-pointer text-sm font-semibold text-primary hover:underline">
            See all matching posts
          </button>
          {overLimit ? (
            <p className="w-full text-xs text-slate-500">
              You have {data.items.length} alerts from before the limit changed to {data.limits.alerts}. They keep working; remove{' '}
              {data.items.length - data.limits.alerts + 1} to add a new one.
            </p>
          ) : full ? (
            <p className="w-full text-xs text-slate-500">You have the most alerts allowed ({data.limits.alerts}). Delete one to make room.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
