import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  AlertTriangle,
  Image as ImageIcon,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type { ConnectedPage, ContentTemplate, FbGroup, ImageFolder } from '../types';

export const CreateCampaignPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [contents, setContents] = useState<ContentTemplate[]>([]);
  const [folders, setFolders] = useState<ImageFolder[]>([]);
  const [groups, setGroups] = useState<FbGroup[]>([]);
  const [pages, setPages] = useState<ConnectedPage[]>([]);

  const [name, setName] = useState(`Chiến dịch đăng tin ${new Date().toLocaleDateString('vi-VN')}`);
  const [selectedContentIds, setSelectedContentIds] = useState<string[]>([]);
  const [fallbackFolderId, setFallbackFolderId] = useState('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'auto_detect' | 'assisted_manual' | 'meta_api'>('auto_detect');
  const [delaySeconds, setDelaySeconds] = useState(30);
  const [scheduledAt, setScheduledAt] = useState('');
  const [groupSearch, setGroupSearch] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const preselected = searchParams.get('groups');
    if (preselected) {
      setSelectedGroupIds(preselected.split(',').filter(Boolean));
    }

    Promise.all([
      apiRequest<{ contents: ContentTemplate[] }>('/api/contents'),
      apiRequest<{ folders: ImageFolder[] }>('/api/images/folders'),
      apiRequest<{ groups: FbGroup[] }>('/api/groups'),
      apiRequest<{ connected_pages: ConnectedPage[]; settings: { default_delay_seconds: number } }>('/api/settings'),
    ])
      .then(([cRes, fRes, gRes, sRes]) => {
        setContents(cRes.contents);
        setFolders(fRes.folders);
        setGroups(gRes.groups);
        setPages(sRes.connected_pages || []);
        if (sRes.settings?.default_delay_seconds) {
          setDelaySeconds(sRes.settings.default_delay_seconds);
        }
      })
      .catch((e) => setError(e.message));
  }, [searchParams]);

  const toggleInList = (list: string[], setList: (v: string[]) => void, id: string) => {
    if (list.includes(id)) setList(list.filter((x) => x !== id));
    else setList([...list, id]);
  };

  const filteredGroups = groups.filter(
    (g) =>
      !groupSearch ||
      g.name.toLowerCase().includes(groupSearch.toLowerCase()) ||
      g.area.toLowerCase().includes(groupSearch.toLowerCase())
  );

  const selectedContents = contents.filter((c) => selectedContentIds.includes(c.id));
  const totalTargets = selectedGroupIds.length + selectedPageIds.length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (selectedContentIds.length === 0) {
      setError('Vui lòng chọn ít nhất một mẫu Content.');
      return;
    }
    if (totalTargets === 0) {
      setError('Vui lòng chọn ít nhất một Facebook Group hoặc Facebook Page.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ campaign: { id: string } }>('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name,
          content_ids: selectedContentIds,
          folder_id: fallbackFolderId || null,
          group_ids: selectedGroupIds,
          page_ids: selectedPageIds,
          mode,
          delay_seconds: delaySeconds,
          scheduled_at: scheduledAt || null,
        }),
      });
      navigate(`/posting?campaign=${res.campaign.id}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tạo chiến dịch đăng bài hàng loạt</h1>
          <p className="text-sm text-slate-500 mt-1">
            Chọn mẫu content, bộ ảnh tương ứng và danh sách nhóm Facebook. Hệ thống tự kiểm tra trùng nhóm và ghép đúng ảnh phòng.
          </p>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          {submitting ? 'Đang tạo chiến dịch...' : `Tạo chiến dịch (${totalTargets} đích)`}
        </button>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}

      {/* Campaign basic settings */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="md:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Tên chiến dịch</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Chế độ đăng bài</label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as any)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="auto_detect">Tự động nhận diện (Khuyên dùng)</option>
            <option value="assisted_manual">Hỗ trợ đăng nhanh (Thủ công)</option>
            <option value="meta_api">Thử Meta Graph API (Page &amp; kiểm tra lỗi Group)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Khoảng nghỉ an toàn (giây)</label>
          <input
            type="number"
            min={5}
            max={3600}
            value={delaySeconds}
            onChange={(e) => setDelaySeconds(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Step 1: Select Contents & Images */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">1. Chọn mẫu Content ({selectedContentIds.length} đã chọn)</h2>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {contents.length === 0 ? (
              <div className="text-sm text-slate-500 py-4 text-center">Chưa có mẫu Content. Hãy tạo ở trang Quản lý Content.</div>
            ) : (
              contents.map((c) => {
                const checked = selectedContentIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className={`block p-3 rounded-lg border cursor-pointer transition ${
                      checked ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleInList(selectedContentIds, setSelectedContentIds, c.id)}
                        className="mt-1"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-sm text-slate-900">{c.title}</div>
                        <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">{c.body}</div>
                        <div className="mt-1.5 flex items-center gap-2 text-xs">
                          {c.folder ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                              <ImageIcon className="w-3 h-3" /> Đã ghép: {c.folder.name} ({c.images.length} ảnh)
                            </span>
                          ) : (
                            <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                              Chưa ghép ảnh riêng (sẽ dùng thư mục dự phòng)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>

          <div className="pt-3 border-t border-slate-200">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Thư mục ảnh dự phòng (áp dụng cho mẫu Content chưa ghép ảnh riêng)
            </label>
            <select
              value={fallbackFolderId}
              onChange={(e) => setFallbackFolderId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Không chọn --</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.image_count} ảnh)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Step 2: Select Facebook Groups & Pages */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">
              2. Chọn đích đăng ({selectedGroupIds.length} nhóm, {selectedPageIds.length} Page)
            </h2>
            <button
              type="button"
              onClick={() => {
                if (selectedGroupIds.length === filteredGroups.length) setSelectedGroupIds([]);
                else setSelectedGroupIds(filteredGroups.map((g) => g.id));
              }}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              {selectedGroupIds.length === filteredGroups.length && filteredGroups.length > 0 ? 'Bỏ chọn tất cả' : 'Chọn tất cả nhóm'}
            </button>
          </div>

          {/* Connected Pages (Meta Graph API) */}
          {pages.length > 0 && (
            <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 space-y-2">
              <div className="text-xs font-semibold text-indigo-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> Facebook Pages đã kết nối Meta Graph API (Đăng tự động chính thức)
              </div>
              <div className="space-y-1">
                {pages.map((p) => (
                  <label key={p.page_id} className="flex items-center gap-2 text-sm text-indigo-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedPageIds.includes(p.page_id)}
                      onChange={() => toggleInList(selectedPageIds, setSelectedPageIds, p.page_id)}
                    />
                    <span>{p.name}</span>
                    <span className="text-xs text-indigo-600">({p.category || 'Page'})</span>
                  </label>
                ))}
              </div>
              {selectedPageIds.length > 0 && (
                <div className="pt-2">
                  <label className="block text-xs text-indigo-900 mb-1">Hẹn giờ đăng Facebook Page (tùy chọn, cách hiện tại &gt; 10 phút)</label>
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-indigo-300 rounded-lg"
                  />
                </div>
              )}
            </div>
          )}

          <input
            type="text"
            placeholder="Lọc nhanh nhóm theo tên hoặc khu vực..."
            value={groupSearch}
            onChange={(e) => setGroupSearch(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />

          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {filteredGroups.length === 0 ? (
              <div className="text-sm text-slate-500 py-4 text-center">Chưa có nhóm Facebook nào.</div>
            ) : (
              filteredGroups.map((g) => {
                const checked = selectedGroupIds.includes(g.id);
                return (
                  <label
                    key={g.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border cursor-pointer ${
                      checked ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleInList(selectedGroupIds, setSelectedGroupIds, g.id)}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">{g.name}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {[g.area, g.room_type, g.target_audience].filter(Boolean).join(' • ') || g.url}
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Step 3: Live Pre-flight Verification & Preview */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
        <h2 className="font-semibold text-slate-900">3. Kiểm tra trước khi chạy &amp; Xem trước ghép nội dung - ảnh</h2>
        <div className="flex flex-wrap gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
            <CheckCircle2 className="w-4 h-4" /> Đã tự động loại bỏ nhóm trùng lặp
          </span>
          {selectedGroupIds.length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 text-amber-800 font-medium">
              <AlertTriangle className="w-4 h-4" /> Meta đã ngừng Groups API — {selectedGroupIds.length} nhóm sẽ chạy theo luồng Hỗ trợ đăng nhanh tuân thủ chính sách
            </span>
          )}
        </div>

        {selectedContents.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {selectedContents.map((c) => (
              <div key={c.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-2">
                <div className="font-semibold text-sm text-slate-900">{c.title}</div>
                <div className="text-xs text-slate-700 whitespace-pre-wrap max-h-36 overflow-y-auto bg-white p-2.5 rounded border">
                  {c.body}
                </div>
                {c.images.length > 0 ? (
                  <div className="flex items-center gap-2 overflow-x-auto pt-1">
                    {c.images.slice(0, 6).map((img) => (
                      <img key={img.id} src={img.url} alt="" className="w-14 h-14 rounded object-cover border shrink-0" />
                    ))}
                    {c.images.length > 6 && (
                      <span className="text-xs text-slate-500 shrink-0">+{c.images.length - 6} ảnh</span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">Không có ảnh riêng (sẽ dùng thư mục dự phòng nếu đã chọn).</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </form>
  );
};
