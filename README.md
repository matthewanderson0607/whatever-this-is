# Thẩm nhạc BMS

Nghe thử và chọn nhạc BMS bằng thao tác vuốt. HTML, CSS và JavaScript thuần, không cần backend, đăng nhập hay API key.

## Chạy trên máy

```bash
python3 -m http.server 8090
```

Mở <http://localhost:8090>. Không mở trực tiếp `index.html`: YouTube từ chối phát trong trang `file://`.

## Đưa lên GitHub Pages

1. Tạo repository và đẩy toàn bộ thư mục này lên.
2. Vào Settings → Pages, chọn Deploy from a branch, nhánh `main`, thư mục `/ (root)`.
3. Mở địa chỉ được cấp bằng Chrome trên Android, chọn Thêm vào màn hình chính.

`data/songs.json` sẽ công khai cùng trang. Đánh giá và ghi chú không nằm trong đó, chúng chỉ lưu trong trình duyệt của bạn. Mỗi địa chỉ (localhost, github.io) có kho lưu riêng, muốn chuyển thì sao lưu ra JSON rồi nhập lại.

## Xếp pack

Tab Pack lưu mọi thứ trong trình duyệt: thư mục, pack, bài, CC và số update. Xuất CSV ghi mỗi bài một dòng, sửa được bằng phần mềm bảng tính rồi Nhập CSV lại vào app. Bản sao lưu JSON có kèm pack và cài đặt. Muốn chuyển pack sang máy khác thì bấm Chép link sang máy khác rồi mở link đó, dữ liệu nằm sau dấu `#` nên không gửi lên máy chủ.

## Cập nhật danh sách bài

Tải Google Sheets về dạng `.xlsx` rồi chạy:

```bash
python3 tools/build_data.py duong-dan/bang-tinh.xlsx
```

ID lấy nguyên từ cột Mã BMS. Đừng đổi mã của bài đã có, vì đánh giá gắn với mã này.

## Cấu trúc

| Tệp | Việc |
| --- | --- |
| `js/songs.js` | Dữ liệu, tìm kiếm, bộ lọc |
| `js/store.js` | IndexedDB, đánh giá, bộ bài ngẫu nhiên, sao lưu |
| `js/packs.js` | Dữ liệu pack, các thao tác sửa, link chuyển máy |
| `js/packview.js` | Tab Pack: thư mục, sửa pack, điền CC, xem thử tracklist |
| `js/player.js` | YouTube IFrame Player API, đoạn nghe thử |
| `js/listen.js` | Màn Nghe, thao tác vuốt, xử lý video lỗi |
| `js/lists.js` | Tìm, Danh sách, Tiến độ |
| `js/csv.js` | Đọc và ghi tệp CSV |
| `js/sheets.js` | Chi tiết bài, bộ lọc, cài đặt, xuất dữ liệu |
| `js/theme.js` | Màu động, sáng, tối, AMOLED |
| `sw.js` | Mở lại ứng dụng khi mất mạng |
