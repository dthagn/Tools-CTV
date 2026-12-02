import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  FolderOpen,
  FileText,
  Send,
  ExternalLink,
  PlusCircle,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, formatDateTime, STATUS_BADGE } from '../api/client';
import type { Campaign, CampaignItem } from '../types';

interface DashboardData {
  stats: {
    total_groups: number;
    favorite_groups: number;
    selected_groups_latest_campaign: number;
    total_folders: number;
    total_images: number;
    total_contents: number;
    total_campaigns: number;
    connected_pages: number;
    success_posts: number;
    failed_posts: number;
    pending_approval_posts: number;
    queued_posts: number;
  };
  recent_campaigns: Campaign[];
  recent_posts: CampaignItem[];
}

export const DashboardPage: React.FC = () => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<DashboardData>('/api/history/dashboard');
      setData(res);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return <div className="text-slate-500 py-12 text-center">Đang tải dữ liệu Dashboard...</div>;
  }

  const s = data?.stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard tổng quan</h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi nhanh số nhóm, kho ảnh phòng, mẫu content và kết quả đăng tin thực tế.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" /> Làm mới
          </button>
          <Link
            to="/campaigns/new"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            <PlusCircle className="w-4 h-4" /> Tạo chiến dịch mới
          </Link>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Tổng nhóm đã lưu</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{s?.total_groups ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">{s?.favorite_groups ?? 0} nhóm yêu thích</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Nhóm chiến dịch gần nhất</span>
            <Send className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{s?.selected_groups_latest_campaign ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">{s?.queued_posts ?? 0} đang chờ đăng</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Đăng thành công</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600 mt-2">{s?.success_posts ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">Đã xác nhận từ Facebook</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Đang chờ duyệt</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-600 mt-2">{s?.pending_approval_posts ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">Chờ quản trị viên nhóm</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Đăng thất bại</span>
            <XCircle className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-2xl font-bold text-red-600 mt-2">{s?.failed_posts ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">Xem lỗi chi tiết bên dưới</div>
        </div>
      </div>

      {/* Resource Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/images" className="bg-white p-4 rounded-xl border border-slate-200 hover:border-blue-300 transition flex items-center gap-4">
          <div className="p-3 rounded-lg bg-blue-50 text-blue-600">
            <FolderOpen className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm text-slate-500">Kho hình ảnh phòng</div>
            <div className="text-lg font-semibold text-slate-900">
              {s?.total_folders ?? 0} thư mục • {s?.total_images ?? 0} ảnh
            </div>
          </div>
        </Link>

        <Link to="/contents" className="bg-white p-4 rounded-xl border border-slate-200 hover:border-blue-300 transition flex items-center gap-4">
          <div className="p-3 rounded-lg bg-emerald-50 text-emerald-600">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm text-slate-500">Kho mẫu Content</div>
            <div className="text-lg font-semibold text-slate-900">{s?.total_contents ?? 0} mẫu tin đăng</div>
          </div>
        </Link>

        <Link to="/settings" className="bg-white p-4 rounded-xl border border-slate-200 hover:border-blue-300 transition flex items-center gap-4">
          <div className="p-3 rounded-lg bg-indigo-50 text-indigo-600">
            <Send className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm text-slate-500">Meta Graph API Pages</div>
            <div className="text-lg font-semibold text-slate-900">{s?.connected_pages ?? 0} Trang đã kết nối</div>
          </div>
        </Link>
      </div>

      {/* Recent Campaigns & Recent Posts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Chiến dịch gần đây</h2>
            <Link to="/posting" className="text-xs font-medium text-blue-600 hover:underline">
              Mở trang Đăng bài
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data?.recent_campaigns.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">Chưa có chiến dịch nào.</div>
            ) : (
              data?.recent_campaigns.map((c) => {
                const badge = STATUS_BADGE[c.status] || { label: c.status, cls: 'bg-slate-100 text-slate-700' };
                return (
                  <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <Link to={`/posting?campaign=${c.id}`} className="font-medium text-slate-900 hover:text-blue-600 truncate block">
                        {c.name}
                      </Link>
                      <div className="text-xs text-slate-500 mt-1">
                        {formatDateTime(c.created_at)} • {c.success_count}/{c.total_items} thành công
                        {c.pending_approval_count > 0 ? ` • ${c.pending_approval_count} chờ duyệt` : ''}
                        {c.failed_count > 0 ? ` • ${c.failed_count} lỗi` : ''}
                      </div>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium shrink-0 ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Kết quả đăng bài mới nhất</h2>
            <Link to="/history" className="text-xs font-medium text-blue-600 hover:underline">
              Xem toàn bộ lịch sử
            </Link>
          </div>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {data?.recent_posts.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">Chưa có lịch sử đăng bài.</div>
            ) : (
              data?.recent_posts.map((item) => {
                const badge = STATUS_BADGE[item.status] || { label: item.status, cls: 'bg-slate-100 text-slate-700' };
                return (
                  <div key={item.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-sm text-slate-900 truncate">{item.target_name}</div>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {item.campaign_name} • {item.content_title}
                    </div>
                    {item.post_url && (
                      <a
                        href={item.post_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                      >
                        Mở bài viết đã đăng <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {item.error_message && (
                      <div className="text-xs text-red-600 bg-red-50 px-2.5 py-1.5 rounded border border-red-100">
                        Lỗi: {item.error_message}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
