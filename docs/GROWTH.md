# Chia sẻ, clip và tăng trưởng

Mục tiêu: làm cho thứ người ta thấy đẹp nhất ở Bloomora (hoa lớn lên theo từng giai đoạn) **mang đi được**: thành một clip, một tấm ảnh, một đường link có ảnh xem trước đúng, hoặc một mã nhúng. Không đăng nhập. Ngoài bình chọn ẩn danh (tùy chọn, [COMMUNITY.md](COMMUNITY.md)), không có gì được gửi đi.

Không ai ép được một trang "viral". Các tính năng dưới đây chỉ làm cho việc chia sẻ dễ và đẹp; phần đăng bài và đo lường vẫn là việc của bạn.

## Có gì để chia sẻ

| Thứ | Ở đâu | Người nhận thấy gì |
| --- | --- | --- |
| Clip dọc 9:16 | Player → *Tạo clip dọc* (trình duyệt), hoặc `npm run clips` (MP4 chuẩn) | Video 14 giây: tên hoa, thanh giai đoạn, watermark địa chỉ trang |
| Ảnh dọc 1080×1920 | Player → *Lưu ảnh dọc* | Khoảnh khắc đang xem, cùng watermark |
| Link khoảnh khắc | Player → *Chia sẻ khoảnh khắc này* | Trang `…/moment/<giai đoạn>/` mở ngay đúng giai đoạn; bản xem trước (Zalo, Messenger, Facebook…) dùng ảnh OG riêng của giai đoạn đó |
| Thẻ quiz | `/<lang>/quiz/` → kết quả → *Lưu thẻ kết quả* / *Chia sẻ kết quả* | Thẻ 9:16 "Bạn đang ở giai đoạn…" hoặc link tới trang kết quả có ảnh OG riêng; người mở link thấy hoa của bạn họ và nút làm quiz |
| Lời mời quiz | Kết quả quiz → *Sao chép lời mời* | Một câu mời kèm link ("Mình ra “…” trong trắc nghiệm… Còn bạn thì sao?"), dán thẳng vào nhóm chat. *Chia sẻ kết quả* chỉ hiện trên máy có bảng chia sẻ của hệ điều hành |
| Link gieo – nở | `/<lang>/planner/` → *Sao chép liên kết* | Mở lại đúng loài, ngày bắt đầu và mốc đã chọn |
| Nhắc nhở trong lịch | `/<lang>/planner/` → *Thêm nhắc nhở vào lịch* | File `.ics` với các mốc còn ở phía trước: ngày bắt đầu, hạn chắc kịp, hạn cuối, khoảng nở sớm nhất – muộn nhất. Mỗi mốc có link quay lại đúng kế hoạch trên Bloomora |
| Thiệp đếm ngược | `/<lang>/planner/` (đã chọn mốc) → *Tạo thiệp đếm ngược* | Ảnh 9:16 "Còn N ngày" tới mốc, hoa lúc nở rộ, lời nhắn tùy ý (tối đa 60 ký tự) và thanh tiến độ nếu đã bắt đầu trồng |
| Link so sánh | `/<lang>/compare/?a=…&b=…` → *Sao chép liên kết* | Hai loài chạy cạnh nhau trên cùng trục ngày, mở đúng cặp đã chọn |
| Mã nhúng | Trang loài → *Nhúng time-lapse này vào trang của bạn* | Player chạy được trong blog, LMS, bài giảng; có link ghi nguồn về Bloomora |
| Thẻ in, trình chiếu | `/<lang>/classroom/` | Giáo viên in thẻ chín giai đoạn, hoặc mở trang nhúng toàn màn hình |

## Xuất clip hàng loạt để đăng

```bash
npm run clips                                         # mọi loài, tiếng Việt
npm run clips -- --lang vi,en --only sunflower,lotus
npm run clips -- --site https://hoa.example.com       # watermark dùng domain thật
npm run clips -- --stills-only                        # chỉ thẻ PNG, vài giây, không cần ffmpeg
```

- Cần `ffmpeg` trong PATH để xuất MP4 (H.264, yuv420p, `faststart`, hợp với TikTok, Reels, Shorts). Mỗi clip 14 giây, 30 khung hình/giây, mất khoảng 20 giây để dựng.
- Kết quả: `out/clips/<lang>/<id>.mp4`, `<id>.png` (thẻ ở giữa giai đoạn nở rộ, dùng cho Pinterest hoặc ảnh bìa) và `captions.txt` (mô tả gợi ý kèm link và hashtag).
- **Đặt `--site` hoặc `SITE_URL` trước khi đăng.** Mặc định watermark ghi domain giữ chỗ `bloomora.example` và lệnh sẽ cảnh báo.
- Khung hình được vẽ từ chính mã minh họa của site, bố cục dùng chung với nút *Tạo clip dọc* trong trang (`src/lib/clip`), nên hai nơi trông giống nhau.

Gợi ý đăng: một loài mỗi ngày, hai ngôn ngữ, giữ nguyên dòng "Minh họa mô phỏng" trong khung hình. Đây là hình minh họa, đừng mô tả nó là video quay thật.

## Link chia sẻ và ảnh xem trước

Mỗi link khoảnh khắc và kết quả quiz là trang tĩnh có thẻ Open Graph riêng, nên bản xem trước đúng ngay cả trên nền tảng không chạy JavaScript. Sau khi có domain thật:

1. Mở thử vài link trong Facebook Sharing Debugger (xem [SEO.md](SEO.md)), rồi gửi thử qua Zalo và Messenger.
2. Nếu vừa đổi ảnh hoặc domain, bấm **Scrape Again** để xóa cache.

Các trang này là `noindex` và không nằm trong sitemap để Google không phải lập chỉ mục hàng trăm trang gần giống nhau. Trang được xếp hạng vẫn là trang loài hoa.

## Mùa vụ để bám theo

Công cụ gieo – nở trả lời câu "gieo hôm nay thì kịp Tết không?" bằng dữ liệu có nguồn. Tết 2027 rơi vào thứ Bảy 6/2/2027; cúc vạn thọ (50–100 ngày) bắt đầu trước 29/10/2026 thì chắc kịp, đến 18/12/2026 vẫn còn cơ hội. Các dịp khác có sẵn: Valentine 14/2, 8/3, 20/10, 20/11, và ngày tùy chọn.

File `.ics` là cách để người dùng quay lại đúng lúc mà không cần tài khoản hay email: lịch trên máy họ sẽ nhắc, và mỗi nhắc nhở có link về kế hoạch. Thiệp đếm ngược là thứ để đăng lên story trong lúc chờ.

Lịch gợi ý: đăng nội dung Tết từ cuối tháng 10, 8/3 từ cuối tháng 12, 20/10 từ tháng 8, mùa sen vào đầu hè, hoa anh đào vào đầu xuân.

## Giáo viên

Vòng đời cây là nội dung phổ thông. Trang `/<lang>/classroom/` có hướng dẫn ba bước, ba hoạt động gợi ý, thẻ in (tick *Ẩn tên giai đoạn…* để làm trò chơi sắp xếp), mã nhúng và link sang trang so sánh hướng dương với sen. Kênh phân phối tự nhiên là các nhóm giáo viên trên Zalo và Facebook: đăng một link tới trang này kèm ảnh thẻ.

## Giữ người đọc ở lại và quay lại

- **So sánh hai loài** (`/<lang>/compare/`): câu hỏi "loài nào nở trước?" dễ đem ra hỏi bạn bè hơn một trang loài đơn lẻ. Mặc định mở ở đúng ngày có khác biệt rõ nhất (hướng dương đã nở, anh đào vẫn là hạt), kèm một câu tóm tắt "nhanh hơn khoảng N lần". Mỗi trang loài có link "So sánh … với một loài khác", tự ghép với một loài có nhịp rất khác.
- **Hoa hôm nay** trên trang chủ: mỗi ngày một loài và một sự thật có nguồn, đổi theo ngày trên máy người xem. Cho người đã ghé một lý do để quay lại, và cho bạn một chủ đề đăng mỗi ngày.
- **Đọc tiếp** dưới player: hai bài liên quan nhất, để người vừa xem xong có chỗ đi tiếp thay vì đóng tab.
- **Bình chọn ẩn danh** (khi đã bật Supabase): "Bạn đã từng trồng loài này chưa?" cuối trang loài và nút thả tim cuối bài viết. Số người trả lời cho người đọc thấy họ không trồng một mình; còn với bạn, số người chọn *Chưa, mình muốn thử* cho biết loài nào cần thêm hướng dẫn.
- **Gợi ý bản tiếng Việt**: người dùng trình duyệt tiếng Việt hoặc ở múi giờ Việt Nam mà vào trang /en/ (thường từ một link chia sẻ) thấy dải gợi ý chuyển sang bản tiếng Việt. Đóng một lần là không hiện lại. Không chuyển hướng tự động, vì người ta có thể muốn đọc tiếng Anh thật.

## Đo lường

Analytics đếm lượt xem trang và bấm thẻ hoa (GoatCounter, không cookie, xem [ANALYTICS.md](ANALYTICS.md)). Trong bảng điều khiển của GoatCounter, nhìn:

- **Referrers** để biết nguồn nào mang người tới (Zalo, Facebook, TikTok, một blog nhúng…).
- Lượt xem của `/<lang>/quiz/result/…` và `/<lang>/flowers/…/moment/…`: người mở link do bạn bè gửi.
- Lượt xem của `/<lang>/embed/…`: số lần player được nhúng chạy ở nơi khác.
- `/<lang>/planner/` và `/<lang>/classroom/` theo mùa.
- `/<lang>/compare/`: người dùng trang so sánh.
- Lượt xem `/vi/…` tăng so với `/en/…` sau khi có dải gợi ý bản tiếng Việt.

- Các dòng `click/flower/<id>`: số lượt bấm vào thẻ hoa theo từng loài (xem [ANALYTICS.md](ANALYTICS.md#đếm-lượt-bấm-thẻ-hoa)). Dùng nó để biết loài nào thu hút người xem khi họ đang lướt danh sách.

Đây là sự kiện duy nhất. Không đo được số lần bấm nút lưu, tạo clip, tải file lịch hay sao chép lời mời. Đó là chủ ý, vì không theo dõi cá nhân.

Nếu đã bật bình chọn, câu trả lời nằm trong bảng `votes` của Supabase. Câu SQL để xem có trong [COMMUNITY.md](COMMUNITY.md#xem-kết-quả).

## Việc bạn phải tự làm

- Domain thật và `SITE_URL` (nếu không, link chia sẻ và ảnh xem trước trỏ về `bloomora.example`).
- Mã GoatCounter nếu muốn đo.
- Đăng clip, trả lời bình luận, và gửi link cho các nhóm phù hợp.
- Thêm ngày Tết các năm sau 2029 vào `src/data/occasions.ts` sau khi kiểm chứng với lịch công bố.

## Giới hạn cần nói thẳng

- Hình là minh họa SVG, không phải ảnh thật. Chỉ có người xem thấy nó đủ "đã mắt" thì clip mới được chia sẻ; hãy đăng thử vài clip và xem cái nào có phản ứng trước khi đầu tư thêm.
- Clip tạo trong trình duyệt ghi theo thời gian thực: máy yếu có thể rớt khung hình, và trình duyệt không ghi được MP4 sẽ cho WebM (một số nền tảng không nhận). Dùng `npm run clips` khi cần chất lượng ổn định.
- Quiz chỉ để vui. Công cụ gieo – nở cho khoảng ước tính, không phải lời hứa.
- File `.ics` đặt chuông báo trước 15 giờ (9 giờ sáng hôm trước). Apple Calendar và Outlook dùng chuông này; Google Calendar khi nhập file thì bỏ qua và dùng thông báo mặc định của người dùng. Trên iPhone, file tải về nằm trong ứng dụng Tệp, chạm vào để thêm vào Lịch.
- Trang so sánh dùng ngày giữa của từng giai đoạn trong khoảng ước tính, nên "nhanh hơn N lần" là con số làm tròn để dễ hình dung, không phải kết quả đo.
