export async function apiRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { 'Content-Type': 'application/json', ...(options.headers as Record<string, string>) };

  const res = await fetch(path, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const msg = typeof data === 'object' && data?.error ? data.error : `Lỗi HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Nháp', cls: 'bg-slate-100 text-slate-700' },
  running: { label: 'Đang chạy', cls: 'bg-blue-100 text-blue-700' },
  paused: { label: 'Tạm dừng', cls: 'bg-amber-100 text-amber-800' },
  completed: { label: 'Hoàn thành', cls: 'bg-emerald-100 text-emerald-700' },
  completed_with_errors: { label: 'Hoàn thành (có lỗi)', cls: 'bg-orange-100 text-orange-800' },

  queued: { label: 'Trong hàng đợi', cls: 'bg-slate-100 text-slate-600' },
  processing: { label: 'Đang đăng API...', cls: 'bg-blue-100 text-blue-700' },
  awaiting_user_action: { label: 'Sẵn sàng đăng', cls: 'bg-indigo-100 text-indigo-700' },
  success: { label: 'Thành công', cls: 'bg-emerald-100 text-emerald-700' },
  pending_approval: { label: 'Chờ duyệt', cls: 'bg-amber-100 text-amber-800' },
  failed: { label: 'Thất bại', cls: 'bg-red-100 text-red-700' },
  skipped: { label: 'Đã bỏ qua', cls: 'bg-slate-200 text-slate-600' },

  chua_dang: { label: 'Chưa đăng', cls: 'bg-slate-100 text-slate-700' },
  da_dang: { label: 'Đã đăng', cls: 'bg-emerald-100 text-emerald-700' },
  cho_duyet: { label: 'Chờ duyệt', cls: 'bg-amber-100 text-amber-800' },
  loi: { label: 'Lỗi / Không quyền', cls: 'bg-red-100 text-red-700' },
};

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
