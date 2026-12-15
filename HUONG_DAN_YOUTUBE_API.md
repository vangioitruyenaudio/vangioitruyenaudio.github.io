# Hướng dẫn tạo & giới hạn YouTube Data API v3 Key

## Bước 1: Tạo Project trên Google Cloud
1. Truy cập [Google Cloud Console](https://console.cloud.google.com/) và đăng nhập bằng tài khoản Google của bạn.
2. Ở thanh trên cùng bên cạnh logo Google Cloud, bấm vào **Select a project** → **New Project**.
3. Đặt tên project (ví dụ: `AudioTruyen-Web`) → bấm **Create**.
4. Đợi vài giây rồi chọn project vừa tạo.

## Bước 2: Bật YouTube Data API v3
1. Mở menu `☰` bên trái → chọn **APIs & Services** → **Library**.
2. Tìm kiếm từ khóa: `YouTube Data API v3`.
3. Bấm vào **YouTube Data API v3** → bấm nút **Enable**.

## Bước 3: Tạo API Key
1. Vào **APIs & Services** → **Credentials**.
2. Bấm **+ CREATE CREDENTIALS** ở trên cùng → chọn **API key**.
3. Copy chuỗi API Key vừa hiện ra.

## Bước 4: Giới hạn API Key (Rất quan trọng để bảo mật)
Bấm vào **Edit API key** (hoặc bấm vào tên key vừa tạo) và cấu hình 2 mục sau:

### 1. Giới hạn theo tên miền (Application restrictions)
- Chọn **Websites** (HTTP referrers).
- Bấm **ADD** để thêm các địa chỉ web được phép dùng key này:
  - Khi chạy thử trên máy: `http://localhost:3000/*` (và `http://127.0.0.1:3000/*`).
  - Khi đưa lên web thật (ví dụ tên miền của bạn): `https://ten-mien-cua-ban.com/*` và `https://*.ten-mien-cua-ban.com/*`.

### 2. Giới hạn theo API (API restrictions)
- Chọn **Restrict key**.
- Trong danh sách dropdown, tick chọn duy nhất **YouTube Data API v3** → bấm **OK**.
- Bấm **Save** ở cuối trang (có thể mất 1–5 phút để Google áp dụng).

## Bước 5: Dán Key vào code
1. Mở file `config.js` trong thư mục dự án.
2. Thay `"YOUR_YOUTUBE_API_KEY"` bằng key bạn vừa tạo:
   ```js
   window.APP_CONFIG = {
     YOUTUBE_API_KEY: "AIzaSy...",
     PLAYLIST_CACHE_HOURS: 24,
     FIREBASE_CONFIG: null,
     ADMIN_EMAIL: "",
   };
   ```
3. Lưu lại file và tải lại trang web để thử nhập link playlist YouTube.
