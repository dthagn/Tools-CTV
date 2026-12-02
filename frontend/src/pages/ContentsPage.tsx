import React, { useEffect, useRef, useState } from 'react';
import {
  FileUp,
  Copy,
  Trash2,
  Edit3,
  Eye,
  Plus,
  Search,
  Image as ImageIcon,
  Check,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type { ContentTemplate, ImageFolder } from '../types';

export const ContentsPage: React.FC = () => {
  const [contents, setContents] = useState<ContentTemplate[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [folders, setFolders] = useState<ImageFolder[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Phòng Studio');
  const [body, setBody] = useState('');
  const [folderId, setFolderId] = useState('');

  // Import state
  const [importCategory, setImportCategory] = useState('Import');
  const [importFolderId, setImportFolderId] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [previewItem, setPreviewItem] = useState<ContentTemplate | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (categoryFilter) qs.set('category', categoryFilter);
      const [cRes, fRes] = await Promise.all([
        apiRequest<{ contents: ContentTemplate[]; categories: string[] }>(`/api/contents?${qs.toString()}`),
        apiRequest<{ folders: ImageFolder[] }>('/api/images/folders'),
      ]);
      setContents(cRes.contents);
      setCategories(cRes.categories);
      setFolders(fRes.folders);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, [search, categoryFilter]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory('Phòng Studio');
    setBody('');
    setFolderId('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const payload = { title, category, body, folder_id: folderId || null };
      if (editingId) {
        await apiRequest(`/api/contents/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        setMessage('Đã cập nhật mẫu nội dung (giữ nguyên 100% thông tin gốc).');
      } else {
        await apiRequest('/api/contents', { method: 'POST', body: JSON.stringify(payload) });
        setMessage('Đã lưu mẫu nội dung mới.');
      }
      resetForm();
      loadAll();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleEdit = (item: ContentTemplate) => {
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setBody(item.body);
    setFolderId(item.folder_id || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDuplicate = async (item: ContentTemplate) => {
    try {
      await apiRequest(`/api/contents/${item.id}/duplicate`, { method: 'POST' });
      setMessage(`Đã nhân bản "${item.title}"`);
      loadAll();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleDelete = async (item: ContentTemplate) => {
    if (!window.confirm(`Xóa mẫu nội dung "${item.title}"?`)) return;
    try {
      await apiRequest(`/api/contents/${item.id}`, { method: 'DELETE' });
      if (editingId === item.id) resetForm();
      loadAll();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setMessage('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('category', importCategory || 'Import');
      if (importFolderId) form.append('folder_id', importFolderId);
      const res = await apiRequest<{ imported_count: number }>('/api/contents/import', {
        method: 'POST',
        body: form,
      });
      setMessage(`Đã nhập thành công ${res.imported_count} mẫu nội dung từ tệp "${file.name}".`);
      loadAll();
    } catch (e: any) {
      setError(e.message);
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleCopyBody = async (item: ContentTemplate) => {
    await navigator.clipboard.writeText(item.body);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quản lý Content quảng cáo phòng</h1>
        <p className="text-sm text-slate-500 mt-1">
          Nhập trực tiếp hoặc tải file TXT, DOCX, CSV. Hệ thống giữ nguyên tuyệt đối giá thuê, địa chỉ và số điện thoại gốc.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {message && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{message}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Create / Edit + Import */}
        <div className="lg:col-span-5 space-y-4">
          <form onSubmit={handleSave} className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-600" />
                {editingId ? 'Chỉnh sửa mẫu Content' : 'Tạo mẫu Content mới'}
              </h2>
              {editingId && (
                <button type="button" onClick={resetForm} className="text-xs text-slate-500 hover:underline cursor-pointer">
                  Hủy sửa
                </button>
              )}
            </div>

            <input
              type="text"
              placeholder="Tên mẫu (VD: Studio Ban Công 5tr5 - Đường D2)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Phân loại (Studio, 1PN...)"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="">-- Ghép thư mục ảnh phòng --</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.image_count} ảnh)
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={8}
              placeholder="Nhập nguyên văn nội dung tin đăng (giá thuê, địa chỉ, tiện ích, SĐT/Zalo)..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-normal"
              required
            />

            <button
              type="submit"
              className="w-full py-2.5 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              {editingId ? 'Lưu cập nhật' : 'Lưu mẫu Content'}
            </button>
          </form>

          {/* Import TXT / DOCX / CSV */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
            <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <FileUp className="w-4 h-4 text-emerald-600" /> Import nhiều Content từ file (TXT, DOCX, CSV)
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              • <strong>TXT / DOCX</strong>: Ngăn cách nhiều bài bằng dòng <code>---</code>.<br />
              • <strong>CSV</strong>: Hỗ trợ cột <code>title</code> (hoặc <code>tieu_de</code>), <code>category</code>, <code>body</code> (hoặc <code>noi_dung</code>).
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Phân loại mặc định"
                value={importCategory}
                onChange={(e) => setImportCategory(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <select
                value={importFolderId}
                onChange={(e) => setImportFolderId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Gắn thư mục ảnh (tùy chọn) --</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="w-full py-2 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
            >
              Chọn tệp TXT / DOCX / CSV
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".txt,.docx,.csv"
              onChange={(e) => handleImportFile(e.target.files?.[0])}
              className="hidden"
            />
          </div>
        </div>

        {/* Right: Content list */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 flex flex-col">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Tìm theo tên hoặc nội dung..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Tất cả phân loại</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-[720px]">
            {contents.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">Chưa có mẫu nội dung nào.</div>
            ) : (
              contents.map((item) => (
                <div key={item.id} className="p-4 hover:bg-slate-50/70 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{item.title}</div>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                          {item.category}
                        </span>
                        {item.folder ? (
                          <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                            <ImageIcon className="w-3 h-3" /> {item.folder.name} ({item.images.length} ảnh)
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Chưa ghép thư mục ảnh</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleCopyBody(item)}
                        title="Copy nội dung"
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                      >
                        {copiedId === item.id ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      </button>
                      <button
                        onClick={() => setPreviewItem(item)}
                        title="Xem trước bài đăng"
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleEdit(item)}
                        title="Chỉnh sửa"
                        className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDuplicate(item)}
                        title="Nhân bản"
                        className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        Nhân bản
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        title="Xóa"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-line line-clamp-3 bg-slate-50 p-2.5 rounded border border-slate-100">
                    {item.body}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white rounded-xl max-w-xl w-full max-h-[88vh] overflow-y-auto p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="font-bold text-slate-900">{previewItem.title}</div>
                <div className="text-xs text-slate-500">Xem trước nội dung &amp; bộ ảnh ghép</div>
              </div>
              <button onClick={() => setPreviewItem(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="whitespace-pre-wrap text-sm text-slate-800 leading-relaxed">{previewItem.body}</div>
            {previewItem.images.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {previewItem.images.map((img) => (
                  <img key={img.id} src={img.url} alt="" className="aspect-square object-cover rounded-lg border" />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
