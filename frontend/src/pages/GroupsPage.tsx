import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Star,
  Trash2,
  ExternalLink,
  Search,
  Plus,
  ListPlus,
  Send,
  Edit3,
  Check,
  X,
} from 'lucide-react';
import { apiRequest, STATUS_BADGE } from '../api/client';
import type { FbGroup } from '../types';

export const GroupsPage: React.FC = () => {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<FbGroup[]>([]);
  const [filters, setFilters] = useState<{ areas: string[]; roomTypes: string[]; audiences: string[] }>({
    areas: [],
    roomTypes: [],
    audiences: [],
  });

  // Search & filter states
  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [roomTypeFilter, setRoomTypeFilter] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [favOnly, setFavOnly] = useState(false);

  // Selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Bulk/Single add form
  const [addMode, setAddMode] = useState<'bulk' | 'single'>('bulk');
  const [urlsText, setUrlsText] = useState('');
  const [singleName, setSingleName] = useState('');
  const [singleUrl, setSingleUrl] = useState('');
  const [area, setArea] = useState('');
  const [roomType, setRoomType] = useState('');
  const [audience, setAudience] = useState('');
  const [notes, setNotes] = useState('');

  // Inline edit
  const [editingGroup, setEditingGroup] = useState<FbGroup | null>(null);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadGroups = async () => {
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (areaFilter) qs.set('area', areaFilter);
      if (roomTypeFilter) qs.set('room_type', roomTypeFilter);
      if (audienceFilter) qs.set('target_audience', audienceFilter);
      if (statusFilter) qs.set('post_status', statusFilter);
      if (favOnly) qs.set('favorite_only', '1');

      const res = await apiRequest<{
        groups: FbGroup[];
        filters: { areas: string[]; roomTypes: string[]; audiences: string[] };
      }>(`/api/groups?${qs.toString()}`);
      setGroups(res.groups);
      setFilters(res.filters);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadGroups();
  }, [search, areaFilter, roomTypeFilter, audienceFilter, statusFilter, favOnly]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      if (addMode === 'bulk') {
        const res = await apiRequest<{
          added_count: number;
          duplicate_count: number;
          invalid_count: number;
        }>('/api/groups/bulk', {
          method: 'POST',
          body: JSON.stringify({
            urls_text: urlsText,
            area,
            room_type: roomType,
            target_audience: audience,
            notes,
          }),
        });
        setUrlsText('');
        setMessage(
          `Đã thêm ${res.added_count} nhóm mới` +
            (res.duplicate_count > 0 ? `, bỏ qua ${res.duplicate_count} nhóm trùng` : '') +
            (res.invalid_count > 0 ? `, ${res.invalid_count} URL không hợp lệ` : '') +
            '.'
        );
      } else {
        await apiRequest('/api/groups', {
          method: 'POST',
          body: JSON.stringify({
            name: singleName,
            url: singleUrl,
            area,
            room_type: roomType,
            target_audience: audience,
            notes,
          }),
        });
        setSingleName('');
        setSingleUrl('');
        setMessage('Đã thêm nhóm Facebook mới.');
      }
      loadGroups();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === groups.length && groups.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(groups.map((g) => g.id)));
    }
  };

  const handleToggleFav = async (g: FbGroup) => {
    try {
      await apiRequest(`/api/groups/${g.id}/favorite`, { method: 'PATCH' });
      loadGroups();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleStatusChange = async (g: FbGroup, post_status: string) => {
    try {
      await apiRequest(`/api/groups/${g.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ post_status }),
      });
      loadGroups();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingGroup) return;
    try {
      await apiRequest(`/api/groups/${editingGroup.id}`, {
        method: 'PUT',
        body: JSON.stringify(editingGroup),
      });
      setEditingGroup(null);
      setMessage('Đã cập nhật thông tin nhóm.');
      loadGroups();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Xóa ${selectedIds.size} nhóm đã chọn?`)) return;
    try {
      await apiRequest('/api/groups/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      });
      setSelectedIds(new Set());
      loadGroups();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleCreateCampaignFromSelected = () => {
    const ids = Array.from(selectedIds).join(',');
    navigate(`/campaigns/new?groups=${encodeURIComponent(ids)}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý Facebook Groups</h1>
          <p className="text-sm text-slate-500 mt-1">
            Lưu danh sách hội nhóm phòng trọ, phân loại theo khu vực/loại phòng/đối tượng và chọn nhanh để tạo chiến dịch.
          </p>
        </div>
        {selectedIds.size > 0 && (
          <div className="flex items-center gap-2">
            <button
              onClick={handleCreateCampaignFromSelected}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              <Send className="w-4 h-4" /> Tạo chiến dịch ({selectedIds.size} nhóm)
            </button>
            <button
              onClick={handleBulkDelete}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" /> Xóa đã chọn
            </button>
          </div>
        )}
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {message && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{message}</div>}

      {/* Add Group Form */}
      <form onSubmit={handleAdd} className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setAddMode('bulk')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
              addMode === 'bulk' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <ListPlus className="w-4 h-4" /> Dán nhiều URL cùng lúc
          </button>
          <button
            type="button"
            onClick={() => setAddMode('single')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
              addMode === 'single' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Plus className="w-4 h-4" /> Thêm 1 nhóm
          </button>
        </div>

        {addMode === 'bulk' ? (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Mỗi dòng 1 URL Facebook Group (hoặc định dạng: <code>Tên nhóm | URL</code>)
            </label>
            <textarea
              rows={4}
              placeholder={`Phòng trọ Quận 7 | https://www.facebook.com/groups/phongtroq7\nhttps://www.facebook.com/groups/chothuephongtrobinhthanh`}
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Tên nhóm Facebook"
              value={singleName}
              onChange={(e) => setSingleName(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="URL nhóm (VD: https://www.facebook.com/groups/...)"
              value={singleUrl}
              onChange={(e) => setSingleUrl(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            placeholder="Khu vực (VD: Quận 7, Bình Thạnh)"
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            placeholder="Loại phòng (Studio, Duplex, 1PN)"
            value={roomType}
            onChange={(e) => setRoomType(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            placeholder="Đối tượng (Sinh viên, NVVP)"
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            placeholder="Ghi chú (VD: Duyệt bài nhanh)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="py-2 px-4 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
          >
            Lưu vào danh sách
          </button>
        </div>
      </form>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Tìm tên nhóm, URL, ghi chú..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <select value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">Tất cả khu vực</option>
          {filters.areas.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select value={roomTypeFilter} onChange={(e) => setRoomTypeFilter(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">Tất cả loại phòng</option>
          {filters.roomTypes.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select value={audienceFilter} onChange={(e) => setAudienceFilter(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">Tất cả đối tượng</option>
          {filters.audiences.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">Tất cả trạng thái</option>
          <option value="chua_dang">Chưa đăng</option>
          <option value="da_dang">Đã đăng</option>
          <option value="cho_duyet">Đang chờ duyệt</option>
          <option value="loi">Lỗi / Không quyền</option>
        </select>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} className="rounded" />
          Chỉ yêu thích
        </label>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 w-10">
                <input
                  type="checkbox"
                  checked={groups.length > 0 && selectedIds.size === groups.length}
                  onChange={toggleSelectAll}
                />
              </th>
              <th className="p-3 w-10">★</th>
              <th className="p-3">Nhóm Facebook</th>
              <th className="p-3">Phân loại</th>
              <th className="p-3">Ghi chú</th>
              <th className="p-3">Trạng thái</th>
              <th className="p-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {groups.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-10 text-center text-slate-500">
                  Chưa có nhóm Facebook nào khớp bộ lọc.
                </td>
              </tr>
            ) : (
              groups.map((g) => {
                const badge = STATUS_BADGE[g.post_status] || STATUS_BADGE.chua_dang;
                return (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <input type="checkbox" checked={selectedIds.has(g.id)} onChange={() => toggleSelect(g.id)} />
                    </td>
                    <td className="p-3">
                      <button onClick={() => handleToggleFav(g)} className="cursor-pointer" title="Đánh dấu yêu thích">
                        <Star
                          className={`w-4 h-4 ${g.is_favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-300 hover:text-amber-400'}`}
                        />
                      </button>
                    </td>
                    <td className="p-3">
                      <div className="font-medium text-slate-900">{g.name}</div>
                      <a
                        href={g.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline mt-0.5"
                      >
                        {g.url} <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {g.area && <span className="px-2 py-0.5 text-xs bg-blue-50 text-blue-700 rounded">{g.area}</span>}
                        {g.room_type && <span className="px-2 py-0.5 text-xs bg-indigo-50 text-indigo-700 rounded">{g.room_type}</span>}
                        {g.target_audience && <span className="px-2 py-0.5 text-xs bg-emerald-50 text-emerald-700 rounded">{g.target_audience}</span>}
                      </div>
                    </td>
                    <td className="p-3 text-xs text-slate-600 max-w-[200px] truncate">{g.notes || '—'}</td>
                    <td className="p-3">
                      <select
                        value={g.post_status}
                        onChange={(e) => handleStatusChange(g, e.target.value)}
                        className={`text-xs font-medium px-2 py-1 rounded-full border-0 cursor-pointer ${badge.cls}`}
                      >
                        <option value="chua_dang">Chưa đăng</option>
                        <option value="da_dang">Đã đăng</option>
                        <option value="cho_duyet">Chờ duyệt</option>
                        <option value="loi">Lỗi / Không quyền</option>
                      </select>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() => setEditingGroup({ ...g })}
                        className="p-1.5 text-slate-500 hover:text-blue-600 rounded cursor-pointer"
                        title="Sửa thông tin nhóm"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={async () => {
                          if (!window.confirm(`Xóa nhóm "${g.name}"?`)) return;
                          await apiRequest(`/api/groups/${g.id}`, { method: 'DELETE' });
                          loadGroups();
                        }}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                        title="Xóa nhóm"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Modal */}
      {editingGroup && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setEditingGroup(null)}>
          <div className="bg-white rounded-xl max-w-lg w-full p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-slate-900">Chỉnh sửa nhóm Facebook</h3>
              <button onClick={() => setEditingGroup(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              value={editingGroup.name}
              onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })}
              placeholder="Tên nhóm"
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
            <input
              type="text"
              value={editingGroup.url}
              onChange={(e) => setEditingGroup({ ...editingGroup, url: e.target.value })}
              placeholder="URL nhóm"
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={editingGroup.area}
                onChange={(e) => setEditingGroup({ ...editingGroup, area: e.target.value })}
                placeholder="Khu vực"
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="text"
                value={editingGroup.room_type}
                onChange={(e) => setEditingGroup({ ...editingGroup, room_type: e.target.value })}
                placeholder="Loại phòng"
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="text"
                value={editingGroup.target_audience}
                onChange={(e) => setEditingGroup({ ...editingGroup, target_audience: e.target.value })}
                placeholder="Đối tượng"
                className="px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <textarea
              rows={2}
              value={editingGroup.notes}
              onChange={(e) => setEditingGroup({ ...editingGroup, notes: e.target.value })}
              placeholder="Ghi chú"
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setEditingGroup(null)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">
                Hủy
              </button>
              <button
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                <Check className="w-4 h-4" /> Lưu thay đổi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
