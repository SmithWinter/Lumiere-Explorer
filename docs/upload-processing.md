# Luồng xử lý upload và download

Tài liệu này mô tả cách Lumiere Explorer nhận, kiểm tra, lưu và trả về File (Archify, PDF, Markdown, ảnh). Hệ thống được thiết kế theo hai mục tiêu:

- **Bộ nhớ backend không tăng theo kích thước File.** File được ghi xuống đĩa ngay khi nhận, được kiểm tra trực tiếp trên đĩa và được trả về bằng stream.
- **Chịu được mạng chậm hoặc chập chờn.** Trình duyệt gửi File thành từng chunk và có thể gửi tiếp từ byte cuối cùng đã lưu. Mỗi File chỉ phải upload một lần.

Mã nguồn chính:

- [`apps/api/src/uploads/`](../apps/api/src/uploads/): API `/api/uploads`, admission, lease và dọn dẹp.
  - Giới hạn: [`upload-policy.ts`](../apps/api/src/uploads/upload-policy.ts).
  - Phiên upload: [`upload-sessions.service.ts`](../apps/api/src/uploads/upload-sessions.service.ts).
  - Admission: [`upload-admission.service.ts`](../apps/api/src/uploads/upload-admission.service.ts).
  - Dọn dẹp: [`upload-cleanup.service.ts`](../apps/api/src/uploads/upload-cleanup.service.ts).
- [`apps/api/src/common/staged-upload.ts`](../apps/api/src/common/staged-upload.ts): File tạm của route multipart cũ và hàm `moveFileExclusive`.
- [`apps/api/src/common/stored-file-response.ts`](../apps/api/src/common/stored-file-response.ts) và [`content-disposition.ts`](../apps/api/src/common/content-disposition.ts): trả File bằng `res.sendFile`.
- [`apps/api/src/wiki/zip/zip.service.ts`](../apps/api/src/wiki/zip/zip.service.ts): kiểm tra và giải nén Archify theo stream.
- [`apps/api/src/wiki/files/archify/html-head-injector.ts`](../apps/api/src/wiki/files/archify/html-head-injector.ts): chèn điều khiển zoom vào HTML đang được stream.
- [`apps/web/lib/wiki-upload.ts`](../apps/web/lib/wiki-upload.ts) và [`apps/web/lib/wiki-operation-busy.ts`](../apps/web/lib/wiki-operation-busy.ts): client upload resumable và cơ chế retry khi server bận.

## 1. Tổng quan

```mermaid
flowchart TD
    A[Chọn File trong Explorer] --> B[POST /api/uploads<br/>kind, fileName, size]
    B -->|413 / 507 / 503| X[Báo lỗi hoặc chờ Retry-After]
    B --> C[uploadId, chunkBytes = 4 MiB]
    C --> D[PUT /api/uploads/:id<br/>Upload-Offset + chunk 4 MiB]
    D -->|mất mạng / 5xx / 503| R[Chờ 1, 3, 5, 10, 20, 30, 60 giây<br/>HEAD lấy offset rồi gửi tiếp]
    R --> D
    D -->|đủ byte| E[Gọi route nghiệp vụ với uploadId]
    E --> F[flows/inspect, flows, PUT flows/:id,<br/>documents, folder item, database/inspect]
    F --> G[Kiểm tra DTO, trùng tên, gate<br/>rồi mới dùng File]
    G --> H[Kiểm tra trên đĩa, đưa vào kho,<br/>ghi SQLite, phiên bản, chỉ mục, audit]
    H --> I[Giải phóng upload sau khi commit]
```

Các route nghiệp vụ vẫn nhận trường `file` multipart như trước (xem [mục 7](#7-route-multipart-cũ)). Explorer không dùng đường này nữa.

## 2. API `/api/uploads`

Mọi endpoint yêu cầu đăng nhập admin (`AuthGuard` và `AdminGuard`). Mỗi upload chỉ chủ của nó dùng được; admin khác gọi vào sẽ nhận 404.

| Method | Đường dẫn | Mô tả |
|---|---|---|
| `POST` | `/api/uploads` | Body JSON `{ kind: "archify" \| "document" \| "backup", fileName, size }`. Trả `201 { uploadId, chunkBytes: 4194304, offset: 0 }`. Lỗi: 400 (tên File không khớp `kind`), 413, 507, 503 kèm `Retry-After: 30`. |
| `HEAD` | `/api/uploads/:id` | Trả `Upload-Offset` (số byte đã lưu, lấy từ `stat`) và `Upload-Length`. |
| `PUT` | `/api/uploads/:id` | Header `Upload-Offset: <n>`, `Content-Type: application/offset+octet-stream`, body tối đa 8 MiB. Thành công: `204` kèm `Upload-Offset` mới. Sai offset: `409 { offset }`. Vượt kích thước: 413. |
| `POST` | `/api/uploads/:id/release` | Bỏ upload. Trả 204; không làm gì nếu upload đang được một route nghiệp vụ dùng. |
| `GET` | `/api/uploads/:id` | Luôn trả 405. Không có cách tải lại dữ liệu đã upload qua API này. |

Chi tiết lưu trữ:

- `uploadId` gồm 32 ký tự hex (`randomBytes(16)`). Id sai định dạng bị trả 400. Đường dẫn được resolve và kiểm tra phải nằm trong thư mục phiên.
- Dữ liệu nằm ở `WIKIEXPLORER_DATA_DIR/.uploads/sessions/<id>.bin`. Metadata nằm ở `<id>.json`, gồm `ownerId`, `kind`, `fileName`, `size`, `createdAt`.
- **Offset không được lưu riêng.** Server luôn lấy offset từ kích thước của `.bin`. Vì vậy khi mất kết nối giữa chừng, `HEAD` vẫn trả đúng số byte đã ghi.
- Body JSON không bị body parser đọc mất, vì `PUT` dùng content type riêng.
- `PUT` mới cho cùng một id sẽ huỷ writer cũ còn treo, nên resume không phải chờ timeout.

Thư mục `.uploads/` nằm cùng filesystem với `flows/` và `documents/`. Nhờ vậy, đưa File vào kho chỉ là tạo hard link, không phải chép lại 512 MB. Bộ sao lưu chỉ đọc `flows/` và `documents/`, nên `.uploads/` không bao giờ nằm trong bản sao lưu.

## 3. Admission: từ chối trước khi nhận byte

`UploadAdmissionService` kiểm tra lần lượt các điều kiện dưới đây, khi tạo upload và khi một upload đã ngừng lâu được gửi tiếp:

1. **Giới hạn theo `kind`** (vượt thì trả 413):
   - Archify và tài liệu: 512 MB.
   - Markdown: 2 MB.
   - Backup: `MAX_BACKUP_UPLOAD_BYTES`.
2. **Chỗ trống trên đĩa** (không đủ thì trả 507): dung lượng trống theo `statfs`, trừ phần các upload khác đã giữ chỗ, phải còn ít nhất `size + 200 MB + 512 MB`. Phần 200 MB dành cho việc giải nén Archify; phần 512 MB là khoảng dự phòng.
3. **Số upload đang chạy** (vượt thì trả 503 kèm `Retry-After: 30`): tối đa 2 cho mỗi admin và 3 trên toàn server. Một upload được tính là "đang chạy" nếu có request trong 10 phút gần nhất.

`statfs` được gọi trước. Bước kiểm tra và giữ chỗ sau đó chạy đồng bộ trong một lượt, nên hai request đến cùng lúc không thể cùng lọt qua. Phần giữ chỗ được trả lại khi upload xong, bị release, hết hạn, hoặc ngừng quá 10 phút.

Mỗi lần từ chối đều được ghi audit `upload.rejected`.

## 4. Lease: không mất File khi thao tác thất bại

Route nghiệp vụ **mượn** upload trong lúc xử lý. Nó chỉ dùng File sau khi đã qua kiểm tra DTO, kiểm tra trùng tên và gate. Cách xử lý upload sau đó tuỳ theo kết quả:

| Route | Thành công | Lỗi 4xx trước khi dùng File (trùng tên, gate bận, DTO) | File không hợp lệ | Lỗi 5xx |
|---|---|---|---|---|
| `POST /api/wiki/flows/inspect` | Giữ, để tạo sau | Giữ | Release | Giữ |
| `POST /api/wiki/flows`, `PUT /api/wiki/flows/:id`, `POST /api/wiki/documents`, folder item | Release sau khi commit DB | Giữ | Release | Giữ |
| `POST /api/wiki/database/inspect` | Release ngay (preview đã có bản riêng) | Giữ (kể cả sai mật khẩu) | Release | Giữ |

Nhờ đó:

- Khi trùng tên, modal hỏi ghi đè rồi gửi lại **cùng `uploadId`**, không phải upload lại.
- Nếu client timeout trong khi server vẫn làm xong, gửi lại cùng `uploadId` trong vòng 1 giờ sẽ nhận lại kết quả cũ, thay vì tạo bản trùng. Cơ chế idempotency này không áp dụng cho backup inspect.
- Hai thao tác dùng cùng một upload một lúc: thao tác thứ hai nhận 409. Upload chưa đủ byte trả `409 { offset }`. Sai `kind` trả 400.

## 5. Client trong Explorer

[`uploadResumable`](../apps/web/lib/wiki-upload.ts) gửi từng chunk tuần tự bằng XHR, để có thông tin tiến độ:

- **Gặp lỗi mạng, 408, 429, 5xx hoặc 503:** chờ lần lượt 1, 3, 5, 10, 20, 30, 60 giây (ưu tiên giá trị `Retry-After` nếu có). Trước mỗi lần thử lại, client gọi `HEAD` để lấy offset thật.
- **Không retry** với 507, 501 và 505.
- **Gặp 409:** nhảy tới offset mà server trả về.
- **Resume sau khi tải lại trang:** `uploadId` được lưu trong `localStorage` theo tên, kích thước, `lastModified` và `kind` của File. Chọn lại đúng File đó sẽ gửi tiếp từ chỗ đã dừng. Nếu `localStorage` bị chặn, client vẫn retry được trong trang nhưng không resume được sau khi tải lại.
- **Huỷ:** bấm huỷ sẽ dừng truyền và release upload. Đóng modal hoặc đổi File cũng huỷ upload đang chạy, hoặc release upload đã xong mà chưa dùng.
- **Giao diện:** hiện phần trăm, tốc độ, trạng thái "Đang thử lại…" và nút huỷ.

Timeout phía client:

- Request thông thường vẫn có timeout 15 giây.
- Truyền File không bị giới hạn tổng thời gian, vì mỗi chunk là một request riêng.
- Các thao tác xử lý lâu dùng `LONG_OPERATION_TIMEOUT_MS = 10 phút`: inspect, tạo hoặc thay Archify, folder item, inspect/prepare/restore backup.

Khi gate đang bận (một thao tác Archify hoặc backup khác đang chạy), backend trả `409 { code: "OPERATION_BUSY" }`. Client tự thử lại sau 5, 10, 20, rồi 40 giây và báo cho người dùng biết đang chờ. Lỗi 409 do trùng tên vẫn đi theo luồng hỏi ghi đè.

**Mạng chậm:** Traefik dùng chung có `readTimeout` mặc định 60 giây cho mỗi request. Với chunk 4 MiB, mỗi chunk cần tốc độ tối thiểu khoảng 70 KB/s. Chậm hơn mức này, chunk sẽ bị cắt và client gửi tiếp từ offset đã lưu.

## 6. Kiểm tra File trên đĩa

### Tài liệu: PDF, ảnh, Markdown

- **PDF và ảnh:** đọc 16 byte đầu để kiểm tra chữ ký (`%PDF-`, PNG, JPEG, GIF, WebP).
- **Markdown:** đọc tối đa 2 MB + 1 byte, kiểm tra UTF-8 hợp lệ và không chứa ký tự NUL.

File hợp lệ được đưa vào `documents/` bằng hard link, không ghi đè File có sẵn. Khi chọn ghi đè, `replaceDocumentFile` chuyển File cũ sang `.previous`, đưa File mới vào chỗ, và hoàn tác nếu có lỗi.

### Archify: kiểm tra và giải nén theo stream

```mermaid
sequenceDiagram
    autonumber
    participant C as Controller
    participant S as Service
    participant G as ExpensiveOperationGate
    participant Z as ZipService
    participant D as Đĩa (DATA_DIR)

    C->>S: createFlow(user, { title, uploadId hoặc file })
    S->>S: kiểm tra tên .archify, Folder, trùng tên
    S->>G: enter() (409 OPERATION_BUSY nếu bận)
    S->>Z: inspect(File nguồn)
    Z->>D: đọc chữ ký ZIP, EOCD (tối đa 64 KB cuối), central directory (tối đa 32 MB)
    S->>D: link File nguồn sang flows/id.archify
    S->>Z: extract(flows/id.archify, flows/.id.extracting)
    loop mỗi entry
        Z->>D: stream qua inflateRaw, kiểm tra kích thước + CRC (zlib.crc32), ghi File (wx)
    end
    Z->>Z: kiểm tra candidate.json (≤ 5 MB) và HTML Archify (256 KB đầu)
    S->>D: đổi tên thư mục giải nén thành flows/id/
    S->>S: SQLite, phiên bản, chỉ mục, audit
    S->>G: release()
```

Các quy tắc kiểm tra ZIP:

- Đúng chữ ký ZIP.
- Không hỗ trợ ZIP64 và entry mã hoá.
- Chỉ chấp nhận entry nén Deflate hoặc không nén.
- Không có symbolic link, đường dẫn `..`, đường dẫn tuyệt đối hay tên trùng.
- Tối đa 5.000 entry, tổng dung lượng sau giải nén không quá 200 MB.

RAM chỉ cần khoảng 1 MB cho mỗi lần đọc, cộng thêm `candidate.json` và 256 KB đầu của mỗi File HTML.

| Tình huống | Thông báo |
|---|---|
| Dữ liệu nén hỏng | Không thể giải nén tệp trong ZIP. |
| Kích thước sau giải nén khác manifest | Kích thước tệp sau khi giải nén không khớp manifest ZIP. |
| CRC sai | Checksum của tệp trong ZIP không khớp. |
| Local header không khớp, hoặc dữ liệu vượt quá cuối File | Dữ liệu tệp trong ZIP không hợp lệ. |

**Xem trước** (`POST /api/wiki/flows/inspect`) chạy đầy đủ các bước kiểm tra nhưng không ghi vào kho. HTML entrypoint chỉ được trả về trong `previewHtml` khi không quá 5 MB (`MAX_PREVIEW_HTML_BYTES`). File lớn hơn thì response có `previewHtml: null` và `previewTooLarge: true`, và modal hiện "Tệp quá lớn để xem trước". Upload vẫn được giữ để tạo File sau đó.

**Thay archive** (`PUT /api/wiki/flows/:id`) lưu phiên bản cũ, đưa File mới vào `flows/.id.op.archify`, giải nén vào thư mục tạm, rồi hoán đổi cả archive lẫn thư mục giải nén. Nếu có lỗi, mọi thứ được trả về trạng thái cũ.

**Upload Folder:** trình duyệt upload từng File bằng `uploadResumable`, mỗi lần một File, rồi gọi `items/:itemId { uploadId }`. Thời hạn của job được gia hạn mỗi khi có hoạt động. Job hết hạn sẽ release các upload của nó. Job nằm trong bộ nhớ nên mất khi backend restart.

## 7. Route multipart cũ

Các route nghiệp vụ vẫn nhận trường `file` multipart. Đường này dùng `stagedUploadStorage`: Multer ghi dần File xuống `WIKIEXPLORER_DATA_DIR/.uploads/upload-<uuid>.part`. Sau đó `StagedUploadCleanupInterceptor` xoá File tạm khi request kết thúc. Trước khi Multer đọc body, `MultipartUploadAdmissionGuard` áp dụng cùng admission với `/api/uploads`, dựa trên `Content-Length` cộng 1 MiB cho phần khung multipart. Khi từ chối, guard đóng kết nối (`Connection: close`).

Upload backup qua multipart (`POST /api/wiki/database/inspect`) vẫn ghi vào `.backup-imports/` như trước.

## 8. Download và xem File

```mermaid
flowchart LR
    A[GET documents/:id/content<br/>GET documents/:id/download<br/>GET flows/:id/download] --> B[Service tìm bản ghi,<br/>kiểm tra quyền và thùng rác]
    B -->|không có File| N[404]
    B --> C[sendStoredFile: res.sendFile<br/>root cố định, dotfiles deny]
    C -->|Range / If-Range| P[206 Partial Content]
    C -->|Range sai| Q[416]
    C --> E[200 toàn bộ File]
```

- **Cách trả File:** `res.sendFile` của Express stream thẳng từ đĩa và tự xử lý `Range`, `If-Range`, ETag và client huỷ giữa chừng. Trình xem PDF tải được từng phần của File lớn, không cần chờ tải hết.
- **Cache:** header luôn là `Cache-Control: private, no-store` kèm `X-Content-Type-Options: nosniff`. File nội bộ không được lưu trong cache của trình duyệt. ETag chỉ phục vụ `If-Range`.
- **Tên File:** `Content-Disposition` có cả `filename="…"` (bản ASCII an toàn) và `filename*=UTF-8''…` theo RFC 8187, nên tên tiếng Việt được giữ đúng. Ký tự điều khiển, kể cả CR/LF, bị loại bỏ.
- **Lỗi:** lỗi trước khi gửi header trả về đúng status (404, 403, 416 kèm `Content-Range`, 500). Lỗi sau khi đã gửi header thì đóng kết nối. Cả hai trường hợp đều được ghi log qua `FileLoggerService`.
- **Trang xem Archify** (`GET /api/wiki/flows/:id/view`): HTML entrypoint được stream thay vì đọc cả vào RAM.
  - Với `controls=zoom`, `HtmlHeadInjector` chèn style điều khiển zoom ngay trước `</head>` đầu tiên, kể cả khi `</head>` bị cắt giữa hai chunk.
  - Nếu HTML đã có điều khiển, hoặc đã đọc quá 1 MB mà chưa thấy `</head>`, injector để HTML đi qua nguyên vẹn.
  - Khi có chèn, response không có `Content-Length` và dùng chunked transfer.
  - CSP `sandbox allow-scripts` được giữ nguyên.
- **Backup** (`/api/wiki/database/export…`) vẫn stream như trước.

`RequestLogInterceptor` ghi log khi response kết thúc, nên status trong log là status thật (206, 304, 416…). Các chunk `PUT`/`PATCH` tới `/api/uploads/` không được ghi log từng request.

## 9. Dọn dẹp

`UploadCleanupService` chạy khi backend khởi động và sau đó mỗi giờ một lần:

- **Phiên upload:** xoá phiên không hoạt động quá 24 giờ và không có lease, dù đã upload xong hay chưa. Tuổi của phiên tính theo lần ghi mới nhất, nên phiên đang nhận chunk không bị xoá. File `.json` bị xoá trước, rồi đến `.bin`.
- **File mồ côi:** xoá `.bin` không có `.json` đi kèm và ngược lại, nếu cũ hơn 24 giờ. Lỗi `ENOENT` được bỏ qua. Mỗi File được xử lý riêng, nên một lỗi không làm hỏng cả lượt.
- **File staging của Archify (chỉ chạy khi khởi động):** xoá `flows/.<id>.<op>.staged|extracting|archify` cũ hơn 1 giờ mà không có bản ghi trong DB, tức phần còn lại sau một lần backend bị sập.

Ngoài ra, mỗi lần backend khởi động, `main.ts` gọi `clearStagedUploads()` để xoá các File tạm `.part` mà route multipart còn để lại.

## 10. Giới hạn và timeout

| Giới hạn | Giá trị | Áp dụng ở |
|---|---|---|
| Kích thước upload Archify, tài liệu | 512 MB | admission, Multer, service, `ZipService` |
| Markdown | 2 MB | admission, `validateMarkdownContent` |
| Chunk do client gửi | 4 MiB (server nhận tối đa 8 MiB) | `/api/uploads` |
| Upload đang chạy | 2 mỗi admin, 3 toàn server | admission |
| Chỗ trống tối thiểu còn lại | `size + 200 MB + 512 MB` | admission |
| Tổng dung lượng giải nén Archify | 200 MB | central directory và từng entry |
| Số entry ZIP | 5.000 | central directory |
| `candidate.json` | 5 MB | `ZipService` |
| HTML trả về khi xem trước | 5 MB | `MAX_PREVIEW_HTML_BYTES` |
| Thao tác Archify hoặc backup đồng thời | 1 | `ExpensiveOperationGate` (409 `OPERATION_BUSY`) |
| Phiên upload không hoạt động | 24 giờ | `UploadCleanupService` |
| `keepAliveTimeout` / `headersTimeout` của server | 95 s / 100 s | `main.ts` (dài hơn thời gian giữ kết nối rảnh của Traefik) |
| Timeout request thường / thao tác dài ở client | 15 s / 10 phút | `apps/web/lib/wiki-api.ts` |

## 11. Bộ nhớ và dung lượng đĩa

Đo RSS cao nhất của backend khi chạy thật, so với bản cũ đọc toàn bộ File vào RAM:

| Kịch bản | Trước | Sau |
|---|---|---|
| 3 PDF 400 MB upload song song | 2.534 MB | 197 MB |
| 2 Archify 180 MB upload lần lượt | 948 MB | 206 MB |
| 3 PDF 400 MB download song song | 1.969 MB | 214 MB |

Lúc rảnh, backend dùng khoảng 120 MB. Khi upload, phần dung lượng tăng thêm nằm trên **đĩa**. Khi chọn kích thước ổ chứa `WIKIEXPLORER_DATA_DIR`, cần chừa chỗ cho:

- các phiên upload đang chạy hoặc chưa được dùng (tối đa 24 giờ);
- File tạm của route multipart;
- khoảng dự phòng `200 MB + 512 MB` mà admission yêu cầu.
