import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, Search, FileSpreadsheet } from 'lucide-react';
import { apiRequest, formatDateTime, STATUS_BADGE } from '../api/client';
import type { Campaign, CampaignItem } from '../types';

export const HistoryPage: React.FC = () => {
  const [items, setItems] = useState<CampaignItem[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignId, setCampaignId] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const qs = new URLSearchParams();
      if (campaignId) qs.set('campaign_id', campaignId);
      if (status) qs.set('status', status);
      if (search) qs.set('search', search);
      const [hRes, cRes] = await Promise.all([
        apiRequest<{ items: CampaignItem[] }>(`/api/history/items?${qs.toString()}`),
        apiRequest<{ campaigns: Campaign[] }>('/api/campaigns'),
      ]);
      setItems(hRes.items);
      setCampaigns(cRes.campaigns);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    load();
  }, [campaignId, status, search]);

  const buildExportUrl = (format: 'csv' | 'xlsx') => {
    const qs = new URLSearchParams({ format });
    if (campaignId) qs.set('campaign_id', campaignId);
    if (status) qs.set('status', status);
    if (search) qs.set('search', search);
    return `/api/history/export?${qs.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lịch sử đăng bài</h1>
          <p className="text-sm text-slate-500 mt-1">
            Tra cứu kết quả từng lần đăng, link bài đăng thành công, nguyên nhân lỗi và xuất báo cáo CSV / Excel.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={buildExportUrl('csv')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-4 h-4" /> Xuất CSV
          </a>
          <a
            href={buildExportUrl('xlsx')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
          >
            <FileSpreadsheet className="w-4 h-4" /> Xuất Excel (.xlsx)
          </a>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Tìm theo tên nhóm, mẫu tin, chiến dịch, lỗi..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={campaignId}
          onChange={(e) => setCampaignId(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="">Tất cả chiến dịch</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="success">Thành công</option>
          <option value="pending_approval">Đang chờ duyệt</option>
          <option value="failed">Thất bại</option>
          <option value="skipped">Đã bỏ qua</option>
          <option value="queued">Trong hàng đợi</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">Thời gian</th>
              <th className="p-3">Chiến dịch</th>
              <th className="p-3">Nhóm / Trang</th>
              <th className="p-3">Mẫu Content</th>
              <th className="p-3">Phương thức</th>
              <th className="p-3">Trạng thái</th>
              <th className="p-3">Kết quả / Nguyên nhân lỗi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-10 text-center text-slate-500">
                  Chưa có bản ghi lịch sử nào.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const badge = STATUS_BADGE[item.status] || STATUS_BADGE.queued;
                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="p-3 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(item.executed_at || item.updated_at)}
                    </td>
                    <td className="p-3 font-medium text-slate-900">{item.campaign_name}</td>
                    <td className="p-3">
                      <div className="font-medium text-slate-800">{item.target_name}</div>
                      <a
                        href={item.target_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-blue-600 hover:underline"
                      >
                        Mở đích
                      </a>
                    </td>
                    <td className="p-3 text-slate-700">{item.content_title}</td>
                    <td className="p-3 text-xs text-slate-600">
                      {item.posting_method === 'meta_graph_api' ? 'Meta Graph API' : 'Hỗ trợ thủ công'}
                    </td>
                    <td className="p-3">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="p-3 text-xs max-w-xs">
                      {item.post_url && (
                        <a
                          href={item.post_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                        >
                          Mở link bài đăng <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {item.error_message && <div className="text-red-600 mt-0.5">{item.error_message}</div>}
                      {!item.post_url && !item.error_message && <span className="text-slate-400">—</span>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
