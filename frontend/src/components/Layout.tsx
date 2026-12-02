import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Images,
  FileText,
  Users,
  PlusCircle,
  Send,
  History,
  Settings,
  Building2,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/images', label: 'Quản lý hình ảnh', icon: Images },
  { to: '/contents', label: 'Quản lý Content', icon: FileText },
  { to: '/groups', label: 'Facebook Groups', icon: Users },
  { to: '/campaigns/new', label: 'Tạo chiến dịch', icon: PlusCircle },
  { to: '/posting', label: 'Đăng bài', icon: Send },
  { to: '/history', label: 'Lịch sử đăng bài', icon: History },
  { to: '/settings', label: 'Cài đặt & Kết nối', icon: Settings },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 text-slate-100 flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shadow-sm">
            <Building2 className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="font-bold text-base tracking-tight text-white">RoomPost AI</div>
            <div className="text-xs text-slate-400">Hỗ trợ CTV đăng tin trọ</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-400 space-y-1">
          <div className="font-medium text-slate-300">Tuân thủ chính sách Meta</div>
          <p className="leading-relaxed">
            Không lưu mật khẩu Facebook. Hỗ trợ Meta Graph API cho Page &amp; Hỗ trợ đăng nhanh cho Group.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 overflow-auto">
        <div className="max-w-7xl mx-auto p-6">{children}</div>
      </main>
    </div>
  );
};
