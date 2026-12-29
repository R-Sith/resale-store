import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, uploadImageFile } from '../../lib/api';
import type {
  Product,
  ProductCollectionTag,
  ProductCondition,
  ProductSpec,
  ProductStatus,
} from '../../shared/types';
import { CameraCaptureModal, EmptyState, Modal, SafeImage } from '../common/UI';
import type { AdminBootstrapData } from './adminTypes';

export function ProductsView({
  data,
  onReload,
  openCreateSignal,
  onClearCreateSignal,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
  openCreateSignal?: boolean;
  onClearCreateSignal?: () => void;
}) {
  const { lang, t, money, pushToast } = useApp();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [nameKm, setNameKm] = useState('');
  const [sku, setSku] = useState('');
  const [brand, setBrand] = useState('');
  const [categoryId, setCategoryId] = useState(data.categories[0]?.id || '');
  const [condition, setCondition] = useState<ProductCondition>('used');
  const [status, setStatus] = useState<ProductStatus>('available');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [discountPrice, setDiscountPrice] = useState('');
  const [stockQty, setStockQty] = useState('1');
  const [lowStockAlert, setLowStockAlert] = useState(String(data.settings.lowStockThreshold || 2));
  const [description, setDescription] = useState('');
  const [descriptionKm, setDescriptionKm] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [specs, setSpecs] = useState<ProductSpec[]>([]);
  const [collections, setCollections] = useState<ProductCollectionTag[]>(['new_arrival']);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setNameKm('');
    setSku(`SKU-${Math.floor(1000 + Math.random() * 9000)}`);
    setBrand('');
    setCategoryId(data.categories[0]?.id || '');
    setCondition('used');
    setStatus('available');
    setPurchasePrice('');
    setSellingPrice('');
    setDiscountPrice('');
    setStockQty('1');
    setLowStockAlert(String(data.settings.lowStockThreshold || 2));
    setDescription('');
    setDescriptionKm('');
    setImages([]);
    setSpecs([{ key: 'Condition Grade', value: 'A' }]);
    setCollections(['new_arrival']);
    setModalOpen(true);
  };

  useEffect(() => {
    if (openCreateSignal) {
      openCreate();
      onClearCreateSignal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateSignal]);

  const openEdit = (p: Product) => {
    setEditing(p);
    setName(p.name);
    setNameKm(p.nameKm || '');
    setSku(p.sku);
    setBrand(p.brand);
    setCategoryId(p.categoryId);
    setCondition(p.condition);
    setStatus(p.status);
    setPurchasePrice(String(p.purchasePrice));
    setSellingPrice(String(p.sellingPrice));
    setDiscountPrice(p.discountPrice ? String(p.discountPrice) : '');
    setStockQty(String(p.stockQty));
    setLowStockAlert(String(p.lowStockAlert));
    setDescription(p.description);
    setDescriptionKm(p.descriptionKm || '');
    setImages([...p.images]);
    setSpecs(p.specifications.map((s) => ({ ...s })));
    setCollections([...p.collections]);
    setModalOpen(true);
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        const url = await uploadImageFile(file);
        uploaded.push(url);
      }
      setImages((prev) => [...prev, ...uploaded].slice(0, 10));
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    setImages((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const toggleCollection = (col: ProductCollectionTag) => {
    setCollections((prev) => (prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        nameKm: nameKm.trim() || undefined,
        sku: sku.trim(),
        brand: brand.trim() || 'Unbranded',
        categoryId,
        condition,
        status,
        purchasePrice: Number(purchasePrice) || 0,
        sellingPrice: Number(sellingPrice) || 0,
        discountPrice: discountPrice ? Number(discountPrice) : null,
        stockQty: editing ? editing.stockQty : Math.max(0, Math.round(Number(stockQty) || 0)),
        lowStockAlert: Math.max(0, Math.round(Number(lowStockAlert) || 0)),
        description: description.trim(),
        descriptionKm: descriptionKm.trim() || undefined,
        images,
        specifications: specs.filter((s) => s.key.trim() && s.value.trim()),
        collections,
      };
      if (editing) {
        await apiRequest(`/api/admin/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      await onReload();
      setModalOpen(false);
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const catMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of data.categories) m.set(c.id, lang === 'km' && c.nameKm ? c.nameKm : c.nameEn);
    return m;
  }, [data.categories, lang]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q && !`${p.name} ${p.sku} ${p.brand}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.products, search, catFilter, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('navProducts')}</h2>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          {t('addProduct')}
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs"
        >
          <option value="all">{t('categories')}: {t('all')}</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {lang === 'km' && c.nameKm ? c.nameKm : c.nameEn}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ProductStatus)}
          className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs"
        >
          <option value="all">{t('status')}: {t('all')}</option>
          <option value="available">{t('available')}</option>
          <option value="out_of_stock">{t('outOfStock')}</option>
          <option value="hidden">{t('hidden')}</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={t('noProductsFound')} actionLabel={t('addProduct')} onAction={openCreate} />
      ) : (
        <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
              <tr>
                <th className="py-3 px-4 font-medium">{t('navProducts')}</th>
                <th className="py-3 px-3 font-medium">SKU</th>
                <th className="py-3 px-3 font-medium">{t('category')}</th>
                <th className="py-3 px-3 font-medium text-right">{t('purchasePrice')}</th>
                <th className="py-3 px-3 font-medium text-right">{t('sellingPrice')}</th>
                <th className="py-3 px-3 font-medium text-right">{t('quantity')}</th>
                <th className="py-3 px-3 font-medium">{t('status')}</th>
                <th className="py-3 px-4 font-medium text-right">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[var(--surface-subtle)]/50">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-12 rounded-md overflow-hidden border border-[var(--border)] shrink-0">
                        <SafeImage src={p.images[0]} alt={p.name} className="h-full w-full object-cover" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)] truncate max-w-[200px]">
                          {lang === 'km' && p.nameKm ? p.nameKm : p.name}
                        </p>
                        <p className="text-[var(--text-secondary)]">{p.brand} · {p.condition}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[var(--text-secondary)]">{p.sku}</td>
                  <td className="py-3 px-3">{catMap.get(p.categoryId) || '-'}</td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right text-[var(--text-secondary)]">
                    {money(p.purchasePrice)}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right font-medium">
                    {money(p.sellingPrice)}
                  </td>
                  <td
                    className={`py-3 px-3 font-mono tabular-nums text-right font-semibold ${
                      p.stockQty === 0
                        ? 'text-red-500'
                        : p.stockQty <= p.lowStockAlert
                          ? 'text-amber-500'
                          : 'text-[#16A34A] dark:text-[#2BFF00]'
                    }`}
                  >
                    {p.stockQty}
                  </td>
                  <td className="py-3 px-3">
                    {p.status === 'available'
                      ? t('available')
                      : p.status === 'hidden'
                        ? t('hidden')
                        : t('outOfStock')}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      aria-label={`${t('edit')} ${p.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {t('edit')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Easy Mobile-First Add/Edit Product Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t('editProduct') : t('addProduct')}
        size="lg"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {/* Dual Photo Capture Zone: Upload + Direct Phone Camera */}
          <div className="space-y-3">
            <span className="text-xs font-semibold text-[var(--text-primary)]">{t('productPhotos')}</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-xl border border-dashed border-[var(--border)] hover:bg-[var(--surface-subtle)] text-xs font-medium cursor-pointer"
              >
                <Upload className="h-5 w-5 text-[#16A34A] dark:text-[#2BFF00]" />
                <span>{uploading ? t('compressing') : t('uploadPhoto')}</span>
              </button>
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-xl border border-dashed border-[var(--border)] hover:bg-[var(--surface-subtle)] text-xs font-medium cursor-pointer"
              >
                <Camera className="h-5 w-5 text-[#16A34A] dark:text-[#2BFF00]" />
                <span>{t('takePhoto')}</span>
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleFilesSelected(e)}
            />

            {images.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {images.map((url, idx) => (
                  <div key={`${url}-${idx}`} className="relative rounded-lg border border-[var(--border)] overflow-hidden bg-[var(--bg)]">
                    <SafeImage src={url} alt={`Product ${idx + 1}`} className="aspect-[4/3] w-full object-cover" />
                    <div className="flex items-center justify-between p-1 bg-[var(--surface)] border-t border-[var(--border)]">
                      <button
                        type="button"
                        aria-label="Move image left"
                        onClick={() => moveImage(idx, -1)}
                        className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="Remove image"
                        onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-red-500 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move image right"
                        onClick={() => moveImage(idx, 1)}
                        className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('productName')} *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('productNameKm')}</span>
              <input
                type="text"
                value={nameKm}
                onChange={(e) => setNameKm(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('sku')} *</span>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('brand')}</span>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('category')} *</span>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              >
                {data.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'km' && c.nameKm ? c.nameKm : c.nameEn}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('condition')}</span>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as ProductCondition)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              >
                <option value="new">{t('condNew')}</option>
                <option value="used">{t('condUsed')}</option>
                <option value="refurbished">{t('condRefurbished')}</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('purchasePrice')} (USD) *</span>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('sellingPrice')} (USD) *</span>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('discountPrice')} (USD)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={discountPrice}
                onChange={(e) => setDiscountPrice(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('status')}</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProductStatus)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              >
                <option value="available">{t('available')}</option>
                <option value="out_of_stock">{t('outOfStock')}</option>
                <option value="hidden">{t('hidden')}</option>
              </select>
            </label>
            {!editing && (
              <label className="block space-y-1">
                <span className="text-xs text-[var(--text-secondary)]">{t('initialStock')} *</span>
                <input
                  type="number"
                  min="0"
                  required
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
                />
              </label>
            )}
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('lowStockAlert')}</span>
              <input
                type="number"
                min="0"
                value={lowStockAlert}
                onChange={(e) => setLowStockAlert(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-xs text-[var(--text-secondary)]">{t('collectionsLabel')}</span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'featured', label: t('featuredProducts') },
                  { id: 'new_arrival', label: t('newArrivals') },
                  { id: 'best_seller', label: t('bestSelling') },
                  { id: 'special_offer', label: t('offers') },
                ] as { id: ProductCollectionTag; label: string }[]
              ).map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => toggleCollection(col.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${
                    collections.includes(col.id)
                      ? 'border-[#16A34A] dark:border-[#2BFF00] text-[var(--text-primary)] bg-[var(--surface-subtle)]'
                      : 'border-[var(--border)] text-[var(--text-secondary)]'
                  }`}
                >
                  {col.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('description')}</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('descriptionKm')}</span>
              <textarea
                rows={3}
                value={descriptionKm}
                onChange={(e) => setDescriptionKm(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">{t('specifications')}</span>
              <button
                type="button"
                onClick={() => setSpecs((prev) => [...prev, { key: '', value: '' }])}
                className="text-xs text-[#16A34A] dark:text-[#2BFF00] cursor-pointer"
              >
                + {t('addSpec')}
              </button>
            </div>
            {specs.map((s, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  placeholder="Key"
                  value={s.key}
                  onChange={(e) =>
                    setSpecs((prev) => prev.map((it, i) => (i === idx ? { ...it, key: e.target.value } : it)))
                  }
                  className="col-span-5 px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs"
                />
                <input
                  type="text"
                  placeholder="Value"
                  value={s.value}
                  onChange={(e) =>
                    setSpecs((prev) => prev.map((it, i) => (i === idx ? { ...it, value: e.target.value } : it)))
                  }
                  className="col-span-6 px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs"
                />
                <button
                  type="button"
                  aria-label="Remove specification"
                  onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 flex items-center justify-center text-red-500 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2.5 rounded-lg border border-[var(--border)] text-xs font-medium cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving ? t('loading') : t('save')}
            </button>
          </div>
        </form>
      </Modal>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={(url) => {
          setImages((prev) => [...prev, url].slice(0, 10));
          pushToast(t('successSaved'), 'success');
        }}
      />
    </div>
  );
}
