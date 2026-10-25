# Lumiere Explorer

## Giới thiệu và hướng dẫn sử dụng

**Phiên bản tài liệu:** 25/10/2026

**Dành cho:** Thành viên và quản trị viên của Lumiere Explorer

Lumiere Explorer là kho nội bộ để lưu các File Archify, PDF, Markdown và ảnh raster PNG/JPEG/GIF/WebP, giúp mọi người tìm lại, mở đọc và tải xuống khi cần.

Bạn có thể hình dung Lumiere Explorer giống như một mini Google Drive:

- **Folder** là nơi chứa các File và Folder con.
- **Files** gồm gói Archify, PDF, Markdown và ảnh raster được upload vào kho.
- **Folder gốc** là nơi bắt đầu của toàn bộ kho.

Bạn không cần tạo mật khẩu. Chỉ cần dùng email công việc đã được cấp quyền và mã đăng nhập gửi qua email.

Luồng sử dụng cơ bản là:

1. Đăng nhập bằng email công việc.
2. Mở Folder hoặc tìm theo tên File gốc.
3. Chọn **Xem/Mở** để đọc File.
4. Chọn **Tải về** nếu cần lấy lại file gốc.

![Màn hình đăng nhập bằng email công việc](assets/lumiere-explorer/01-login-otp.png)

*Hình 1: Màn hình nhập email công việc trước khi yêu cầu mã OTP.*

## 1. Ai có thể dùng Lumiere Explorer?

### Thành viên

Tài khoản thành viên có thể:

- Xem các Folder và Files đã có trong kho.
- Tìm File `.archify`, kể cả khi chưa nhớ File nằm trong Folder nào.
- Mở File Archify để đọc nội dung.
- Tải gói `.archify` gốc khi cần dùng lại hoặc chia sẻ trong nội bộ. Dữ liệu `.zip` cũ vẫn có thể được đọc và tải xuống.
- Tìm, mở đọc và tải file PDF/Markdown hoặc ảnh raster được cấp quyền trong kho.
- Tìm file Markdown/PDF theo tên file gốc bằng ô tìm kiếm toàn kho.

Thành viên không nhìn thấy các nút quản trị như **Người dùng**, **Sao lưu**, **Khôi phục**, tạo Folder, upload, sửa hoặc xóa.

### Quản trị viên

Quản trị viên có tất cả quyền của thành viên, đồng thời có thể:

- Tạo, sửa, sắp xếp và đưa Folder vào Trash.
- Đưa File Archify mới vào Folder gốc hoặc một Folder.
- Sửa thông tin File hoặc thay File `.archify`.
- Chọn một hoặc nhiều Folder, Files để sao chép, di chuyển hoặc đưa vào Trash.
- Thêm người dùng, đổi vai trò hoặc xoá người dùng thành viên.
- Tạo file sao lưu hoặc khôi phục toàn bộ workspace.
- Tải PDF/Markdown hoặc ảnh raster vào Folder đang mở.
- Kéo thả một hoặc nhiều Files, hoặc cả Folder, vào vùng Explorer để upload vào Folder hiện tại.
- Sửa thông tin File hoặc đưa File vào Trash.
- Quản trị viên mở biểu tượng **Thùng rác** trong Dock để khôi phục mục hoặc xác nhận **Xoá vĩnh viễn**. Thùng rác không còn là tile trong Finder; thành viên không thấy biểu tượng quản trị này.
- Xem nhật ký thay đổi của workspace hoặc một mục cụ thể.

Quyền hiện tại áp dụng theo vai trò tài khoản. Lumiere Explorer chưa chia quyền riêng theo phòng ban hoặc theo từng File.

## 2. Đăng nhập và giao diện chung

### Đăng nhập lần đầu

1. Mở trang Lumiere Explorer và nhập email công việc đã được cấp quyền.
2. Chọn **Gửi mã OTP**.
3. Mở email nhận được, nhập mã gồm 6 ký tự chữ và số rồi chọn **Xác nhận và vào Lumiere Explorer**.
4. Nếu muốn đổi email, chọn nút quay lại dạng biểu tượng mũi tên; nếu cần mã mới, chọn **Gửi lại mã** sau khi bộ đếm 60 giây kết thúc.

Mã có hiệu lực trong 10 phút và chỉ dùng được một lần. Sau khi yêu cầu hoặc gửi lại mã, trạng thái được báo bằng toast kiểu macOS; màn hình OTP không lặp lại dòng thông báo email inline. Backend và frontend cùng áp dụng cooldown gửi lại 60 giây. Nếu mã đã hết hạn, quay lại bước nhập email để yêu cầu mã mới.

Email OTP dùng cùng ngôn ngữ hình ảnh với Lumiere Explorer: nền xanh navy, điểm nhấn cyan, khung cửa sổ kiểu macOS và nút mở thẳng trang đăng nhập.

### Luồng đăng nhập bằng OTP

Bạn có thể xem luồng đăng nhập như ba bước ngắn:

1. **Nhập email:** dùng đúng email công việc đã được quản trị viên cấp quyền rồi chọn **Gửi mã OTP**.
2. **Kiểm tra email và nhập mã:** mở email có tiêu đề **Mã đăng nhập Lumiere Explorer của bạn**, lấy mã 6 ký tự chữ và số và nhập vào ô **Mã OTP 6 ký tự chữ và số**.
3. **Xác nhận:** chọn nút mũi tên hoặc **Xác nhận và vào Lumiere Explorer**. Khi mã đúng, bạn được đưa vào desktop Lumiere Explorer; nếu mã sai hoặc hết hạn, hệ thống giữ bạn ở màn hình đăng nhập để thử lại hoặc yêu cầu mã mới.

![Màn hình nhập mã OTP](assets/lumiere-explorer/02-login-otp-code.png)

*Hình 2: Bước nhập mã OTP sau khi hệ thống đã gửi mã đến email công việc.*

![Template email OTP theo branding Lumiere Explorer](assets/lumiere-explorer/03-login-email-template.png)

*Hình 3: Hình minh hoạ template email OTP với logo và giao diện Lumiere Explorer; mã hiển thị trong ảnh chỉ là dữ liệu mẫu.*

Nếu email chưa nằm trong danh sách người dùng hoặc tài khoản đã bị xoá mềm, hệ thống không tạo OTP và giữ bạn ở màn hình nhập email. Bạn sẽ thấy thông báo: **Email này chưa được cấp quyền truy cập hoặc tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.** Chỉ email đang hoạt động và được cấp quyền mới nhận được mã.

### Các thành phần trên màn hình

- **Lumiere Explorer:** Folder bắt đầu của kho; đây là root hệ thống và không đổi ID.
- **Màn hình đăng nhập:** dùng bố cục lock screen kiểu macOS với đồng hồ lớn, ngày tháng năm, avatar và form email/OTP gọn; không còn thanh tiêu đề ứng dụng, cụm chỉ dẫn hai bước hoặc dòng trạng thái email inline. Toast dùng bề mặt kính tối kiểu thông báo macOS.
- **Explorer desktop:** sau khi xác nhận OTP, `/explorer/` mở như một desktop mô phỏng macOS với menu bar ngày/giờ bằng tiếng Việt, ví dụ `Chủ Nhật · 18 tháng 10, 2026 · 20:45`, menu Apple và Dock nổi ở đáy gồm **Tệp**, **Cài đặt**, **Trình đọc file** và, theo quyền, **Thùng rác**. Màn hình ban đầu chỉ có wallpaper và Dock; **Tệp**, **Cài đặt** và **Trình đọc file** là các cửa sổ độc lập, có thể cùng mở, đổi thứ tự focus, thu nhỏ và phóng to/khôi phục bằng ba nút giao thông kiểu macOS. Khi phóng to, cửa sổ vẫn chừa vùng Dock để Dock luôn nhìn thấy và dùng được. Preview luôn giữ icon trong Dock để mở lại hoặc đưa cửa sổ đọc về trước; Thùng rác dùng artwork rỗng hoặc đầy tương ứng với nội dung hiện có.
- **Đường dẫn thư mục:** hiển thị theo cây `Lumiere Explorer → thư mục cha → thư mục hiện tại` như Windows Explorer. Root và từng cấp thư mục là nút có thể chọn để đi tới đúng vị trí; **Quay lại** và **Tiến tới** dùng chung lịch sử điều hướng.
- **Ô tìm kiếm:** tìm theo tên File gốc trong toàn bộ kho.
- **Tạo mới:** dành cho quản trị viên, tạo Folder trong vị trí đang mở.
- **Tải lên:** dành cho quản trị viên, mở luồng upload vào vị trí đang mở.
- **Menu chuột phải:** mở các thao tác của Folder, File hoặc vùng đang xem. Các thẻ Finder không hiển thị nút ba chấm riêng.
- **Xem/Mở:** mở File Archify, PDF, Markdown hoặc ảnh raster được hỗ trợ trong cửa sổ **Trình đọc file** độc lập.
- **Tải về:** tải File gốc.
- **Kéo thả Files hoặc Folder:** mở cùng một modal upload; File đơn có thể xem trước, nhiều Files và Folder được đọc đệ quy, upload từng File hợp lệ. Finder không hiển thị câu gợi ý kéo thả cố định trên thanh công cụ.
- **Thẻ Folder và File:** dùng icon, tên và metadata vận hành ngắn; Archify dùng icon **Blueprint** để phân biệt với PDF, hình ảnh và Markdown; không còn trường mô tả trong giao diện, API hoặc database.
- **Cài đặt:** chọn biểu tượng **Cài đặt** trong Dock để mở cửa sổ kiểu macOS. Tiêu đề **Cài đặt** nằm giữa thanh tiêu đề như các cửa sổ Finder và Trình đọc file; khi phóng to, cửa sổ vẫn chừa khoảng trống phía trên Dock. Màn hình desktop không tạo scroll ngoài, còn vùng nội dung dài trong Settings/Finder tự cuộn bên trong. Sidebar quản trị được thu gọn theo bố cục native; mỗi mục chỉ hiển thị icon và tên, không có subtitle; thẻ tài khoản hiển thị icon vai trò quản trị viên hoặc thành viên; Typography mặc định của cửa sổ là 16px; **Người dùng** luôn được chọn mặc định để chỉnh ảnh đại diện, tên hiển thị, **Phòng ban** và **Chức vụ**; các trang trong cửa sổ Settings không lặp eyebrow hoặc tiêu đề lớn. `/profile` vẫn là đường dẫn trực tiếp đến cùng nội dung này. Email đăng nhập hiển thị trong field bị khóa với biểu tượng ổ khóa, vì là danh tính bất biến của tài khoản. Menu Apple chỉ có **Đăng xuất**; Explorer cố định dark mode và không có nút đổi theme. Icon dùng màu sáng để giữ độ tương phản.
- **Sao lưu/Khôi phục và Quản trị nâng cao:** các công cụ quản trị nằm trong sidebar bên trái của **Cài đặt**, icon đặt ở cột ngoài cùng bên trái. **Sao lưu** và **Khôi phục** nằm trong nhóm **Sao lưu/Khôi phục**; **Quản lý** và **Nhật ký** nằm trong **Quản trị nâng cao**. Sidebar giữ cố định và chỉ vùng nội dung chính được cuộn; khi đang ở section quản trị, quay lại Người dùng bằng mục sidebar thay vì nút Hồ sơ. Cài đặt và Tệp dùng chung vật liệu Liquid Glass; Explorer cố định dark mode với icon sáng. **Thùng rác** mở từ biểu tượng **Thùng rác** trong Dock, không phải một Folder lưu trong workspace hay tile trong Finder.
- **Nhật ký:** admin mở từ `/profile` để xem actor, thời gian và metadata an toàn của các thay đổi được audit do mọi user thực hiện; nội dung file, token và dữ liệu nhạy cảm không được hiển thị trong nhật ký. Nhật ký hiển thị như terminal thật: filter nằm trong terminal, dữ liệu tải theo từng trang nhỏ, có thể tải thêm dòng cũ hơn, và tự theo dõi dòng mới ở cuối khi đang ở chế độ `FOLLOWING`.
- **Theme:** Explorer cố định giao diện tối; không có nút chuyển sang giao diện sáng.
- **Đăng xuất:** kết thúc phiên làm việc trên máy hiện tại.

## 3. Hiểu màn hình kho và cách di chuyển

Trong Folder gốc hoặc một Folder, Lumiere Explorer hiển thị các thẻ Folder và Files.

- Nhấp đúp vào thẻ Folder để mở Folder đó.
- Dùng **Quay lại**, **Tiến tới** hoặc chọn từng cấp trên đường dẫn để di chuyển trong lịch sử và cây thư mục.
- Quản trị viên dùng **Tạo mới** hoặc **Tải lên** ngay trên thanh Folder; đích thao tác tự động là Folder đang mở.
- Files có nút **Xem/Mở** và **Tải về** ngay trên thẻ.
- Menu chuột phải mở thêm thao tác cho đúng mục đó; thẻ Finder không hiển thị nút ba chấm riêng.
- Khi đang chọn nhiều mục, nhấp vào vùng trống để bỏ chọn.

Nếu Folder hiện tại chưa có dữ liệu, Explorer hiển thị overlay **Thư mục trống** ngay trong vùng danh sách. Đây là trạng thái bình thường, không phải lỗi. Quản trị viên cần tạo Folder hoặc đưa File vào kho trước.

![Finder root của workspace](assets/lumiere-explorer/02-empty-workspace.png)

*Hình 4: Finder root sau khi đăng nhập, với breadcrumb và danh sách nội dung workspace.*

## 4. Tìm kiếm, mở và tải Files

### Tìm kiếm trong toàn bộ kho

1. Nhập một phần tên file gốc vào ô **Tìm theo tên file...**.
2. Kết quả chỉ gồm File `.archify`, Markdown, PDF và ảnh raster có tên gốc khớp; tên hiển thị, mô tả và nội dung không được dùng để tìm.
3. Xem vị trí dưới tên để biết File đang nằm trong Folder nào.
4. Chọn **Tải thêm kết quả** khi danh sách còn kết quả tiếp theo.
5. Xóa nội dung ô tìm kiếm để trở lại thư mục đang mở.

Ô tìm kiếm quét toàn bộ cây thư mục, vì vậy bạn không cần mở từng Folder để tìm. Phần tổng kết kết quả cho biết có bao nhiêu File khớp theo loại.

![Tìm File trong toàn bộ cây Folder](assets/lumiere-explorer/04-search-result.png)

*Hình 5: Kết quả tìm kiếm cho biết File đang nằm ở Folder nào.*

### Mở File

- Chọn **Xem** trên thẻ File.
- Hoặc mở menu chuột phải rồi chọn **Mở File**.
- Bạn cũng có thể nhấp đúp vào File để mở màn hình xem.

### Tải File gốc

Chọn **Tải về** trên thẻ File hoặc chọn **Tải gói gốc** trong màn hình thông tin File. File mới được tải xuống với đuôi `.archify`; đây vẫn là dữ liệu ZIP nên có thể kiểm tra bằng `file`, `unzip -t` hoặc công cụ ZIP thông thường. File legacy có thể vẫn tải xuống với đuôi `.zip`.

### Mở và đọc File

- File Markdown được hiển thị trong trình đọc an toàn; các thẻ HTML trong nội dung không được chạy như mã của trang.
- Nếu File Markdown có nhiều tiêu đề, trình đọc tạo mục lục bên cạnh để nhảy nhanh đến từng phần.
- File PDF mở trong khung xem PDF của trình duyệt bên trong cửa sổ **Trình đọc file**.
- Ảnh PNG, JPEG/JPG, GIF và WebP mở trong cùng cửa sổ, được co vừa vùng canvas, giữ nguyên tỉ lệ và có nút tải xuống.
- Reader dùng cùng một bố cục cho PDF, hình ảnh, Markdown và Archify: thanh thông tin tệp nằm ngang phía trên với icon, tên, loại/dung lượng và thao tác; vùng xem trước nằm bên dưới. Archify dùng icon **Blueprint** trong các thẻ Finder và giữ iframe sandbox ở vùng preview. PDF và Archify có **Tải tệp** và **Mở tab mới**; không lặp lại dòng trạng thái “Đang xem PDF”.
- Nút đỏ đóng chỉ đóng cửa sổ đọc và trả focus về Finder; nút vàng thu nhỏ cửa sổ nhưng giữ nguyên nội dung để Dock khôi phục; nút xanh phóng to hoặc khôi phục kích thước cửa sổ hiện tại.
- Chọn **Mở** trên thẻ hoặc mở menu chuột phải rồi chọn **Mở File**.
- Chọn **Tải về** hoặc **Tải File gốc** để tải bản gốc.
- Markdown có thể dài tối đa 2 MB; mỗi File Archify/PDF/ảnh raster có thể lớn tối đa 512 MB.

![Trình đọc file Archify với bố cục chung](assets/lumiere-explorer/03-archify-preview.png)

*Hình 6: Reader Archify dùng cùng thanh thông tin ngang phía trên và vùng Blueprint bên dưới như reader PDF.*

## 5. Sử dụng màn hình xem File Archify

Màn hình xem mở gói Archify ngay trong trình duyệt. Bạn có thể đọc File Archify, phóng to để nhìn rõ chi tiết và dùng các công cụ có sẵn của gói Archify.

### Chuyển sang File khác

Mở nút **Ngữ cảnh** ở cạnh màn hình để hiện cây Folder và Files.

- Ô **Tìm File hoặc Folder...** chỉ tìm trong cây điều hướng của màn hình xem.
- Nhấp vào mũi tên để mở hoặc thu gọn Folder.
- File đang mở được đánh dấu **Đang mở**.
- Chọn File khác để chuyển sang File đó mà không cần quay lại danh sách.
- Chọn **Về danh sách Files** để trở về kho Lumiere Explorer.
- Đóng bảng **Ngữ cảnh File** bằng nút X hoặc nút **Ngữ cảnh**.

### Các nút trong File Archify

Tên nút có thể thay đổi đôi chút theo gói Archify, nhưng các thao tác chính thường gồm:

- **PATH:** chọn điểm bắt đầu và điểm kết thúc để xem một đường đi theo mũi tên.
- **MAP:** mở bản đồ tổng quan để nhìn vị trí các nút trong File Archify.
- **LENS:** lọc hoặc so sánh các nhóm vai trò trong File Archify.
- **Kính lúp:** tìm một nút theo tên hoặc mã.
- **Dấu trừ, 100%, dấu cộng:** thu nhỏ, đưa về kích thước mặc định hoặc phóng to.
- **Theme:** đổi giao diện sáng hoặc tối của File Archify.
- **Style:** chọn kiểu hiển thị như Classic, Signal Flow, Blueprint hoặc Editorial nếu gói có hỗ trợ.
- **Present:** đưa File Archify vào chế độ trình bày toàn màn hình.
- **Export:** xuất File Archify ra định dạng mà gói hỗ trợ, có thể gồm PNG, JPEG, WebP, SVG, WebM hoặc sao chép ảnh PNG vào clipboard.

Bạn có thể nhấp vào một nút trong File Archify để xem thông tin, các kết nối liên quan hoặc sao chép liên kết đến vị trí đang xem. Nếu một nút không xuất hiện trong gói cụ thể, đó là do gói Archify đó không cung cấp chức năng tương ứng.

![Màn hình xem File Archify với thanh công cụ Blueprint](assets/lumiere-explorer/16-flow-viewer-context.png)

*Hình 7: Reader mở từ Folder MAIN, với Blueprint, PATH, LENS, zoom và Export trong vùng preview.*

## 6. Menu chuột phải dành cho quản trị viên

Quản trị viên có thể mở menu bằng cách:

1. Nhấp chuột phải vào Folder, File hoặc vùng trống.

Menu hiển thị đúng nhóm thao tác của vị trí đang chọn. Nhấn **Esc** hoặc nhấp ra ngoài để đóng menu.

### Menu tại thư mục gốc

| Thao tác | Dùng để làm gì |
| --- | --- |
| **Dán vào thư mục này** | Dán các mục đã sao chép hoặc cắt vào thư mục gốc. Chỉ xuất hiện khi có mục trong bộ nhớ tạm và vị trí dán hợp lệ. |
| **Tải Files hoặc Folder vào Folder gốc** | Đưa một hoặc nhiều Files, hoặc cả Folder, vào Folder gốc bằng modal upload thống nhất. |
| **Tạo Folder gốc** | Tạo một Folder mới ở cấp cao nhất. |
| **Sao chép mục đã chọn** | Sao chép một hoặc nhiều Folder, Files đang được chọn. |
| **Cắt mục đã chọn** | Chuẩn bị di chuyển một hoặc nhiều Folder, Files sang nơi khác. |
| **Xoá mục đã chọn** | Xóa các mục đang được chọn sau khi bạn xác nhận. |

Ngoài menu, quản trị viên có thể kéo thả một hoặc nhiều Files, hoặc cả Folder, vào vùng danh sách của Explorer. Tất cả đều mở cùng một modal upload: File `.archify` được kiểm tra cấu trúc, PDF/Markdown/ảnh raster có preview cục bộ; nhiều Files và Folder hiển thị relative path, trạng thái từng File và một nút upload chung. Folder đích được lấy từ Folder đang mở hoặc vùng Finder nhận thao tác kéo thả, không thể đổi trong modal. Modal chỉ liệt kê các File đang chờ, đã upload hoặc bị lỗi. File `.zip` bị từ chối ở luồng upload mới; `.archify` không đúng gói Archify cũng không được lưu hoặc giải nén. Backend luôn kiểm tra lại phần mở rộng, nội dung và giới hạn kích thước trước khi lưu.

![Menu thao tác ở thư mục gốc](assets/lumiere-explorer/07-admin-root-context-menu.png)

*Hình 8: Menu chuột phải tại thư mục gốc.*

### Menu tại một Folder

| Thao tác | Dùng để làm gì |
| --- | --- |
| **Dán vào Folder này** | Dán mục đã sao chép hoặc cắt vào Folder hiện tại. |
| **Sao chép Folder** | Sao chép cả Folder và các Files, Folder con bên trong. |
| **Cắt Folder** | Chuẩn bị chuyển cả Folder sang một Folder khác. |
| **Chỉnh sửa Folder** | Đổi tên Folder. |
| **Tải Files hoặc Folder vào đây** | Đưa một hoặc nhiều Files, hoặc cả Folder, vào Folder hiện tại bằng modal upload thống nhất. |
| **Tạo Folder con** | Tạo Folder mới bên trong Folder hiện tại. |
| **Xoá Folder** | Đưa Folder và toàn bộ cây bên trong vào Trash sau khi kiểm tra và xác nhận. |

Bạn cũng có thể kéo thả Files hoặc Folder vào vùng danh sách của Folder hiện tại để mở modal upload với đúng Folder đích. Không có bước đổi Folder đích trong modal; hãy mở đúng Folder hoặc thả đúng vùng trước khi upload. `.zip` không được nhận cho upload mới; `.archify` thường hoặc `.archify` hỏng sẽ bị từ chối trước khi lưu.

![Menu thao tác ở Folder](assets/lumiere-explorer/08-admin-category-context-menu.png)

*Hình 9: Menu thao tác của một Folder đang được chọn.*

### Menu tại một File Archify

| Thao tác | Dùng để làm gì |
| --- | --- |
| **Dán vào thư mục này** | Dán mục đã sao chép hoặc cắt vào thư mục đang mở. |
| **Mở File** | Mở File Archify để đọc. |
| **Sao chép File** | Tạo một bản sao của File ở Folder đích. |
| **Cắt File** | Chuẩn bị chuyển File sang Folder đích. |
| **Chỉnh sửa File** | Sửa tên hoặc thay File `.archify`. |
| **Tải gói gốc** | Tải lại archive đã lưu. |
| **Xoá File** | Đưa File vào Trash sau khi xác nhận. |

### Menu tại một File PDF/Markdown/ảnh

| Thao tác | Dùng để làm gì |
| --- | --- |
| **Mở File** | Mở trình đọc Markdown, PDF hoặc ảnh raster. |
| **Chỉnh sửa File** | Đổi tên hoặc Folder. Nội dung PDF/Markdown/ảnh gốc không bị thay đổi. |
| **Tải file gốc** | Tải file PDF/Markdown/ảnh đã lưu. |
| **Xoá File** | Đưa metadata và File gốc vào Trash sau khi xác nhận. |

Khi chọn nhiều mục, một số tên riêng như **Sao chép Folder** hoặc **Sao chép File** sẽ đổi thành **Sao chép mục đã chọn**. Điều này giúp bạn biết thao tác sẽ áp dụng cho toàn bộ lựa chọn.

## 7. Chọn nhiều mục, sao chép, di chuyển và dán

Các thao tác này chỉ dành cho quản trị viên.

### Chọn một hoặc nhiều mục

- Chọn ô vuông trên thẻ để chọn từng Folder hoặc File Archify.
- Trên macOS, giữ **Command** để chọn thêm. Trên Windows hoặc Linux, giữ **Ctrl**.
- Giữ **Shift** để chọn một dải mục.
- Nhấn **Command/Ctrl + A** để chọn các mục đang hiện.
- Khi đã chọn, màn hình hiện dòng như **2 item đã chọn**.
- Nhấp vào vùng trống để bỏ chọn.

### Phím tắt

| Phím tắt | Tác dụng |
| --- | --- |
| **Command/Ctrl + A** | Chọn các mục đang hiện trong thư mục hoặc kết quả hiện tại. |
| **Command/Ctrl + C** | Sao chép các mục đang chọn. |
| **Command/Ctrl + X** | Cắt các mục đang chọn để di chuyển. |
| **Command/Ctrl + V** | Mở bước dán vào thư mục hiện tại. |
| **Delete** hoặc **Backspace** | Mở bước xác nhận xóa các mục đang chọn. |

Nếu bạn dùng menu chuột phải, hãy chọn **Sao chép mục đã chọn** hoặc **Cắt mục đã chọn** thay cho phím tắt.

### Dán vào thư mục khác

1. Chọn các Folder hoặc Files cần sao chép, hoặc cắt.
2. Nhấn **Command/Ctrl + C** hoặc **Command/Ctrl + X**.
3. Mở thư mục đích.
4. Nhấn **Command/Ctrl + V**, hoặc mở menu và chọn **Dán vào thư mục này**.
5. Kiểm tra danh sách trong cửa sổ xác nhận.
6. Chọn **Sao chép** nếu muốn giữ bản gốc, hoặc **Di chuyển** nếu muốn chuyển mục sang vị trí mới.

Cửa sổ xác nhận cho biết Folder đích, số Folder, số Files và các mục bị ảnh hưởng. Nếu sao chép một Folder, các Folder con và Files bên trong cũng được liệt kê trong phạm vi tác động.

![Cửa sổ xác nhận sao chép và dán](assets/lumiere-explorer/09-copy-paste-confirmation.png)

*Hình 10: Kiểm tra lại vị trí đích và danh sách mục trước khi sao chép.*

### Một vài quy tắc cần nhớ

- Sao chép một File Archify sang nơi đã có File cùng tên sẽ tạo tên mới theo dạng **Tên cũ 2**, **Tên cũ 3** và tiếp tục tăng nếu cần.
- Không thể cắt rồi dán vào chính thư mục hiện tại.
- Không thể dán một Folder vào chính nó hoặc vào một Folder con của nó.
- Khi vị trí dán không hợp lệ, menu sẽ bị khóa và thường có chú thích giải thích lý do.
- Bộ nhớ tạm của thao tác sao chép, cắt và dán thuộc phiên làm việc hiện tại. Nếu không thấy **Dán vào thư mục này**, hãy chọn lại mục rồi sao chép hoặc cắt lại.

## 8. Tạo, sửa và quản lý Folder

### Tạo Folder

1. Mở menu ở Folder gốc hoặc Folder đang mở.
2. Chọn **Tạo Folder gốc** hoặc **Tạo Folder con**.
3. Nhập **Tên Folder**.
4. Chọn **Tạo Folder**.

Folder mới xuất hiện ngay tại vị trí đã chọn. Tên Folder nên ngắn, dễ tìm và thống nhất với cách đặt tên chung của đội.

### Sửa Folder

Mở menu của Folder, chọn **Chỉnh sửa Folder**, cập nhật tên rồi chọn **Lưu Folder**. Nếu đổi ý, đóng cửa sổ bằng X hoặc nhấn **Esc**.

### Đưa Folder vào Trash

Khi chọn **Xoá Folder**, Lumiere Explorer luôn hiển thị cửa sổ hỏi lại và liệt kê phạm vi ảnh hưởng. Hãy đọc kỹ trước khi xác nhận.

- Folder, toàn bộ Folder con và tất cả Files trong cây sẽ được đưa vào **Trash**.
- Folder cha của Folder con và vị trí của Files được giữ nguyên; không có File nào bị dời về Folder gốc.
- Archive `.archify`, PDF, Markdown và dữ liệu đã giải nén được giữ lại để có thể khôi phục.
- Explorer thường và tìm kiếm không hiển thị mục đang ở Trash.
- Quản trị viên có thể mở biểu tượng **Thùng rác** trong Dock để chọn **Khôi phục** hoặc **Xoá vĩnh viễn**. Thành viên không thấy biểu tượng này và không thể truy cập.

Khi đưa nhiều mục vào Trash, Lumiere Explorer hiển thị danh sách và yêu cầu xác nhận trước khi thực hiện. Hãy dùng thao tác này khi bạn chắc chắn về phạm vi.

### Trash

Mở biểu tượng **Thùng rác** trong Dock. Trong **Thùng rác**, Folder và File được hiển thị thành lưới icon phẳng, đồng nhất như Finder; chỉ các mục ở cấp hiện tại được hiển thị. Nhấp đúp vào Folder để đi vào cấp con, dùng đường dẫn **Thùng rác → Folder cha → Folder hiện tại** hoặc **Quay lại/Tiến tới** để điều hướng. Thứ tự cây, vị trí cũ và thời điểm bị đưa vào Thùng rác vẫn được giữ trên từng mục. Nhấp chuột phải vào một icon để mở menu thao tác native với **Khôi phục** hoặc **Xoá vĩnh viễn**. Thùng rác là vùng hệ thống, không phải một Folder có thể đổi tên hoặc di chuyển.

- **Khôi phục:** đưa mục về vị trí cũ; khi khôi phục Folder, cả cây con và Files trong cây cũng trở lại.
- **Xoá vĩnh viễn:** xoá database, search index và payload lưu trữ của mục sau một xác nhận riêng.
- **Làm trống Thùng rác:** xoá vĩnh viễn toàn bộ mục đang ở Thùng rác sau khi xác nhận.

Không thể khôi phục sau **Xoá vĩnh viễn** hoặc **Làm trống Thùng rác**. Hãy tạo backup trước khi dùng hai thao tác này.

## 9. Đưa Files hoặc Folder mới vào kho

Bạn cần File **.archify** được xuất từ Archify. Đây là một gói ZIP mang đuôi riêng, không phải định dạng nén mới. Lumiere Explorer nhận `.archify`, PDF, Markdown và ảnh PNG/JPEG/JPG/GIF/WebP; Archify/PDF/ảnh tối đa 512 MB, Markdown tối đa 2 MB. `.zip` mới bị từ chối.

1. Ở Folder gốc hoặc Folder muốn lưu, chọn **Tải lên** trên thanh Explorer; đây là cách nhanh nhất để giữ đúng Folder đích.
2. Nếu đang thao tác bằng menu, chọn **Tải Files hoặc Folder vào Folder gốc** hoặc **Tải Files hoặc Folder vào đây**.
3. Trong modal **Files · Upload**, dùng vùng **Đưa Files vào đây** để kéo thả hoặc chọn **Files**/**Folder**; Folder đích được khoá theo nơi đã mở hoặc nơi đã thả.
4. Với một File, chọn **Xem trước** để đọc Archify/PDF/Markdown/ảnh trước khi lưu; tên File được lấy từ File gốc.
5. Với nhiều Files hoặc Folder, kiểm tra danh sách **Files sắp tải** gồm relative path, loại File, dung lượng, cảnh báo và các File sẽ bỏ qua.
6. Chọn **Tải File lên** hoặc **Tải Files lên**. Mỗi File được upload độc lập và lỗi của một File không hủy các File hợp lệ khác.

Nếu một File có cùng tên gốc đã tồn tại trong Folder đích, Explorer sẽ dừng trước khi ghi dữ liệu và hiển thị File nào sẽ bị thay thế cùng Folder đang chứa File đó. Chọn **Huỷ** để giữ nguyên File hiện tại hoặc **Ghi đè File**/**Ghi đè Files** để xác nhận. Chỉ sau khi xác nhận, nội dung mới được thay thế; tên hiển thị, Folder và định danh của File vẫn giữ nguyên. Nội dung cũ bị thay thế vĩnh viễn và không thể khôi phục vì Lumiere Explorer không lưu lịch sử phiên bản; hãy tải bản sao lưu trước nếu cần giữ lại.

File `.archify` chỉ được lưu sau khi backend kiểm tra lại cấu trúc Archify. PDF, Markdown và ảnh raster được kiểm tra chữ ký/nội dung cùng giới hạn kích thước trước khi lưu. Preview chỉ đọc dữ liệu cục bộ, không tạo File tạm trong kho.

![Màn hình upload và hàng đợi File](assets/lumiere-explorer/11-upload-preview.png)

*Hình 11: Modal upload hiển thị Folder đích, các nguồn File/Folder và hàng đợi trước khi tải lên.*

Nếu File không có đuôi được hỗ trợ, không hợp lệ hoặc bị quá dung lượng, Lumiere Explorer sẽ không lưu File. Hãy kiểm tra lại File xuất từ Archify, nội dung PDF/Markdown hoặc chữ ký ảnh raster.

### Kéo thả Files và Folder

Quản trị viên có thể kéo thả một File, nhiều Files hoặc cả Folder vào vùng danh sách giống như khi đưa nội dung lên Google Drive. Lumiere Explorer sẽ đọc đệ quy mọi File con trước khi bắt đầu upload:

Trong lúc đọc folder, Explorer hiển thị trạng thái chuẩn bị; khi upload sẽ hiển thị tiến độ tổng và trạng thái từng file. Bạn có thể kéo thả thêm File hoặc Folder nhiều lần trước khi bấm upload; mỗi nguồn mới được nối vào cùng hàng đợi thay vì thay thế nguồn trước.

- Mỗi File có relative path, kích thước và trạng thái riêng trong màn hình tiến độ.
- File `.archify`, PDF, Markdown và ảnh PNG/JPEG/JPG/GIF/WebP được đưa vào upload; `.zip` và File khác được bỏ qua kèm lý do. Markdown trên 2 MB bị bỏ qua.
- Các Folder con trong relative path được tạo thành Folder bên dưới vị trí đang mở. File lỗi không hủy những File hợp lệ khác.
- File đơn có thể được preview trước khi bấm upload; preview không ghi dữ liệu vào kho.
- Màn hình chỉ polling endpoint tiến độ của upload job; khi job kết thúc, workspace mới được refresh một lần.
- Giới hạn hiện tại là tối đa 200 File, tổng 512 MB, mỗi File Archify/PDF/ảnh tối đa 512 MB và độ sâu 6 tầng. Nếu trình duyệt không đọc được Folder, hãy kéo thả trực tiếp một File.

## 10. Sửa thông tin hoặc thay File Archify

Mở menu của File, chọn **Chỉnh sửa File**. Bảng **Thông tin File** chỉ quản lý metadata, không mở trình soạn thảo nội dung. Archify, PDF, Markdown và ảnh dùng cùng đường đi thao tác File; bảng này cho phép:

- Đổi **Tên File**.
- Chuyển File sang Folder khác.
- Chọn **Lưu thông tin File** để lưu phần chỉnh sửa.

Để thay nội dung, hãy upload một File mới từ Folder đích. Markdown vẫn được mở đọc, preview và tải xuống như một File thông thường; Explorer không còn cho viết hoặc sửa nội dung Markdown trực tiếp.

Nếu cần thay nội dung File đã tồn tại, hãy upload File mới từ chính Folder đang chứa File đó. Khi tên File gốc trùng, dùng phần xác nhận **Ghi đè File**:

1. Chọn file `.archify` mới.
2. Chờ Lumiere Explorer kiểm tra gói.
3. Đọc danh sách File và Folder sẽ bị thay thế.
4. Chọn **Ghi đè File** hoặc **Ghi đè Files** khi chắc chắn.

Việc ghi đè thay nội dung File nhưng giữ lại định danh và đường dẫn của File. Bản backup toàn workspace là cơ chế vận hành để lưu lại trạng thái trước các thay đổi lớn; lịch sử phiên bản riêng chưa nằm trong bản 1.0.

### Nhật ký thay đổi

Chỉ quản trị viên mới thấy và mở được **Nhật ký** từ `/profile`, hoặc chọn **Nhật ký** trong cửa sổ File để xem một mục. Nhật ký ghi actor của mọi user thực hiện thay đổi được audit, gồm cập nhật hồ sơ; có thể lọc theo loại đối tượng và nhóm hành động như **Tải**, **Ghi đè**, **Xoá**, **Đổi tên**, **Đưa vào Trash**, **Khôi phục**, **Di chuyển**, **Sao chép** hoặc **Sao lưu**. Trong Profile, log hiển thị theo kiểu terminal để quét nhanh thời gian, actor và action. Nội dung file, token và dữ liệu nhạy cảm không được ghi vào metadata, và không có thao tác sửa/xóa nhật ký trong giao diện.

![Cửa sổ thông tin và chỉnh sửa File Archify](assets/lumiere-explorer/10-flow-details.png)

*Hình 12: Sửa tên, xem trước hoặc chuẩn bị ghi đè File `.archify`.*

## 11. Hồ sơ người dùng và quản lý người dùng

Chọn avatar/tên ở góc trên để mở trang `/profile`. User chỉnh **Tên hiển thị**, **Avatar**, **Phòng ban** và **Chức vụ** (hai trường sau là tuỳ chọn) rồi chọn **Lưu thay đổi**. **Email đăng nhập** vẫn hiển thị để đối chiếu nhưng bị disable và không thể đổi tại đây. Explorer vẫn cố định giao diện tối và không có nút đổi theme. Chọn **Về Files** để quay lại Explorer.

Admin có thêm sidebar trái với nhóm **Sao lưu/Khôi phục** và **Quản trị nâng cao** trên cùng trang, gồm **Quản lý**, **Sao lưu**, **Khôi phục** và **Nhật ký**. Chọn từng mục để thay nội dung vùng bên phải bằng một section page-native tương ứng, không dùng header, nút đóng hoặc khung modal và không cần rời Profile. Các section quản trị dùng chung terminal shell với thanh cửa sổ, command line, output có thể cuộn và font monospace; riêng **Quản lý** hiển thị form cấp quyền và danh sách tài khoản theo các dòng terminal. Thùng rác mở từ biểu tượng **Thùng rác** trong Dock; chỉ admin mở được, còn member không thấy biểu tượng này. Thành viên không nhìn thấy nhóm quản trị và gọi trực tiếp các route quản trị sẽ bị từ chối.

### Quản lý người dùng và vai trò

Trong `/profile`, chọn **Người dùng**. Section page-native này dành cho quản trị viên và hiển thị như một terminal quản trị; vùng output tự cuộn khi danh sách tài khoản dài.

### Thêm người dùng

1. Nhập email công việc vào ô **Email được cấp quyền**.
2. Chọn vai trò **Thành viên** hoặc **Quản trị**.
3. Chọn **Thêm người dùng**.

Người dùng mới có thể đăng nhập bằng email đó và mã OTP sau khi được cấp quyền.

### Đổi vai trò

Trong danh sách người dùng, chọn vai trò mới cho tài khoản rồi xác nhận nếu Lumiere Explorer hỏi lại. Chỉ cấp vai trò **Quản trị** cho người thực sự cần quản lý dữ liệu và tài khoản.

### Xoá người dùng

- Chọn **Xoá** trên dòng của tài khoản thành viên rồi xác nhận thao tác.
- Xoá là **soft delete**: phiên đăng nhập và mã OTP đang chờ của tài khoản bị huỷ, tài khoản không còn xuất hiện trong danh sách và không thể yêu cầu hoặc xác nhận OTP.
- Tài khoản quản trị, email quản trị được cấu hình và tài khoản quản trị đang đăng nhập luôn được bảo vệ; thao tác **Xoá** không thể dùng để xoá các tài khoản này.
- Nếu thêm lại đúng email đã xoá, Explorer khôi phục tài khoản thành một dòng đang hoạt động theo vai trò mới, không tạo bản ghi trùng.

Các tài khoản quản trị được bảo vệ. Không thể dùng thao tác thông thường để làm mất tài khoản quản trị cuối cùng hoặc tự hạ quyền của chính mình trong tình huống bị khóa quản trị.

![Màn hình quản lý người dùng](assets/lumiere-explorer/06-user-management.png)

*Hình 13: Danh sách người dùng và vai trò.*

![Màn hình hồ sơ người dùng](assets/lumiere-explorer/15-user-management.png)

*Hình 14: Cập nhật avatar, tên hiển thị, email bị khóa và thông tin hồ sơ.*

## 12. Sao lưu workspace

Sao lưu giúp giữ lại cấu trúc Folder, Files và các File đang có trong Lumiere Explorer. Nên tạo bản sao lưu trước khi xóa hàng loạt hoặc khôi phục dữ liệu.

### Sao lưu toàn workspace

1. Mở **Cài đặt**, sau đó chọn **Sao lưu**.
2. Màn hình **Nội dung** dùng Terminal UI để liệt kê cây Folder, File Archify và tài liệu PDF/Markdown/ảnh thật sẽ được đóng gói. Danh sách render theo từng đoạn và có thể chọn **Tải thêm nội dung**; kiểm tra tên, loại và kích thước hiển thị trong danh sách. Bản sao lưu luôn là toàn bộ workspace, không chọn phạm vi con.
3. Chọn **Tiếp tục** để chạy lệnh chuẩn bị bản sao lưu trong Terminal UI.
4. Nhập **Tên tệp bản sao lưu**. Phần mở rộng `.tar.gz` hoặc `.tar.gz.enc` được thêm tự động.
5. Nếu muốn bảo vệ tệp, bật **Bảo vệ bản sao lưu bằng mật khẩu**, nhập mật khẩu tối thiểu 8 ký tự và xác nhận lại. Hai field mật khẩu xuất hiện ngay bên dưới checkbox trong terminal, không mở overlay riêng.

![Màn hình chọn nội dung sao lưu](assets/lumiere-explorer/12-backup-selection.png)

*Hình 15: Kiểm tra cây Folder và Files thật trước khi chuẩn bị bản sao lưu toàn workspace.*

![Màn hình xác nhận sao lưu](assets/lumiere-explorer/13-backup-confirmation.png)

*Hình 16: Kiểm tra số lượng dữ liệu và tùy chọn đặt mật khẩu trước khi tạo file.*

Chọn **Tải bản sao lưu** để tải file về máy. Hãy cất file ở nơi an toàn, tách khỏi máy chủ đang chạy Lumiere Explorer. File backup không bao gồm danh sách người dùng, phiên đăng nhập hoặc mã OTP.

## 13. Khôi phục workspace

Khôi phục là thao tác có thể thay đổi hoặc xóa dữ liệu hiện tại. Chỉ thực hiện khi đã kiểm tra đúng file backup cần dùng.

### Kiểm tra file backup

1. Mở **Cài đặt**, sau đó chọn **Khôi phục**.
2. Chọn tệp có định dạng **.tar**, **.tar.gz** hoặc **.tar.gz.enc**.
3. Nếu file có mật khẩu, nhập mật khẩu tối thiểu 8 ký tự.
4. Chọn **Kiểm tra lại** để Lumiere Explorer đọc nội dung tệp trước khi cho xác nhận khôi phục toàn bộ không gian làm việc. Terminal UI hiển thị lần lượt trạng thái chọn tệp, kiểm tra và xác nhận trong cùng một shell.

File backup chỉ được giữ tạm trong thời gian kiểm tra. Khi chưa xác nhận, workspace hiện tại chưa bị thay đổi.

![Màn hình bắt đầu khôi phục](assets/lumiere-explorer/14-restore-start.png)

*Hình 17: Chọn file backup để kiểm tra trước khi khôi phục.*

### Kiểm tra và xác nhận

- Đọc số lượng Folder và Files mà backup chứa.
- Nhớ rằng thao tác này luôn khôi phục toàn bộ workspace, không có phạm vi con.
- Đọc phần kiểm tra và màn hình **Xác nhận khôi phục** trong Terminal UI để kiểm tra số lượng và nội dung.
- Chỉ khi chọn **Khôi phục và thay thế**, Lumiere Explorer mới thay đổi dữ liệu hiện tại.

Toàn bộ Folder và Files hiện tại sẽ được thay bằng nội dung trong file backup. Tài khoản người dùng, phiên đăng nhập, mã OTP và nhật ký audit không nằm trong dữ liệu khôi phục nên vẫn được giữ lại.

Nếu chưa chắc file backup có đúng không, hãy đóng cửa sổ và hỏi người phụ trách trước khi tiếp tục.

## 14. Khi có thông báo hoặc lỗi

| Tình huống | Bạn có thể làm gì |
| --- | --- |
| Email chưa được cấp quyền hoặc đã bị xoá | Hệ thống không tạo OTP. Kiểm tra lại email hoặc nhờ quản trị viên thêm lại/cấp quyền cho tài khoản. Nếu tài khoản đã soft-delete, thêm lại đúng email sẽ khôi phục tài khoản. |
| Không nhận được mã đăng nhập | Kiểm tra hộp thư rác và email đang dùng đã được cấp quyền. Nếu mã hết hạn, chọn **Gửi lại mã** sau khi bộ đếm 60 giây kết thúc hoặc nhờ quản trị viên kiểm tra. |
| Mã OTP không còn dùng được | Yêu cầu mã mới. Mỗi mã chỉ dùng một lần và có thời hạn 10 phút. |
| Kho hiển thị trống | Nếu đây là lần đầu mở Lumiere Explorer, kho trống là bình thường. Nếu đội đã có dữ liệu, nhờ quản trị viên kiểm tra lại. |
| Không tìm thấy File | Xóa từ khóa, thử một phần tên khác hoặc nhờ quản trị viên kiểm tra vị trí File. |
| Không tìm thấy file | Tìm kiếm 1.0 chỉ dùng tên file gốc. Hãy thử một phần tên file khác hoặc mở Folder để xem trực tiếp. |
| Không thấy menu quản trị | Tài khoản đang ở vai trò thành viên hoặc chưa được cấp quyền. Hãy liên hệ quản trị viên. |
| Không thấy nhật ký | Nhật ký thay đổi chỉ dành cho quản trị viên; hãy kiểm tra đúng tài khoản và quyền truy cập. |
| Không thấy nút Dán | Chưa có mục được sao chép hoặc cắt trong phiên hiện tại, hoặc vị trí dán không hợp lệ. |
| Không thể dán Folder | Không thể dán vào chính Folder đó, Folder con của nó hoặc cùng Folder khi đang dùng thao tác cắt. |
| File bị từ chối | Dùng `.archify`, PDF, Markdown hoặc PNG/JPEG/JPG/GIF/WebP hợp lệ; Archify/PDF/ảnh không quá 512 MB, Markdown không quá 2 MB. Folder/multi-File tối đa 200 Files và tổng 512 MB; `.zip` không được nhận cho upload mới. |
| Không thấy File sau khi xoá | Admin mở biểu tượng **Thùng rác** trong Dock; Explorer thường và tìm kiếm không hiển thị mục đã đưa vào Trash. Thành viên cần nhờ admin khôi phục. |
| Đã xoá vĩnh viễn nhầm | Không thể khôi phục bằng Explorer; hãy dùng backup workspace nếu có. |
| Không mở được File | Tải lại trang và đăng nhập lại. Nếu vẫn gặp lỗi, nhờ quản trị viên kiểm tra quyền truy cập và File. |
| Khôi phục báo sai mật khẩu | Kiểm tra lại mật khẩu của file backup. Không thể khôi phục file mã hóa nếu không có đúng mật khẩu. |
| Sợ thao tác xóa hoặc khôi phục nhầm | Dừng lại, đóng cửa sổ xác nhận và tạo một bản sao lưu trước khi thực hiện. |

Khi cần báo lỗi, hãy gửi cho quản trị viên tên File hoặc Folder, thao tác vừa thực hiện và thông báo hiển thị trên màn hình. Không gửi mật khẩu backup hoặc mã OTP qua tin nhắn.

## 15. Roadmap và phạm vi mở rộng

Roadmap dưới đây là định hướng, không phải cam kết về thời điểm triển khai. Lumiere Explorer sẽ mở rộng từ nơi lưu và đọc tài liệu thành một bộ công cụ giúp đội ngũ quan sát và vận hành không gian số của mình.

- **Đang có — Kho tri thức đã sẵn sàng:** Files, Folder, Archify, PDF, Markdown, ảnh raster, tìm kiếm theo tên File, trình đọc riêng, upload, Trash, quản trị người dùng, nhật ký, sao lưu và khôi phục workspace.
- **Bước tiếp theo — Theo dõi server & hạ tầng:** Kiểm tra sức khỏe server và service, CPU, RAM, dung lượng, tín hiệu hoạt động và các chỉ báo quan trọng của hệ thống.
- **Định hướng — Status website & công cụ vận hành:** Theo dõi uptime, health check, lịch sử sự cố và bổ sung những công cụ phù hợp với nhu cầu vận hành của đội ngũ.

![Roadmap mở rộng của Lumiere Explorer](assets/lumiere-explorer/17-roadmap.png)

*Hình 18: Lộ trình từ kho tri thức hiện tại đến các công cụ theo dõi server, website và vận hành hệ thống.*
