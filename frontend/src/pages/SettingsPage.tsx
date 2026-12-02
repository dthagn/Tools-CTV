import React, { useEffect, useState } from 'react';
import { ShieldCheck, AlertTriangle, CheckCircle2, Trash2, RefreshCw, Terminal } from 'lucide-react';
import { apiRequest, formatDateTime } from '../api/client';
import type { ConnectedPage } from '../types';

interface LogEntry {
  timestamp: string;
  level: string;
  module: string;
  message: string;
}

export const SettingsPage: React.FC = () => {
  const [metaAppId, setMetaAppId] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [tokenMasked, setTokenMasked] = useState('');
  const [secretMasked, setSecretMasked] = useState('');
  const [graphVersion, setGraphVersion] = useState('v21.0');
  const [defaultDelay, setDefaultDelay] = useState(30);
  const [maxPostsPerHour, setMaxPostsPerHour] = useState(15);
  const [pages, setPages] = useState<ConnectedPage[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadSettings = async () => {
    try {
      const [sRes, lRes] = await Promise.all([
        apiRequest<any>('/api/settings'),
        apiRequest<{ logs: LogEntry[] }>('/api/settings/logs?limit=50'),
      ]);
      const st = sRes.settings;
      setMetaAppId(st.meta_app_id || '');
      setHasToken(st.has_access_token);
      setTokenMasked(st.access_token_masked || '');
      setSecretMasked(st.app_secret_masked || '');
      setGraphVersion(st.graph_api_version || 'v21.0');
      setDefaultDelay(st.default_delay_seconds || 30);
      setMaxPostsPerHour(st.max_posts_per_hour || 15);
      setPages(sRes.connected_pages || []);
      setLogs(lRes.logs || []);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          meta_app_id: metaAppId,
          meta_app_secret: metaAppSecret,
          meta_access_token: metaAccessToken,
          graph_api_version: graphVersion,
          default_delay_seconds: defaultDelay,
          max_posts_per_hour: maxPostsPerHour,
        }),
      });
      setMetaAppSecret('');
      setMetaAccessToken('');
      setMessage('Đã lưu cấu hình. Token & Secret được mã hóa AES-256-GCM an toàn trên máy.');
      loadSettings();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleTestMeta = async () => {
    setTesting(true);
    setError('');
    setTestResult(null);
    try {
      const res = await apiRequest('/api/settings/test-meta', {
        method: 'POST',
        body: JSON.stringify({ access_token: metaAccessToken || undefined }),
      });
      setTestResult(res);
      setMetaAccessToken('');
      loadSettings();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setTesting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Xóa Meta Access Token và danh sách Trang đã kết nối?')) return;
    await apiRequest('/api/settings/meta-token', { method: 'DELETE' });
    setTestResult(null);
    setMessage('Đã ngắt kết nối Meta API.');
    loadSettings();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cài đặt tài khoản &amp; Kết nối Meta Graph API</h1>
        <p className="text-sm text-slate-500 mt-1">
          Kết nối chính thức qua Meta Graph API (không bao giờ yêu cầu mật khẩu Facebook). Token được mã hóa AES-256-GCM.
        </p>
      </div>

      {/* Honest Meta API Capability Banner */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-950 space-y-1 leading-relaxed">
          <div className="font-bold text-sm">Thông tin chính thức về Meta Graph API đối với Facebook Groups</div>
          <p>
            • <strong>Facebook Groups API (<code>publish_to_groups</code>)</strong> đã bị Meta <strong>ngừng hỗ trợ vĩnh viễn từ ngày 22/04/2024</strong> trên mọi phiên bản Graph API. Do đó không ứng dụng chính thống nào được phép đăng tự động trực tiếp vào Facebook Group qua API.
          </p>
          <p>
            • <strong>Facebook Pages API (<code>pages_manage_posts</code>, <code>pages_show_list</code>)</strong> vẫn được Meta hỗ trợ chính thức — bạn có thể kết nối Token bên dưới để đăng tự động nhiều ảnh và hẹn giờ lên Facebook Page.
          </p>
          <p>
            • Với <strong>Facebook Groups</strong>, RoomPost AI sử dụng chế độ <strong>Hỗ trợ đăng nhanh (Assisted-Manual)</strong>: mở đúng nhóm, copy sẵn nội dung chuẩn và mở sẵn thư mục ảnh phòng để bạn xác nhận đăng thật trên Facebook mà không vi phạm chính sách.
          </p>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {message && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{message}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Settings Form */}
        <form onSubmit={handleSave} className="lg:col-span-7 bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" /> Cấu hình Meta Graph API (Mã hóa AES-256-GCM)
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Meta App ID</label>
              <input
                type="text"
                value={metaAppId}
                onChange={(e) => setMetaAppId(e.target.value)}
                placeholder="VD: 123456789012345"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phiên bản Graph API</label>
              <input
                type="text"
                value={graphVersion}
                onChange={(e) => setGraphVersion(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Meta App Secret {secretMasked ? `(Đã lưu: ${secretMasked})` : ''}
            </label>
            <input
              type="password"
              value={metaAppSecret}
              onChange={(e) => setMetaAppSecret(e.target.value)}
              placeholder="Nhập để cập nhật (để trống nếu giữ nguyên)"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Meta User / Page Access Token {hasToken ? `(Đã mã hóa: ${tokenMasked})` : ''}
            </label>
            <textarea
              rows={3}
              value={metaAccessToken}
              onChange={(e) => setMetaAccessToken(e.target.value)}
              placeholder="Dán Access Token lấy từ Meta Graph API Explorer (cần quyền pages_show_list, pages_manage_posts)"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Khoảng nghỉ mặc định giữa các nhóm (giây)</label>
              <input
                type="number"
                min={5}
                max={3600}
                value={defaultDelay}
                onChange={(e) => setDefaultDelay(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Giới hạn khuyến nghị (bài / giờ)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={maxPostsPerHour}
                onChange={(e) => setMaxPostsPerHour(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              Lưu cấu hình
            </button>
            <button
              type="button"
              onClick={handleTestMeta}
              disabled={testing}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Đang kiểm tra Meta API...' : 'Kiểm tra & Đồng bộ Meta API'}
            </button>
            {hasToken && (
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1 px-3 py-2 text-sm font-medium bg-red-50 text-red-700 rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" /> Xóa Token
              </button>
            )}
          </div>

          {testResult?.ok && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Kết nối Meta Graph API thành công: {testResult.profile?.name} (ID: {testResult.profile?.id})
              </div>
              <div>Đã đồng bộ {testResult.pages?.length || 0} Facebook Page có quyền quản lý.</div>
              {testResult.pages_warning && <div className="text-amber-700">{testResult.pages_warning}</div>}
            </div>
          )}
        </form>

        {/* Connected Pages */}
        <div className="lg:col-span-5 bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-900">Facebook Pages đã đồng bộ ({pages.length})</h2>
          {pages.length === 0 ? (
            <div className="text-sm text-slate-500 py-8 text-center">
              Chưa có Facebook Page nào được kết nối. Nhập Meta Access Token và bấm &quot;Kiểm tra &amp; Đồng bộ Meta API&quot;.
            </div>
          ) : (
            <div className="space-y-2">
              {pages.map((p) => (
                <div key={p.page_id} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="font-medium text-sm text-slate-900">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    ID: {p.page_id} • {p.category || 'Page'}
                  </div>
                  <div className="text-xs text-emerald-700 mt-1">
                    {p.can_publish ? '✓ Có quyền đăng bài qua Meta Graph API' : 'Chưa đủ quyền CREATE_CONTENT'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* System Logs */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-slate-600" /> Nhật ký hệ thống (Logging kiểm tra lỗi)
          </div>
          <button onClick={loadSettings} className="text-xs text-blue-600 hover:underline cursor-pointer">
            Tải lại log
          </button>
        </div>
        <div className="bg-slate-950 text-slate-200 p-4 font-mono text-xs max-h-64 overflow-y-auto space-y-1">
          {logs.length === 0 ? (
            <div className="text-slate-500">Chưa có log nào.</div>
          ) : (
            logs.map((l, idx) => (
              <div key={idx} className="leading-relaxed">
                <span className="text-slate-500">[{formatDateTime(l.timestamp)}]</span>{' '}
                <span className={l.level === 'ERROR' ? 'text-red-400' : l.level === 'WARN' ? 'text-amber-400' : 'text-emerald-400'}>
                  [{l.level}]
                </span>{' '}
                <span className="text-blue-300">[{l.module}]</span> {l.message}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
