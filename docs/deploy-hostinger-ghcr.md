# Deploy Hostinger Docker với GHCR

Tài liệu này là contract vận hành cho production của Lumiere Explorer. GitHub Actions build image từ source, push image lên GHCR, sau đó Hostinger Docker Manager pull đúng image theo commit SHA. Hostinger không build source code trên VPS.

## Kiến trúc production

```text
GitHub Actions
  -> ghcr.io/${WIKIEXPLORER_GHCR_OWNER}/lumiere-explorer-frontend:<commit-sha>
  -> ghcr.io/${WIKIEXPLORER_GHCR_OWNER}/lumiere-explorer-backend:<commit-sha>
  -> Hostinger Docker Manager + docker-compose.yml
       https://lumiere.example.com/api/* -> backend:4000
       https://lumiere.example.com/*     -> frontend:3000
       lumiere_explorer_data                 -> /var/lib/lumiere-explorer
```

Container backend được giới hạn `mem_limit: 768m` trong `docker-compose.yml`. Upload và download đều stream từ đĩa nên lúc chạy bình thường backend dùng khoảng 200 MB. Nếu `docker inspect` cho thấy `OOMKilled=true`, xem log và `docker stats` trước khi nâng giới hạn. Log ứng dụng tự xoay vòng khi đạt 10 MB và giữ 5 file cũ trong `logs/` của volume.

Frontend build đã đóng gói `WIKIEXPLORER_NEXT_PUBLIC_API_URL=/api`. Vì vậy browser dùng cùng domain cho API, session cookie không cần phụ thuộc một API hostname khác. Không đổi biến này ở runtime để mong đổi API origin; muốn đổi origin phải build image mới.

## 1. Chuẩn bị GitHub

Workflow nằm ở `.github/workflows/docker-cicd.yml`.

Khi dùng file production với Compose thủ công, đặt biến `PROD_ENV_FILE` trỏ tới file đó rồi truyền rõ `--env-file`:

```bash
docker compose --env-file "$PROD_ENV_FILE" -f docker-compose.yml config
docker compose --env-file "$PROD_ENV_FILE" -f docker-compose.yml pull
docker compose --env-file "$PROD_ENV_FILE" -f docker-compose.yml up -d --no-build
```

File tham chiếu production nằm ở [`.env.production.example`](../.env.production.example). Có thể copy thành `.env.production` để dùng khi thao tác Compose thủ công. File `.env.production` thật đã được Git ignore; không commit file này sau khi điền secret. Với workflow tự động, đưa các giá trị nhạy cảm vào GitHub Secrets và các giá trị không nhạy cảm vào GitHub Variables theo danh sách bên dưới.

### Secrets

Tạo trong GitHub repository → Settings → Secrets and variables → Actions → Secrets:

- `HOSTINGER_API_KEY`: API key dùng bởi action chính thức `hostinger/deploy-on-vps@v2`.
- `WIKIEXPLORER_AUTH_SECRET`: secret dài, ngẫu nhiên cho production.
- `WIKIEXPLORER_RESEND_API_KEY`: API key gửi email OTP production.
- `WIKIEXPLORER_EMAIL_FROM`: sender đã được xác minh trên Resend.

### Variables

Tạo trong cùng khu vực → Variables:

- `HOSTINGER_VM_ID`: VM ID của Hostinger VPS.
- `WIKIEXPLORER_HOSTINGER_DOMAIN`: hostname đầy đủ, ở môi trường này là `lumiere.example.com`, không có `https://` và không có path.
- `WIKIEXPLORER_HOSTINGER_DEPLOY_ENABLED`: đặt `true` chỉ sau khi đã hoàn tất lần deploy thủ công và kiểm tra domain.
- `WIKIEXPLORER_ADMIN_EMAILS`: danh sách email admin, phân tách bằng dấu phẩy.
- `WIKIEXPLORER_TRUST_PROXY_HOPS`: tùy chọn; mặc định `1` cho đúng một hop Traefik được kiểm soát. Chỉ đổi khi topology thực tế đã được kiểm tra.
- `WIKIEXPLORER_OTP_RATE_*`: tùy chọn để điều chỉnh cửa sổ và ngưỡng chống abuse OTP; production luôn áp dụng các lớp rate limit, cooldown và giới hạn thử OTP.

Workflow thực hiện:

- Pull request: cài dependency, typecheck, backend test, build và Playwright E2E. Không push image, không dùng production secret.
- Push vào `main`: chạy quality gate, build hai image và push tag commit SHA cùng tag `main` lên GHCR.
- Deploy Hostinger chỉ chạy khi push vào `main` và `WIKIEXPLORER_HOSTINGER_DEPLOY_ENABLED=true`.
- Manual `workflow_dispatch` có thể deploy revision của `main` sau khi chọn `deploy=true`.
- Nếu một push bị chặn sau quality gate nhưng cần khôi phục image/deploy cho đúng revision, chỉ dùng `publish_only=true` cùng `deploy=true` trong `workflow_dispatch`. Đây là đường khôi phục có chủ đích; quality gate mặc định của pull request và push thường vẫn giữ nguyên, và phải chạy quality đầy đủ trước khi coi release là đạt.
- Quality gate cũng chạy `docker compose config` bằng file production reference để bắt lỗi biến môi trường, image và route trước khi publish.

Image names:

```text
ghcr.io/${WIKIEXPLORER_GHCR_OWNER}/lumiere-explorer-frontend:<commit-sha>
ghcr.io/${WIKIEXPLORER_GHCR_OWNER}/lumiere-explorer-backend:<commit-sha>
```

Nếu repository hoặc owner khác, workflow tự dùng `github.repository_owner`; Compose được truyền `WIKIEXPLORER_GHCR_OWNER` tương ứng.

## 2. Chuẩn bị Hostinger Docker Manager

Hostinger Docker Manager cần có VPS Docker template và external network `traefik-proxy`. Network này do project Traefik của Hostinger quản lý, không được tạo hoặc xóa từ Compose của Lumiere Explorer. Backend phải chỉ reachable qua một hop Traefik được kiểm soát; Compose mặc định `WIKIEXPLORER_TRUST_PROXY_HOPS=1` để rate limit dùng địa chỉ client do hop đó chuyển tiếp, và workflow truyền giá trị GitHub Variable này nếu đã được cấu hình. Nếu topology có thêm proxy hoặc backend bị expose trực tiếp, không dùng giá trị `1` cho tới khi cập nhật theo chuỗi hop thực tế.

### DNS và domain

Tạo A record cho `WIKIEXPLORER_HOSTINGER_DOMAIN` trỏ tới IP VPS. Traefik dùng các label trong Compose để route domain và xin TLS với resolver `letsencrypt`.

### GHCR credential

Nếu package GHCR là private:

1. Tạo GitHub token chỉ có quyền đọc package, tối thiểu `read:packages`.
2. Vào Hostinger VPS → Docker Manager → Credentials → + Credential.
3. Chọn registry GitHub, nhập GitHub username và token.
4. Đảm bảo credential có quyền đọc cả hai package `lumiere-explorer-frontend` và `lumiere-explorer-backend`.

Không đưa token này vào repository, Compose file hoặc GitHub workflow. Nếu package được đặt public, vẫn không đưa secret vào image; chỉ cần cân nhắc rõ yêu cầu riêng tư của Lumiere Explorer.

Nếu repository GitHub là private và dùng Hostinger Action để lấy Compose từ URL, cấu hình deploy key theo hướng dẫn Docker Manager của Hostinger trước khi bật tự động deploy.

## 3. Lần deploy đầu tiên

Trước khi bật auto deploy:

1. Push source lên GitHub và chờ workflow quality cùng publish hoàn tất.
2. Kiểm tra hai package GHCR đã có tag commit SHA.
3. Mở Hostinger VPS → Docker Manager → Compose → Compose from URL hoặc Compose manually.
4. Dùng file [`docker-compose.yml`](../docker-compose.yml) của cùng commit đã publish.
5. Khai báo các biến Compose sau, không ghi giá trị thật vào Git:

```text
WIKIEXPLORER_GHCR_OWNER=<github-owner>
WIKIEXPLORER_IMAGE_TAG=<commit-sha>
WIKIEXPLORER_TRAEFIK_HOST=lumiere.example.com
WIKIEXPLORER_AUTH_SECRET=<random-production-secret>
WIKIEXPLORER_ADMIN_EMAILS=admin@lumiere.example.com
WIKIEXPLORER_RESEND_API_KEY=<resend-api-key>
WIKIEXPLORER_EMAIL_FROM=Lumiere Explorer <explorer@lumiere.example.com>
WIKIEXPLORER_TRUST_PROXY_HOPS=1
```

6. Deploy project với tên `lumiere-explorer`.
7. Chờ `backend` healthy rồi kiểm tra route public.
8. Khi domain, registry, email OTP và backup đã được kiểm tra, đặt `WIKIEXPLORER_HOSTINGER_DEPLOY_ENABLED=true` để push `main` tự publish và redeploy.

### Toàn bộ biến trong Docker Manager

Danh sách environment của project Hostinger nên khớp đầy đủ với file
`.env.production.example` và payload deploy trong workflow. Các biến dưới đây
được truyền theo từng lần deploy; giá trị không nhạy cảm có default ổn định,
nhưng không dùng placeholder `CHANGE_ME` trên production:

```text
NODE_ENV=production
WIKIEXPLORER_NEXT_PUBLIC_API_URL=/api
WIKIEXPLORER_FRONTEND_ORIGIN=https://lumiere.example.com
WIKIEXPLORER_BACKEND_PORT=4000
WIKIEXPLORER_GHCR_OWNER=<github-owner>
WIKIEXPLORER_IMAGE_TAG=<commit-sha>
WIKIEXPLORER_TRAEFIK_HOST=lumiere.example.com
WIKIEXPLORER_DATA_DIR=/var/lib/lumiere-explorer
WIKIEXPLORER_AUTH_SECRET=<random-production-secret>
WIKIEXPLORER_ADMIN_EMAILS=admin@lumiere.example.com
WIKIEXPLORER_RESEND_API_KEY=<resend-api-key>
WIKIEXPLORER_EMAIL_FROM=Lumiere Explorer <explorer@lumiere.example.com>
WIKIEXPLORER_EXPOSE_DEV_OTP=false
WIKIEXPLORER_TRUST_PROXY_HOPS=1
WIKIEXPLORER_OTP_RATE_WINDOW_MS=900000
WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT=3
WIKIEXPLORER_OTP_REQUEST_IP_LIMIT=20
WIKIEXPLORER_OTP_VERIFY_IP_EMAIL_LIMIT=10
WIKIEXPLORER_OTP_RATE_MAX_BUCKETS=10000
```

`WIKIEXPLORER_AUTH_SECRET`, `WIKIEXPLORER_RESEND_API_KEY` và
`WIKIEXPLORER_EMAIL_FROM` phải được giữ dưới dạng secret trong GitHub/Hostinger;
không copy chúng vào repository hoặc log. `WIKIEXPLORER_NEXT_PUBLIC_API_URL`
được dùng lúc build frontend, còn `WIKIEXPLORER_GHCR_OWNER` và
`WIKIEXPLORER_IMAGE_TAG` dùng để Compose pull đúng image; các biến này vẫn nên
được giữ trong environment của project để lần cập nhật thủ công không bị thiếu.

Compose không map port backend ra host. Cả frontend và backend đi qua `traefik-proxy`; chỉ Traefik dùng port public `80/443`. Kiểm tra điều này trước khi bật auto deploy; nếu có đường truy cập trực tiếp tới `backend:4000`, đặt `WIKIEXPLORER_TRUST_PROXY_HOPS=0` và xử lý lại topology trước khi phát hành.

## 4. Kiểm tra sau deploy

Chạy từ máy có DNS tới VPS:

```bash
curl -fsS https://lumiere.example.com/api/health
curl -fsS https://lumiere.example.com/api/health/ready
```

Sau đó kiểm tra thủ công:

- `/` hiển thị landing page.
- `/explorer/` là entry point thống nhất: hiển thị form OTP khi chưa có session.
- OTP production tới mailbox kiểm thử và đăng nhập thành công.
- Với hai client khác nhau qua hostname Traefik, rate limit OTP dùng hai bucket IP riêng; header forwarding giả mạo từ client không được tự tin cậy.
- `/explorer/login/` vẫn giữ form OTP cho deep link trực tiếp.
- `/explorer/` hiển thị workspace sau đăng nhập.
- Admin upload một flow thử nghiệm, mở, tải xuống và kiểm tra dữ liệu vẫn còn sau restart container.
- Docker Manager hiển thị cả hai container `healthy` và không có loop restart.

### Nếu `/api/*` trả 404 từ frontend

Nếu log Traefik báo `the service "lumiere-explorer-backend@docker" does not
exist`, kiểm tra bản Compose đang được lưu trong Hostinger Docker Manager.
Backend phải có label khai báo rõ service port:

```yaml
traefik.http.services.lumiere-explorer-backend.loadbalancer.server.port=4000
```

Thiếu label này có thể khiến router API không tạo được service backend dù
image và container vẫn healthy; request `/api/*` khi đó rơi sang frontend và
trả 404. Đây là dấu hiệu Compose đã lưu trên Hostinger lệch với
`docker-compose.yml` trong repository.

Giữ lại bản sao Compose hiện tại, bổ sung label vào bản đang lưu trên
Hostinger, rồi kiểm tra và cập nhật project:

```bash
docker compose --env-file "$PROD_ENV_FILE" -f docker-compose.yml config --quiet
docker compose --env-file "$PROD_ENV_FILE" -f docker-compose.yml up -d --no-build
```

Sau đó xác nhận lại cả `/api/health` và `/api/health/ready`. Không dùng
`docker compose down -v` và không xóa named volume để xử lý lỗi route.

Provider chấp nhận request không đồng nghĩa email đã vào inbox. Chỉ đánh dấu delivery production hoàn tất sau khi kiểm tra inbox và spam của mailbox được phê duyệt.

## 5. Update và rollback

Mỗi image được tag bằng commit SHA. Rollback an toàn là đưa `WIKIEXPLORER_IMAGE_TAG` về SHA đã biết là tốt rồi chọn Update/Deploy lại Compose project. Nếu thao tác qua SSH:

```bash
docker compose pull frontend backend
docker compose up -d --no-build
```

Không chạy `docker compose down -v`. Named volume `lumiere_explorer_data` chứa SQLite, `.archify`/legacy `.zip` flow, dữ liệu giải nén, payload khôi phục nội bộ, chỉ mục tìm kiếm, audit và log ứng dụng. Trước lần deploy đầu tiên, trước thay đổi schema lớn hoặc trước restore workspace, tạo và kiểm tra backup toàn workspace; không xóa volume để xử lý lỗi image. Schema knowledge-core được bootstrap additive/idempotent, nhưng backup đã xác minh vẫn là điểm rollback chính.

Nếu deploy mới lỗi health check, giữ nguyên volume, xem log backend/frontend trong Docker Manager, sau đó rollback về SHA trước đó. Không đánh dấu release thành công chỉ vì image đã push được lên GHCR.

## 6. Nguồn provider

- [Hostinger Docker Manager](https://www.hostinger.com/support/12040815-how-to-deploy-your-first-container-with-hostinger-docker-manager/)
- [Hostinger Traefik projects](https://www.hostinger.com/support/connecting-multiple-docker-compose-projects-using-traefik-in-hostinger-docker-manager/)
- [Hostinger private registry credentials](https://www.hostinger.com/support/how-to-add-credentials-for-a-private-registry-in-docker-manager/)
- [Hostinger GitHub Action](https://github.com/hostinger/deploy-on-vps)
