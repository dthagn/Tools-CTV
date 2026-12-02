# RoomPost AI – Công cụ Quản lý & Hỗ trợ Đăng tin Phòng trọ lên Facebook

**RoomPost AI** là ứng dụng web chạy cục bộ (Local Web App) hỗ trợ CTV kinh doanh phòng trọ quản lý hình ảnh từng phòng, lưu trữ/nhập nhiều mẫu content quảng cáo, quản lý danh sách hội nhóm Facebook, tạo chiến dịch đăng bài theo hàng đợi và theo dõi lịch sử/báo cáo thực tế.

---

## 1. Phân tích khả năng tích hợp Facebook / Meta hiện tại

Trước khi thiết kế kiến trúc, hệ thống được đối chiếu với tài liệu Meta Graph API hiện hành:

| Khả năng | Trạng thái Meta chính thức | Cách RoomPost AI xử lý |
|---|---|---|
| **Đăng tự động vào Facebook Groups qua API** | **ĐÃ NGỪNG HỖ TRỢ VĨNH VIỄN** từ ngày **22/04/2024** (Meta đã gỡ bỏ hoàn toàn Groups API, bao gồm quyền `publish_to_groups` và `groups_access_member_info` trên mọi phiên bản Graph API). | **Không giả lập thành công**. Nếu người dùng chọn chế độ `Meta API` cho Group, hệ thống trả về thông báo lỗi thực tế. Chế độ khuyến nghị cho Group là **Hỗ trợ đăng nhanh (Assisted-Manual)**: mở đúng nhóm, copy sẵn nội dung chuẩn (không sửa giá/SĐT/địa chỉ) và mở ngay thư mục ảnh phòng trên Windows Explorer để người dùng xác nhận đăng thật trên Facebook. |
| **Đăng tự động vào Facebook Pages qua API** | **ĐƯỢC HỖ TRỢ CHÍNH THỨC** qua Meta Graph API (`v21.0+`) với quyền `pages_show_list` và `pages_manage_posts`. | Hỗ trợ kết nối Meta Access Token (mã hóa AES-256-GCM), đồng bộ danh sách Pages, tải nhiều ảnh (`published=false`), tạo bài đăng nhiều ảnh, hẹn giờ đăng và lưu `post_id` + `permalink_url` thật do Meta trả về. |
| **Bảo mật & Tuân thủ** | Không yêu cầu mật khẩu Facebook, không vượt CAPTCHA, không tự động tham gia nhóm, không lưu token dạng văn bản thuần. | Toàn bộ `Meta App Secret`, `User Access Token` và `Page Access Token` được mã hóa **AES-256-GCM** trước khi lưu vào SQLite. |

---

## 2. Kiến trúc & Cấu trúc dự án

- **Frontend (`frontend/`)**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons (giao diện tiếng Việt, 8 trang chức năng).
- **Backend (`backend/`)**: Node.js (v24+) + Express + `node:sqlite` (SQLite tích hợp sẵn, không cần biên dịch C++ trên Windows) + `multer` + `mammoth` (đọc DOCX) + `csv-parse` (đọc CSV) + `xlsx` (xuất Excel) + mã hóa `AES-256-GCM` + hệ thống hàng đợi chiến dịch (`postingQueue.js`) + ghi log JSON (`backend/logs/app.log`).

```text
Tools/
├── package.json                  # Script tiện ích chạy toàn dự án
├── README.md                     # Tài liệu hướng dẫn, kiến trúc & kiểm thử
├── backend/
│   ├── package.json
│   ├── data/                     # SQLite DB (roompost.db) & khóa mã hóa cục bộ (.secret.key)
│   ├── logs/                     # Nhật ký lỗi & hoạt động (app.log)
│   ├── storage/images/           # Kho lưu ảnh thật theo từng thư mục phòng
│   ├── tests/e2e.test.js         # Bộ kiểm thử tự động 9 luồng thực tế + restart persistence
│   └── src/
│       ├── server.js             # Express server (API + static uploads + phục vụ frontend build)
│       ├── db/database.js        # Khởi tạo schema SQLite (8 bảng)
│       ├── utils/crypto.js       # Mã hóa/giải mã AES-256-GCM
│       ├── utils/logger.js       # Structured logger
│       ├── services/
│       │   ├── facebookService.js # Kết nối Meta Graph API thật (Pages + kiểm tra giới hạn Groups)
│       │   └── postingQueue.js    # Quản lý hàng đợi đăng bài, cô lập lỗi, thử lại có kiểm soát
│       └── routes/
│           ├── images.js         # Module 1: Quản lý thư mục & hình ảnh phòng
│           ├── contents.js       # Module 2: Quản lý Content & import TXT/DOCX/CSV
│           ├── groups.js         # Module 3: Quản lý Facebook Groups (bulk URL, lọc, yêu thích)
│           ├── campaigns.js      # Module 4 & 5: Tạo chiến dịch & điều khiển hàng đợi đăng bài
│           ├── history.js        # Module 6: Dashboard, Lịch sử & xuất báo cáo CSV/Excel
│           └── settings.js       # Cài đặt Meta API, giới hạn an toàn & xem log
└── frontend/
    ├── package.json
    ├── dist/                     # Bản build production sẵn sàng chạy
    └── src/
        ├── App.tsx
        ├── api/client.ts
        ├── types.ts
        ├── components/Layout.tsx
        └── pages/
            ├── DashboardPage.tsx       # 1. Dashboard
            ├── ImagesPage.tsx          # 2. Quản lý hình ảnh
            ├── ContentsPage.tsx        # 3. Quản lý Content
            ├── GroupsPage.tsx          # 4. Quản lý Facebook Groups
            ├── CreateCampaignPage.tsx  # 5. Tạo chiến dịch
            ├── PostingPage.tsx         # 6. Đăng bài & Hàng đợi
            ├── HistoryPage.tsx         # 7. Lịch sử đăng bài & Xuất CSV/Excel
            └── SettingsPage.tsx        # 8. Cài đặt tài khoản & Kết nối Meta
```

---

## 3. Cơ sở dữ liệu (SQLite) & Cấu hình

- **Đường dẫn mặc định**: `backend/data/roompost.db` (tự động khởi tạo khi chạy lần đầu, chế độ `WAL` + `FOREIGN KEY`).
- **8 bảng dữ liệu**: `image_folders`, `images`, `contents`, `fb_groups`, `campaigns`, `campaign_items`, `connected_pages`, `settings`.
- **Biến môi trường tùy chọn**:
  - `PORT`: Cổng chạy Backend (mặc định `4000`).
  - `ROOMPOST_DB_PATH`: Đường dẫn tùy chỉnh cho tệp SQLite.
  - `ROOMPOST_ENCRYPTION_KEY`: Khóa mã hóa riêng cho Token (nếu không đặt, hệ thống tự sinh khóa 256-bit lưu cục bộ tại `backend/data/.secret.key`).

---

## 4. Hướng dẫn cài đặt và chạy ứng dụng

### Yêu cầu hệ thống
- **Node.js v22.5+ / v24+** (đã kiểm thử trên Node.js `v24.13.0`).

### Bước 1: Cài đặt thư viện (nếu chưa cài)
```powershell
npm run install:all
```

### Bước 2: Chạy ứng dụng

**Cách A – Chạy nhanh 1 lệnh (Khuyên dùng cho sử dụng thực tế hàng ngày):**
Build giao diện một lần (đã build sẵn trong `frontend/dist`) rồi chạy Backend phục vụ cả API lẫn giao diện web tại `http://localhost:4000`:
```powershell
npm run start:backend
```
Sau đó mở trình duyệt truy cập: **http://localhost:4000**

**Cách B – Chạy chế độ phát triển (Dev mode với Hot Reload):**
Mở 2 terminal riêng:
```powershell
# Terminal 1 (Backend - cổng 4000)
npm run dev:backend

# Terminal 2 (Frontend - cổng 5173, tự proxy /api & /uploads sang 4000)
npm run dev:frontend
```
Truy cập **http://localhost:5173**.

---

## 5. Hướng dẫn kết nối Facebook (Meta Graph API cho Facebook Pages)

> **Lưu ý**: Ứng dụng **không bao giờ yêu cầu mật khẩu Facebook** của bạn.

1. Truy cập [Meta for Developers](https://developers.facebook.com/) → Tạo ứng dụng loại **Business** hoặc **Other**.
2. Vào công cụ **Graph API Explorer**, chọn ứng dụng vừa tạo.
3. Cấp các quyền cần thiết cho Facebook Page:
   - `pages_show_list` (xem danh sách Trang bạn quản lý)
   - `pages_manage_posts` (đăng bài và ảnh lên Trang)
   - `pages_read_engagement` (đọc liên kết bài viết sau khi đăng)
4. Nhấn **Generate Access Token** (nên đổi sang Long-Lived Token nếu dùng lâu dài).
5. Mở RoomPost AI → trang **Cài đặt & Kết nối** (`/settings`) → dán `Meta App ID` và `Access Token` → nhấn **Kiểm tra & Đồng bộ Meta API**.
6. Các Facebook Page hợp lệ sẽ tự động đồng bộ và xuất hiện trong trang **Tạo chiến dịch**.

---

## 6. Danh sách API / Quyền Meta còn thiếu & Giới hạn kỹ thuật thực tế

### Quyền Meta còn thiếu / không còn tồn tại
1. **`publish_to_groups` & `groups_access_member_info`**: Đã bị Meta khai tử vĩnh viễn từ **22/04/2024**. Không thể xin duyệt lại qua App Review.
2. **App Review của Meta cho `pages_manage_posts`**: Nếu chỉ dùng cho tài khoản Admin/Developer của Meta App thì chạy được ngay ở chế độ Development; để phân phối cho nhiều người dùng khác ngoài App cần qua quy trình Meta App Review (Business Verification).

### Giới hạn kỹ thuật thực tế
1. **Không đăng tự động hoàn toàn vào Facebook Group**: Do giới hạn chính thức của Meta, người dùng cần thao tác xác nhận đăng cuối cùng trên Facebook thông qua luồng **Hỗ trợ đăng nhanh** (1 click copy nội dung + 1 click mở thư mục ảnh + 1 click mở nhóm + xác nhận kết quả).
2. **Tốc độ đăng & Chống spam**: Facebook giới hạn tần suất đăng bài của từng tài khoản và từng nhóm. Hệ thống tích hợp bộ đếm khoảng nghỉ an toàn (`delay_seconds`) giữa các nhóm để người dùng tự kiểm soát nhịp đăng.
3. **Ứng dụng chạy cục bộ trên máy tính**: Chức năng "Mở thư mục ảnh trên máy" sử dụng Windows Explorer cục bộ (`explorer.exe`), hoạt động khi chạy Backend trực tiếp trên máy người dùng.

---

## 7. Chạy kiểm thử tự động (End-to-End Test)

```powershell
npm run test:e2e
```
Bộ kiểm thử xác minh đầy đủ: Upload nhiều ảnh, đổi tên/sắp xếp, tạo & import Content (TXT/CSV) giữ nguyên văn bản gốc, nhập hàng loạt URL nhóm & lọc trùng, tạo chiến dịch & ghép đúng ảnh-content, xử lý lỗi trung thực khi gọi API vào Group, thử lại sang Hỗ trợ đăng thủ công, mã hóa Token, xuất CSV/Excel và **khởi động lại server để kiểm tra bảo toàn dữ liệu 100%**.
