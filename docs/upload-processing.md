# Luồng xử lý upload và download

Tài liệu này giải thích cách backend Lumiere Explorer nhận, kiểm tra, lưu và trả về File (Archify, PDF, Markdown, ảnh). Mục tiêu thiết kế: **bộ nhớ backend không tăng theo kích thước File**. File được ghi xuống đĩa ngay khi nhận, kiểm tra trực tiếp trên đĩa và trả về bằng stream.

Mã nguồn chính:

- [`backend/src/common/staged-upload.ts`](../backend/src/common/staged-upload.ts): nơi ghi File tạm, dọn dẹp và di chuyển File.
- [`backend/src/wiki/zip/zip.service.ts`](../backend/src/wiki/zip/zip.service.ts): kiểm tra và giải nén Archify theo stream.
- [`backend/src/wiki/wiki.service.ts`](../backend/src/wiki/wiki.service.ts): facade giao cho `files/documents/` và `files/archify/` để lưu tài liệu và Archify vào kho.
- [`wiki-documents.controller.ts`](../backend/src/wiki/controllers/wiki-documents.controller.ts), [`wiki-archify.controller.ts`](../backend/src/wiki/controllers/wiki-archify.controller.ts) và [`folder-upload.controller.ts`](../backend/src/wiki/uploads/folder-upload.controller.ts): các endpoint upload/download.

## 1. Tổng quan

```mermaid
flowchart TD
    A[Trình duyệt gửi multipart/form-data] --> B[Multer diskStorage<br/>ghi dần xuống DATA_DIR/.uploads/upload-uuid.part]
    B -->|vượt 512 MB hoặc lỗi kết nối| X[Multer xoá File tạm<br/>trả lỗi 413/400]
    B --> C{Loại File}
    C -->|PDF / ảnh| D[Đọc 16 byte đầu<br/>kiểm tra chữ ký %PDF-, PNG, JPEG, GIF, WebP]
    C -->|Markdown| E[Đọc tối đa 2 MB + 1 byte<br/>kiểm tra UTF-8, không có ký tự NUL]
    C -->|Archify| F[ZipService.inspect<br/>chỉ đọc central directory]
    D --> G[Chuyển File tạm vào documents/<br/>bằng hard link, không ghi đè]
    E --> H[Ghi nội dung Markdown đã chuẩn hoá<br/>vào documents/]
    F --> I[Chuyển File tạm vào flows/<br/>bằng hard link, không ghi đè]
    I --> J[ZipService.extract<br/>giải nén từng entry theo stream<br/>kiểm tra kích thước + CRC-32]
    G --> K[Ghi SQLite, phiên bản, chỉ mục tìm kiếm, audit]
    H --> K
    J --> K
    K --> L[Trả JSON cho trình duyệt]
    L --> M[StagedUploadCleanupInterceptor<br/>xoá File tạm nếu còn]
```

Mọi bước kiểm tra đều chạy **trước** khi File được đưa vào kho. Nếu một bước thất bại, service dọn các phần đã ghi (File trong kho, thư mục giải nén, bản ghi SQLite, phiên bản, chỉ mục) rồi ném lỗi. File tạm luôn bị xoá khi request kết thúc.

## 2. Nhận File: ghi xuống đĩa thay vì RAM

Tất cả endpoint nhận File dùng chung cấu hình `stagedUploadStorage` và `StagedUploadCleanupInterceptor`:

| Endpoint | Mục đích |
|---|---|
| `POST /api/wiki/documents` | Upload PDF, Markdown, ảnh |
| `POST /api/wiki/flows` | Upload Archify mới |
| `PUT /api/wiki/flows/:id` | Thay archive của Archify |
| `POST /api/wiki/flows/inspect` | Xem trước Archify, không lưu |
| `POST /api/wiki/folder-upload-jobs/:jobId/items/:itemId` | Upload từng File trong một Folder |

Một số điểm cần biết:

- **Vị trí File tạm:** `WIKIEXPLORER_DATA_DIR/.uploads/upload-<uuid>.part`. Thư mục này nằm cùng filesystem với `flows/` và `documents/`, nên chuyển File vào kho chỉ là tạo hard link, không phải chép lại 512 MB.
- **Không ghi đè:** `moveFileExclusive` dùng `link()`, thao tác này thất bại nếu đích đã tồn tại, giống cờ `wx` trước đây. Nếu filesystem không hỗ trợ hard link, hàm chuyển sang `copyFile` với `COPYFILE_EXCL`.
- **Dọn dẹp:** sau mỗi request, interceptor xoá File tạm, kể cả khi service đã chuyển nó đi (lúc đó thao tác xoá không làm gì). Khi backend khởi động, `clearStagedUploads()` xoá các File tạm còn sót do sập giữa chừng.
- **Sao lưu:** bộ sao lưu chỉ đọc `flows/` và `documents/`, nên `.uploads/` không bao giờ lọt vào bản sao lưu.
- **Upload sao lưu** (`POST /api/wiki/database/inspect`) vốn đã ghi xuống đĩa từ trước, vào `.backup-imports/`. Luồng này giữ nguyên.

## 3. Tài liệu: PDF, ảnh, Markdown

```mermaid
sequenceDiagram
    autonumber
    participant B as Trình duyệt
    participant M as Multer (diskStorage)
    participant C as WikiController
    participant S as WikiService
    participant D as Đĩa (DATA_DIR)
    participant Q as SQLite

    B->>M: POST /wiki/documents (file, title, categoryId)
    M->>D: ghi dần .uploads/upload-uuid.part
    M->>C: req.file = { path, size, originalname }
    C->>S: uploadDocument(user, body, file)
    S->>S: xác định loại theo phần mở rộng
    alt PDF hoặc ảnh
        S->>D: đọc 16 byte đầu, kiểm tra chữ ký
        S->>D: link .part sang documents/.id.writing rồi rename thành documents/id.ext
    else Markdown
        S->>D: đọc tối đa 2 MB + 1 byte, kiểm tra UTF-8
        S->>D: ghi nội dung đã chuẩn hoá (cờ wx)
    end
    S->>Q: INSERT documents
    S->>D: sao chép payload vào documents/.versions/
    S->>Q: cập nhật chỉ mục tìm kiếm, ghi audit
    S-->>C: DocumentRecord
    C-->>B: 201 JSON
    Note over C,D: Interceptor xoá .part nếu còn
```

Nếu đã có File cùng tên trong Folder đích, khi chọn ghi đè thì backend thay nội dung của File cũ (`replaceDocumentFile`): File hiện tại được dời sang `.previous`, File mới được chuyển vào chỗ, và nếu có lỗi thì mọi thứ được hoàn tác.

## 4. Archify: kiểm tra và giải nén theo stream

```mermaid
sequenceDiagram
    autonumber
    participant C as WikiController
    participant S as WikiService
    participant G as ExpensiveOperationGate
    participant Z as ZipService
    participant D as Đĩa (DATA_DIR)

    C->>S: createFlow(user, { title, file })
    S->>S: kiểm tra tên .archify, Folder, trùng tên
    S->>G: enter() (409 nếu đang có thao tác Archify khác)
    S->>Z: inspect(.part)
    Z->>D: đọc 4 byte đầu (chữ ký ZIP) và tối đa 64 KB cuối (EOCD)
    Z->>D: đọc central directory (tối đa 32 MB, 5.000 entry)
    Z-->>S: danh sách entry, tổng dung lượng giải nén ≤ 200 MB
    S->>D: link .part sang flows/id.archify
    S->>Z: extract(flows/id.archify, flows/.id.extracting)
    loop mỗi entry
        Z->>D: đọc local header, kiểm tra khớp central directory
        Z->>D: stream dữ liệu nén qua inflateRaw, kiểm tra kích thước + CRC, ghi File (wx)
    end
    Z->>Z: kiểm tra candidate.json (≤ 5 MB) và HTML Archify (256 KB đầu)
    S->>D: rename thư mục giải nén thành flows/id/
    S->>S: SQLite, phiên bản, chỉ mục, audit
    S->>G: release()
```

Các quy tắc kiểm tra ZIP giữ nguyên như trước:

- Đúng chữ ký ZIP. Không hỗ trợ ZIP64, không chấp nhận entry mã hoá.
- Chỉ chấp nhận nén Deflate hoặc không nén.
- Không có symbolic link, đường dẫn `..`, đường dẫn tuyệt đối hay tên trùng.
- Tổng dung lượng sau giải nén không quá 200 MB.

Khác biệt nằm ở cách đọc dữ liệu: mỗi entry đi qua chuỗi stream `createReadStream` (đúng đoạn byte của entry) → `createInflateRaw` → bộ kiểm tra → File đích. Bộ kiểm tra cộng dồn số byte và CRC-32 (`zlib.crc32`), dừng ngay khi số byte vượt mức khai báo. Vì vậy RAM chỉ chứa khoảng 1 MB cho mỗi lần đọc, cộng `candidate.json` và 256 KB đầu của mỗi File HTML.

Thông báo lỗi khi entry bị hỏng:

| Tình huống | Thông báo |
|---|---|
| Dữ liệu nén hỏng | Không thể giải nén tệp trong ZIP. |
| Kích thước sau giải nén khác manifest | Kích thước tệp sau khi giải nén không khớp manifest ZIP. |
| CRC sai | Checksum của tệp trong ZIP không khớp. |
| Local header không khớp, hoặc dữ liệu vượt quá cuối File | Dữ liệu tệp trong ZIP không hợp lệ. |

**Xem trước** (`POST /wiki/flows/inspect`) chạy cùng các bước kiểm tra nhưng ghi vào một sink rỗng, không ghi xuống đĩa. Chỉ File HTML được chọn làm entrypoint mới được đọc trọn để trả về `previewHtml`.

**Thay archive** (`PUT /wiki/flows/:id`) kiểm tra File tạm, ghi phiên bản cũ, chuyển File tạm vào `flows/.id.op.archify`, giải nén vào thư mục tạm, rồi hoán đổi archive và thư mục giải nén. Nếu có lỗi, mọi thứ được trả lại trạng thái cũ.

**Upload Folder** xử lý từng File riêng: kiểm tra tên và kích thước khớp manifest, gọi `inspectFlow` rồi `createFlow` cho Archify, hoặc `uploadDocument` cho tài liệu.

## 5. Download và xem File

```mermaid
flowchart LR
    A[GET /wiki/documents/:id/content<br/>GET /wiki/documents/:id/download<br/>GET /wiki/flows/:id/download] --> B[Service tìm bản ghi<br/>stat lấy kích thước]
    B -->|không có File| N[404]
    B --> C[Đặt Content-Type, Content-Length,<br/>Content-Disposition, Cache-Control: private, no-store]
    C --> D[StreamableFile createReadStream]
    D --> E[Trình duyệt]
```

Sao lưu (`/wiki/database/export...`) vốn đã stream từ trước. Trang xem Archify (`/wiki/flows/:id/view`) vẫn đọc File HTML entrypoint vào RAM để chèn điều khiển zoom. File này nằm trong giới hạn 200 MB sau giải nén.

## 6. Giới hạn

| Giới hạn | Giá trị | Áp dụng ở |
|---|---|---|
| Kích thước upload | 512 MB | Multer `limits.fileSize`, service, `ZipService` |
| Markdown | 2 MB | `validateMarkdownContent` |
| Tổng dung lượng giải nén Archify | 200 MB | central directory và từng entry |
| Số entry ZIP | 5.000 | central directory |
| Central directory | 32 MB | `ZipService` |
| `candidate.json` | 5 MB | `ZipService` |
| Thao tác Archify đồng thời | 1 | `ExpensiveOperationGate` (409 nếu bận) |

## 7. Bộ nhớ đo được

Đo RSS cao nhất của backend khi chạy thật, so với bản trước khi chuyển sang stream:

| Kịch bản | Trước | Sau |
|---|---|---|
| 3 PDF 400 MB upload song song | 2.534 MB | 197 MB |
| 2 Archify 180 MB upload lần lượt | 948 MB | 206 MB |
| 3 PDF 400 MB download song song | 1.969 MB | 214 MB |

Lúc rảnh, backend dùng khoảng 120 MB. Khi upload, dung lượng chiếm thêm nằm trên **đĩa**: tối đa bằng kích thước File tạm trong `.uploads/` cho tới khi được chuyển vào kho hoặc bị xoá. Khi định cỡ ổ chứa `WIKIEXPLORER_DATA_DIR`, cần chừa chỗ cho các File tạm của những lần upload diễn ra cùng lúc.
