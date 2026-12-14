import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../ui/Button';
import { createManagerCatalogSkill } from '../../services/managerEmployeesService';

const inputStyle = 'w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--color-text)]';

export function SkillCatalogPicker({ id, label, options, value, onChange, onCreated, disabled }) {
  const titleId = useId();
  const dialog = useRef(null);
  const trigger = useRef(null);
  const request = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const selected = options.find((item) => item.skill_id === value);
  const matches = options.filter((item) => item.skill_name.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => () => request.current?.abort(), []);

  function openModal() {
    setName(query.trim());
    setError('');
    setOpen(false);
    dialog.current.showModal();
  }

  async function createSkill(event) {
    event.preventDefault();
    event.stopPropagation();
    if (request.current) return;
    if (!name.trim()) {
      setError('Enter a skill name.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError('');
    try {
      const skill = await createManagerCatalogSkill(name.trim(), controller.signal);
      if (controller.signal.aborted) return;
      setNotice(onCreated(skill));
      dialog.current.close();
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || 'Unable to create skill.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return (
    <div onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button type="button" id={id} ref={trigger} disabled={disabled}
        aria-label={label} aria-expanded={open} className={inputStyle + ' text-left'}
        onClick={() => { setQuery(''); setNotice(''); setOpen(!open); }}>
        {selected?.skill_name || 'Select a skill'} ▾
      </button>
      {open && (
        <div className="mt-1 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-2"
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current.focus(); }
          }}>
          <input autoFocus aria-label="Search skills" placeholder="Search skills" value={query}
            className={inputStyle} onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
          <div className="max-h-44 overflow-y-auto">
            {matches.map((skill) => (
              <button key={skill.skill_id} type="button" className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-[var(--bg-subtle)]"
                onClick={() => { onChange(skill.skill_id); setOpen(false); trigger.current.focus(); }}>
                {skill.skill_name}{skill.category ? ` (${skill.category})` : ''}
              </button>
            ))}
            {!matches.length && <p className="px-2 py-1 text-xs">No matching skills found.</p>}
          </div>
          <Button size="sm" variant="tertiary" onClick={openModal}>+ Add New Skill</Button>
        </div>
      )}
      {notice && <p role="status" className="mt-1 text-xs">{notice}</p>}
      {createPortal(
        <dialog ref={dialog} aria-labelledby={titleId}
          className="fixed inset-0 m-auto w-80 max-w-[90vw] rounded-2xl bg-[var(--bg-surface)] p-5 text-[var(--color-text)] shadow-xl backdrop:bg-black/40"
          onCancel={(event) => { if (request.current) event.preventDefault(); }}
          onClose={() => trigger.current?.focus()}>
          <form onSubmit={createSkill}>
            <h3 id={titleId} className="mb-4 font-semibold">Add New Skill</h3>
            <label className="block text-sm">Skill Name
              <input autoFocus maxLength={100} className={inputStyle + ' mt-1'} value={name} disabled={saving}
                onChange={(event) => setName(event.target.value)} />
            </label>
            {error && <p role="alert" className="mt-2 text-sm text-[var(--status-error-text)]">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <Button size="sm" variant="secondary" disabled={saving} onClick={() => dialog.current.close()}>Cancel</Button>
              <Button size="sm" type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create Skill'}</Button>
            </div>
          </form>
        </dialog>, document.body)}
    </div>
  );
}
