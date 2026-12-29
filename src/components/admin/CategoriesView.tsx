import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Edit3, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import type { Category } from '../../shared/types';
import { Modal } from '../common/UI';
import type { AdminBootstrapData } from './adminTypes';

export function CategoriesView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { t, pushToast } = useApp();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [nameEn, setNameEn] = useState('');
  const [nameKm, setNameKm] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setNameEn('');
    setNameKm('');
    setDescription('');
    setOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setNameEn(cat.nameEn);
    setNameKm(cat.nameKm);
    setDescription(cat.description);
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/admin/categories/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ nameEn, nameKm, description }),
        });
      } else {
        await apiRequest('/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify({ nameEn, nameKm, description }),
        });
      }
      await onReload();
      setOpen(false);
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReorder = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= data.categories.length) return;
    const a = data.categories[idx];
    const b = data.categories[targetIdx];
    try {
      await apiRequest(`/api/admin/categories/${a.id}`, {
        method: 'PUT',
        body: JSON.stringify({ sortOrder: b.sortOrder }),
      });
      await apiRequest(`/api/admin/categories/${b.id}`, {
        method: 'PUT',
        body: JSON.stringify({ sortOrder: a.sortOrder }),
      });
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    }
  };

  const handleDelete = async (cat: Category) => {
    try {
      await apiRequest(`/api/admin/categories/${cat.id}`, { method: 'DELETE' });
      await onReload();
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('navCategories')}</h2>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {t('add')}
        </button>
      </div>

      <div className="border border-[var(--border)] rounded-xl bg-[var(--surface)] divide-y divide-[var(--border)]">
        {data.categories.map((cat, idx) => {
          const count = data.products.filter((p) => p.categoryId === cat.id).length;
          return (
            <div key={cat.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold">
                  {cat.nameEn}
                  {cat.nameKm && <span className="text-[var(--text-secondary)] font-normal"> · {cat.nameKm}</span>}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {count} {t('navProducts')} {cat.description ? `· ${cat.description}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`Move ${cat.nameEn} up`}
                  onClick={() => void handleReorder(idx, -1)}
                  className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${cat.nameEn} down`}
                  onClick={() => void handleReorder(idx, 1)}
                  className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`${t('edit')} ${cat.nameEn}`}
                  onClick={() => openEdit(cat)}
                  className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`${t('delete')} ${cat.nameEn}`}
                  onClick={() => void handleDelete(cat)}
                  className="p-2 rounded-lg border border-[var(--border)] text-red-500 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? t('edit') : t('add')} size="sm">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">Name (English) *</span>
            <input
              type="text"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">Name (Khmer)</span>
            <input
              type="text"
              value={nameKm}
              onChange={(e) => setNameKm(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('description')}</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-4 py-2 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
            >
              {saving ? t('loading') : t('save')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
