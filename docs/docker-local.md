# Chạy Lumiere Explorer bằng Docker local

Tài liệu này dành cho việc chạy Lumiere Explorer từ source trên máy cá nhân. File [`docker-compose.yml`](../docker-compose.yml) vẫn dành cho production dùng image GHCR và Traefik; local dùng [`docker-compose.local.yml`](../docker-compose.local.yml).

## Yêu cầu

- Docker Desktop hoặc Docker Engine có Docker Compose v2.
- Kho source đã checkout đầy đủ.

## Khởi động

Từ thư mục gốc của repository:

```bash
docker compose -f docker-compose.local.yml config
docker compose -f docker-compose.local.yml up --build -d
```

### OrbStack

Để chạy bằng OrbStack, kiểm tra Docker context trước khi build:

```bash
docker context ls
docker context use orbstack
docker compose -f docker-compose.local.yml config
docker compose -f docker-compose.local.yml up --build -d
```

Stack dùng lại volume có tên `lumiere_explorer_data`; không cần và không được
dùng `docker compose down -v` khi chỉ rebuild source. Sau khi khởi động, kiểm
tra riêng container health và readiness:

```bash
docker compose -f docker-compose.local.yml ps
curl -fsS http://localhost:4000/api/health/ready
curl -fsS http://localhost:3000/
```

Mở [http://localhost:3000](http://localhost:3000). Hai service local là:

- `frontend`: Next.js, host port `3000`.
- `backend`: NestJS, host port `4000`.

Frontend được build với `WIKIEXPLORER_NEXT_PUBLIC_API_URL=http://localhost:4000/api` để trình duyệt gọi backend trực tiếp. Backend không cần Resend trong local mode; OTP được tạo cố định là `A8K4M2` và tài khoản admin mặc định là `admin@lumiere.example.com`. Trong `NODE_ENV=development`, rate limit OTP và giới hạn năm lần thử của một challenge được bỏ qua để test local không bị chặn; cooldown gửi lại mã 60 giây vẫn được backend và frontend áp dụng để tránh tạo nhiều mã liên tiếp. Các lớp chống brute-force còn lại vẫn bắt buộc ở production.

File `.archify` và PDF có thể tải tối đa 512 MB; Markdown vẫn giới hạn 2 MB.
Folder drop được đọc đệ quy, giữ relative path và upload độc lập từng File
Archify/PDF/Markdown.
Upload một File, nhiều Files hoặc Folder đều đi qua cùng modal; File đơn có
preview cục bộ, còn multi-File/Folder hiển thị relative path và trạng thái từng
File. Folder đích được lấy từ vị trí Explorer đang mở hoặc vùng Finder nhận
thao tác kéo thả và không thể đổi trong modal; modal chỉ hiển thị danh sách File,
preview tạm và trạng thái queue. Chọn email/role ở góc trên để mở trang
`/profile`; mọi user có thể đổi tên hiển thị/avatar nhưng email đăng nhập bị
khóa. Explorer luôn dùng dark mode và không có nút đổi theme. Từ biểu tượng **Cài đặt** trong Dock,
admin mở **Sao lưu** và **Khôi phục** trong cửa sổ kiểu macOS; **Người dùng**
được chọn mặc định, còn **Quản trị nâng cao** chứa Người dùng và Nhật ký.
Trash là vùng hệ thống mở từ biểu tượng **Thùng rác** trong Dock; admin mở được, còn member không thấy biểu tượng và không thể truy cập. Giao diện Trash dùng lưới icon đồng nhất như Finder, chỉ hiển thị cấp hiện tại và có path **Thùng rác → Folder** cùng Back/Forward để điều hướng. Thứ tự cây, đường dẫn gốc và quan hệ `parentId`/`categoryId` vẫn được giữ để xoá cả Folder vẫn có thể khôi phục hoặc xoá vĩnh viễn đúng phạm vi. Nhấp chuột phải vào từng mục để chọn **Khôi phục** hoặc **Xoá vĩnh viễn**. Nhật ký hiển thị dạng
terminal, ghi actor của mọi user action được audit nhưng chỉ admin đọc được.
Folder/File bị đưa vào Trash vẫn nằm trong volume để có thể khôi phục;
chỉ **Xoá vĩnh viễn** hoặc **Làm trống Trash** mới dọn payload lưu trữ.

## Kiểm tra và log

```bash
docker compose -f docker-compose.local.yml ps
docker compose -f docker-compose.local.yml logs -f backend frontend
```

Health check của backend là `/api/health`; health check của frontend kiểm tra trang `/`. Backend ghi log ứng dụng vào volume tại `/var/lib/lumiere-explorer/logs/lumiere-explorer.log.txt`.

## Dừng và dữ liệu

```bash
docker compose -f docker-compose.local.yml down
```

Lệnh trên chỉ dừng và xóa container, dữ liệu vẫn nằm trong volume `lumiere_explorer_data`. Volume này cũng chứa các bảng chỉ mục tìm kiếm, audit và payload khôi phục nội bộ dưới `flows/.versions/`/`documents/.versions/`. Chỉ dùng lệnh sau khi muốn xóa toàn bộ SQLite, File upload, File PDF/Markdown, file giải nén, dữ liệu khôi phục nội bộ và log local:

```bash
docker compose -f docker-compose.local.yml down -v
```

## Thay đổi cấu hình local

Compose nhận biến môi trường từ shell hoặc file `.env` ở thư mục gốc. Các biến thường dùng:

```bash
export WIKIEXPLORER_AUTH_SECRET="a-long-local-secret-that-you-replace"
export WIKIEXPLORER_ADMIN_EMAILS="admin@lumiere.example.com"
export WIKIEXPLORER_FRONTEND_PORT=3000
export WIKIEXPLORER_BACKEND_HOST_PORT=4000
export WIKIEXPLORER_FRONTEND_ORIGIN="http://localhost:3000,http://127.0.0.1:3000"
export WIKIEXPLORER_NEXT_PUBLIC_API_URL="http://localhost:4000/api"
docker compose -f docker-compose.local.yml up --build -d
```

Nếu đổi `WIKIEXPLORER_FRONTEND_PORT` hoặc `WIKIEXPLORER_BACKEND_HOST_PORT`, phải cập nhật đồng thời `WIKIEXPLORER_FRONTEND_ORIGIN` và `WIKIEXPLORER_NEXT_PUBLIC_API_URL`, sau đó build lại frontend vì URL API được nhúng lúc build image. Nếu muốn dùng Resend thay cho OTP local, đặt `WIKIEXPLORER_BACKEND_NODE_ENV=production`, `WIKIEXPLORER_EXPOSE_DEV_OTP=false`, `WIKIEXPLORER_RESEND_API_KEY` và `WIKIEXPLORER_EMAIL_FROM` hợp lệ trước khi khởi động.

Không dùng `docker compose down -v` như một cách xử lý lỗi thông thường; volume chứa dữ liệu người dùng local và không thể khôi phục sau khi bị xóa nếu chưa có backup.

## Schema, kiểm tra và rollback an toàn

Backend tạo các bảng `content_versions`, `audit_events`, `wiki_search_index` và FTS5 một cách additive/idempotent khi khởi động. Migration tương thích tự động loại bỏ các cột `description` cũ khỏi Folder, File và search index, giữ nguyên các hàng dữ liệu còn lại; backup cũ có metadata `description` vẫn được đọc nhưng field này không còn được trả về hoặc lưu trong API/database mới. Bootstrap không đọc lại hoặc ghi đè archive active; chỉ mục có thể rebuild sau startup hoặc sau restore backup. Trước khi thử thay đổi schema, restore hoặc test có khả năng xóa dữ liệu, hãy tạo và kiểm tra một backup workspace:

```bash
docker compose -f docker-compose.local.yml exec backend sh -lc 'test -f /var/lib/lumiere-explorer/lumiere-explorer.sqlite'
docker compose -f docker-compose.local.yml exec backend sh -lc 'ls -la /var/lib/lumiere-explorer/flows /var/lib/lumiere-explorer/documents'
```

Nếu bản build mới gặp lỗi migration, restore hoặc health check, giữ nguyên volume và container logs, không chạy `down -v`. Dừng stack, quay về image/source đã biết là tốt, rồi khởi động lại cùng volume:

```bash
docker compose -f docker-compose.local.yml down
docker compose -f docker-compose.local.yml up -d
```

Đối với backup workspace, chọn **Khôi phục** trong Explorer và xác nhận toàn bộ workspace. Backup/restore 1.0 không có bước chọn phạm vi; toàn bộ Folder và Files trong file sẽ thay thế nội dung hiện tại. Không xóa thủ công `flows/.versions/` hoặc `documents/.versions/` để xử lý lỗi vì các file này được tham chiếu bởi `content_versions` và vẫn được giữ để tương thích dữ liệu cũ.
