import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Play,
  Pause,
  RotateCcw,
  Copy,
  FolderOpen,
  ExternalLink,
  CheckCircle2,
  Clock,
  XCircle,
  SkipForward,
  Check,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, formatDateTime, STATUS_BADGE } from '../api/client';
import type { Campaign, CampaignItem } from '../types';

export const PostingPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('campaign') || '');
  const [activeCampaign, setActiveCampaign] = useState<Campaign | null>(null);
  const [items, setItems] = useState<CampaignItem[]>([]);

  // Assisted-manual confirmation inputs
  const [postUrlInput, setPostUrlInput] = useState('');
  const [errorReasonInput, setErrorReasonInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadCampaigns = async () => {
    try {
      const res = await apiRequest<{ campaigns: Campaign[] }>('/api/campaigns');
      setCampaigns(res.campaigns);
      if (!selectedId && res.campaigns.length > 0) {
        setSelectedId(res.campaigns[0].id);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  const loadDetail = async (id: string) => {
    if (!id) return;
    try {
      const res = await apiRequest<{ campaign: Campaign; items: CampaignItem[] }>(`/api/campaigns/${id}`);
      setActiveCampaign(res.campaign);
      setItems(res.items);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadCampaigns();
  }, []);

  useEffect(() => {
    if (selectedId) {
      setSearchParams({ campaign: selectedId }, { replace: true });
      loadDetail(selectedId);
    }
  }, [selectedId]);

  // Poll while campaign is running so Meta API progress updates in real time
  useEffect(() => {
    if (!selectedId || activeCampaign?.status !== 'running') return;
    const t = setInterval(() => {
      loadDetail(selectedId);
    }, 2500);
    return () => clearInterval(t);
  }, [selectedId, activeCampaign?.status]);

  // Safe pacing countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleStart = async () => {
    if (!selectedId) return;
    setError('');
    try {
      const res = await apiRequest<{ campaign: Campaign; items: CampaignItem[] }>(`/api/campaigns/${selectedId}/start`, {
        method: 'POST',
      });
      setActiveCampaign(res.campaign);
      setItems(res.items);
      setMessage('Đã bắt đầu / tiếp tục chạy chiến dịch.');
      loadCampaigns();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handlePause = async () => {
    if (!selectedId) return;
    try {
      const res = await apiRequest<{ campaign: Campaign; items: CampaignItem[] }>(`/api/campaigns/${selectedId}/pause`, {
        method: 'POST',
      });
      setActiveCampaign(res.campaign);
      setItems(res.items);
      setMessage('Đã tạm dừng chiến dịch.');
      loadCampaigns();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleRetryFailed = async (switchToAssisted: boolean) => {
    if (!selectedId) return;
    setError('');
    try {
      const res = await apiRequest<{ retried: number; campaign: Campaign; items: CampaignItem[] }>(
        `/api/campaigns/${selectedId}/retry-failed`,
        {
          method: 'POST',
          body: JSON.stringify({ switch_to_assisted: switchToAssisted }),
        }
      );
      setActiveCampaign(res.campaign);
      setItems(res.items);
      setMessage(`Đang thử lại ${res.retried} mục bị lỗi.`);
      loadCampaigns();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleConfirm = async (item: CampaignItem, outcome: 'success' | 'pending_approval' | 'failed' | 'skipped') => {
    if (!selectedId) return;
    setError('');
    try {
      const res = await apiRequest<{ campaign: Campaign; items: CampaignItem[] }>(
        `/api/campaigns/${selectedId}/items/${item.id}/confirm`,
        {
          method: 'POST',
          body: JSON.stringify({
            outcome,
            post_url: outcome === 'success' ? postUrlInput : '',
            error_message: outcome === 'failed' ? errorReasonInput || 'Không có quyền đăng hoặc bị quản trị viên từ chối' : '',
          }),
        }
      );
      setActiveCampaign(res.campaign);
      setItems(res.items);
      setPostUrlInput('');
      setErrorReasonInput('');
      setCopied(false);
      if (outcome === 'success' || outcome === 'pending_approval') {
        setCooldown(res.campaign.delay_seconds || 0);
      }
      loadCampaigns();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleCopyContent = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenImages = async (itemId: string) => {
    if (!selectedId) return;
    try {
      await apiRequest(`/api/campaigns/${selectedId}/items/${itemId}/open-images`, { method: 'POST' });
      setMessage('Đã mở thư mục chứa đúng bộ ảnh phòng trên Windows Explorer.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const activeAssistedItem = items.find((i) => i.status === 'awaiting_user_action');
  const completedCount = activeCampaign
    ? activeCampaign.success_count + activeCampaign.failed_count + activeCampaign.pending_approval_count + activeCampaign.skipped_count
    : 0;
  const progressPct =
    activeCampaign && activeCampaign.total_items > 0
      ? Math.round((completedCount / activeCampaign.total_items) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Đăng bài &amp; Hàng đợi chiến dịch</h1>
          <p className="text-sm text-slate-500 mt-1">
            Điều khiển tiến độ chiến dịch theo thời gian thực. Một mục lỗi không làm dừng các mục còn lại.
          </p>
        </div>
        <Link
          to="/campaigns/new"
          className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          + Tạo chiến dịch mới
        </Link>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {message && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{message}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Campaign list */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 overflow-hidden h-fit">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900 flex items-center justify-between">
            <span>Danh sách chiến dịch ({campaigns.length})</span>
            <button onClick={loadCampaigns} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {campaigns.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">Chưa có chiến dịch nào.</div>
            ) : (
              campaigns.map((c) => {
                const badge = STATUS_BADGE[c.status] || STATUS_BADGE.draft;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`p-4 cursor-pointer transition ${
                      selectedId === c.id ? 'bg-blue-50 border-l-4 border-l-blue-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-sm text-slate-900 truncate">{c.name}</div>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {formatDateTime(c.created_at)} • {c.success_count}/{c.total_items} thành công
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Campaign Control & Queue */}
        <div className="lg:col-span-8 space-y-5">
          {!activeCampaign ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 text-sm">
              Chọn một chiến dịch bên trái hoặc tạo chiến dịch mới để bắt đầu đăng bài.
            </div>
          ) : (
            <>
              {/* Control Header */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{activeCampaign.name}</h2>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Nghỉ an toàn: {activeCampaign.delay_seconds}s • Tổng {activeCampaign.total_items} mục
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeCampaign.status !== 'running' ? (
                      <button
                        onClick={handleStart}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                        {activeCampaign.status === 'paused' ? 'Tiếp tục' : 'Bắt đầu chạy'}
                      </button>
                    ) : (
                      <button
                        onClick={handlePause}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-amber-500 text-white rounded-lg hover:bg-amber-600 cursor-pointer"
                      >
                        <Pause className="w-4 h-4" /> Tạm dừng
                      </button>
                    )}

                    {activeCampaign.failed_count > 0 && (
                      <button
                        onClick={() => handleRetryFailed(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-slate-800 text-white rounded-lg hover:bg-slate-900 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" /> Thử lại mục lỗi ({activeCampaign.failed_count})
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
                    <span>
                      Tiến độ: {completedCount}/{activeCampaign.total_items} ({progressPct}%)
                    </span>
                    <span>
                      ✓ {activeCampaign.success_count} thành công • ⏳ {activeCampaign.pending_approval_count} chờ duyệt • ✕{' '}
                      {activeCampaign.failed_count} lỗi
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-600 transition-all" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
              </div>

              {/* Active Assisted-Manual Posting Assistant */}
              {activeAssistedItem && (
                <div className="bg-indigo-50/70 border-2 border-indigo-300 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                        Đang chuẩn bị đăng (Hỗ trợ đăng nhanh - Tuân thủ Meta)
                      </span>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5">{activeAssistedItem.target_name}</h3>
                    </div>
                    {cooldown > 0 && (
                      <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                        Khuyến nghị chờ {cooldown}s để tránh spam nhóm
                      </span>
                    )}
                  </div>

                  {/* Quick 3-step action buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      onClick={() => handleCopyContent(activeAssistedItem.content_body)}
                      className="flex items-center justify-center gap-2 py-2.5 px-3 bg-white border border-indigo-300 text-indigo-900 rounded-lg font-medium text-sm hover:bg-indigo-100 cursor-pointer"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      {copied ? 'Đã copy nội dung!' : '1. Copy nội dung'}
                    </button>

                    <button
                      onClick={() => handleOpenImages(activeAssistedItem.id)}
                      disabled={!activeAssistedItem.folder_id}
                      className="flex items-center justify-center gap-2 py-2.5 px-3 bg-white border border-indigo-300 text-indigo-900 rounded-lg font-medium text-sm hover:bg-indigo-100 disabled:opacity-40 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4" />
                      2. Mở thư mục ảnh ({activeAssistedItem.images?.length || 0})
                    </button>

                    <a
                      href={activeAssistedItem.target_url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-center gap-2 py-2.5 px-3 bg-blue-600 text-white rounded-lg font-medium text-sm hover:bg-blue-700"
                    >
                      <ExternalLink className="w-4 h-4" />
                      3. Mở nhóm Facebook
                    </a>
                  </div>

                  {/* Matched content & images preview */}
                  <div className="bg-white p-3.5 rounded-lg border border-indigo-200 space-y-3">
                    <div className="text-xs font-semibold text-slate-500">
                      Mẫu tin: {activeAssistedItem.content_title}
                    </div>
                    <div className="text-sm text-slate-800 whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {activeAssistedItem.content_body}
                    </div>
                    {activeAssistedItem.images && activeAssistedItem.images.length > 0 && (
                      <div className="flex items-center gap-2 overflow-x-auto pt-2 border-t border-slate-100">
                        {activeAssistedItem.images.map((img) => (
                          <img key={img.id} src={img.url} alt="" className="w-16 h-16 rounded-lg object-cover border shrink-0" />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Step 4: Honest Real Confirmation */}
                  <div className="bg-white p-4 rounded-lg border border-indigo-200 space-y-3">
                    <div className="text-xs font-semibold text-slate-700">
                      4. Xác nhận kết quả thực tế sau khi bấm Đăng trên Facebook:
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Dán link bài viết đã đăng thành công (nếu có)"
                        value={postUrlInput}
                        onChange={(e) => setPostUrlInput(e.target.value)}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        placeholder="Lý do lỗi (nếu nhóm khóa đăng / không có quyền)"
                        value={errorReasonInput}
                        onChange={(e) => setErrorReasonInput(e.target.value)}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => handleConfirm(activeAssistedItem, 'success')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Đã đăng thành công
                      </button>
                      <button
                        onClick={() => handleConfirm(activeAssistedItem, 'pending_approval')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-white rounded-lg hover:bg-amber-600 cursor-pointer"
                      >
                        <Clock className="w-4 h-4" /> Đang chờ duyệt
                      </button>
                      <button
                        onClick={() => handleConfirm(activeAssistedItem, 'failed')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" /> Thất bại / Không quyền
                      </button>
                      <button
                        onClick={() => handleConfirm(activeAssistedItem, 'skipped')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4" /> Bỏ qua
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Queue Table */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
                  Hàng đợi chi tiết ({items.length} mục)
                </div>
                <div className="divide-y divide-slate-100">
                  {items.map((item, idx) => {
                    const badge = STATUS_BADGE[item.status] || STATUS_BADGE.queued;
                    return (
                      <div key={item.id} className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-medium text-sm text-slate-900">
                            #{idx + 1} • {item.target_name}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              {item.posting_method === 'meta_graph_api' ? 'Meta API' : 'Hỗ trợ thủ công'}
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </div>
                        </div>
                        <div className="text-xs text-slate-500">
                          Content: {item.content_title} • {item.images?.length || 0} ảnh
                        </div>
                        {item.post_url && (
                          <a
                            href={item.post_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                          >
                            Xem bài đăng: {item.post_url} <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {item.error_message && (
                          <div className="text-xs text-red-700 bg-red-50 px-3 py-1.5 rounded border border-red-100">
                            {item.error_message}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
