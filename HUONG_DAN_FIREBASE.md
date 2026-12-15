# Hướng dẫn cài đặt Firebase cho Trang Quản Trị (admin.html)

## Bước 1: Tạo Firebase Project
1. Truy cập [Firebase Console](https://console.firebase.google.com/) và đăng nhập Google.
2. Bấm **Add project** (hoặc **Create a project**) → đặt tên (ví dụ: `audiotruyen-web`) → bấm **Continue** → tắt hoặc giữ Google Analytics tùy ý → **Create project**.

## Bước 2: Bật đăng nhập Email/Mật khẩu (Authentication)
1. Ở menu bên trái, chọn **Build** → **Authentication** → bấm **Get started**.
2. Trong tab **Sign-in method**, chọn **Email/Password** → bật **Enable** → bấm **Save**.
3. Chuyển sang tab **Users** → bấm **Add user**:
   - Nhập Email và Mật khẩu tài khoản Admin của riêng bạn (chỉ dùng tài khoản này để đăng nhập `admin.html`).

## Bước 3: Tạo cơ sở dữ liệu Firestore
1. Ở menu bên trái, chọn **Build** → **Firestore Database** → bấm **Create database**.
2. Chọn khu vực gần Việt Nam (ví dụ `asia-southeast1` - Singapore) → bấm **Next**.
3. Chọn **Start in production mode** → bấm **Create**.

## Bước 4: Cài đặt Firestore Security Rules
1. Trong **Firestore Database**, chuyển sang tab **Rules**.
2. Dán nội dung từ file `firestore.rules` (thay `YOUR_ADMIN_EMAIL@gmail.com` bằng đúng email Admin bạn vừa tạo ở Bước 2):
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /stories/{storyId} {
         allow read: if true;
         allow write: if request.auth != null
                      && request.auth.token.email == "YOUR_ADMIN_EMAIL@gmail.com";
       }
     }
   }
   ```
3. Bấm **Publish** để lưu.

## Bước 5: Lấy cấu hình Firebase dán vào `config.js`
1. Bấm vào biểu tượng bánh răng ⚙️ bên cạnh **Project Overview** → chọn **Project settings**.
2. Kéo xuống mục **Your apps** → bấm biểu tượng Web `</>` → đặt tên app (vd: `AudioTruyen Web`) → bấm **Register app**.
3. Copy đoạn `firebaseConfig` hiện ra (gồm `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
4. Mở file `config.js` và điền `FIREBASE_CONFIG` cùng `ADMIN_EMAIL`:
   ```js
   window.APP_CONFIG = {
     YOUTUBE_API_KEY: "AIzaSy...",
     PLAYLIST_CACHE_HOURS: 24,
     FIREBASE_CONFIG: {
       apiKey: "...",
       authDomain: "...",
       projectId: "...",
       storageBucket: "...",
       messagingSenderId: "...",
       appId: "..."
     },
     ADMIN_EMAIL: "email-admin-cua-ban@gmail.com",
   };
   ```
5. Lưu `config.js` lại và truy cập `http://localhost:3000/admin.html` để đăng nhập quản trị!
