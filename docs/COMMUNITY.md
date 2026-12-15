# Bình chọn ẩn danh (Supabase)

Hai câu hỏi trả lời bằng một chạm, để người đọc thấy có người khác cũng đang trồng hoa giống mình:

| Ở đâu | Câu hỏi | Lựa chọn |
| --- | --- | --- |
| Cuối mỗi trang loài hoa | Bạn đã từng trồng loài này chưa? | *Rồi, và đã thấy nở* / *Chưa, mình muốn thử* |
| Cuối mỗi bài viết | Bài này có giúp ích cho bạn không? | *Có ích* (thả tim) |

Bản vi và en của cùng một loài hay một bài dùng chung số đếm. Không cần tài khoản. Bấm lại vào lựa chọn của mình để rút lại.

Tính năng này **tắt** cho tới khi bạn đặt hai biến môi trường. Khi tắt, trang không có khối bình chọn và không gọi tới Supabase.

## Bật lên

1. **Tạo project** trên [supabase.com](https://supabase.com) (gói Free là đủ). Chọn region **Southeast Asia (Singapore)** cho gần người đọc Việt Nam. Để Data API bật (mặc định).
2. **Tạo bảng và hàm**: mở **SQL Editor**, dán toàn bộ [`supabase/migrations/20261215090000_community_votes.sql`](../supabase/migrations/20261215090000_community_votes.sql), bấm **Run**. Chạy lại lần nữa cũng không sao. Nếu bạn dùng Supabase CLI thì `supabase db push` cũng được.
3. **Lấy hai giá trị**:
   - *Project URL*, dạng `https://abcdefgh.supabase.co`: trong **Project Settings → Data API**, hoặc nút **Connect** trên dashboard.
   - *Publishable key* (`sb_publishable_…`): trong **Project Settings → API Keys**. Project cũ chỉ có *anon key* (chuỗi dài bắt đầu bằng `eyJ`) thì dùng anon key.
   - **Tuyệt đối không dùng secret key (`sb_secret_…`) hay `service_role`.** Giá trị này nằm trong HTML công khai. Build sẽ dừng nếu gặp secret key, và `verify-build` sẽ báo lỗi nếu có secret key trong `dist/`.
4. **Đặt biến**:
   - Máy của bạn: `PUBLIC_SUPABASE_URL` và `PUBLIC_SUPABASE_PUBLISHABLE_KEY` trong `.env`.
   - GitHub: **Settings → Secrets and variables → Actions → Variables** (Variables, không phải Secrets, vì đây là giá trị công khai), cùng hai tên trên.
5. **Deploy lại.** Mở một trang loài, cuộn xuống cuối trang và bấm thử. Câu trả lời hiện ra trong **Table Editor → votes**.

## Xem kết quả

Trong SQL Editor:

```sql
-- Loài nào nhiều người đã trồng thành công nhất
select target, choice, count(*) as n
from public.votes
group by target, choice
order by n desc;

-- Bài viết được thả tim nhiều nhất
select target, count(*) from public.votes where target like 'article:%' group by target order by 2 desc;

-- Câu trả lời mới trong 7 ngày qua
select date_trunc('day', updated_at) as day, count(*) from public.votes
where updated_at > now() - interval '7 days' group by 1 order by 1;
```

Gợi ý dùng: loài có nhiều *Chưa, mình muốn thử* là loài người đọc muốn được hướng dẫn thêm. Đó là chủ đề tốt cho bài viết hoặc clip tiếp theo.

## Cách nó hoạt động

- **Bảng `votes`**: mỗi trình duyệt có tối đa một dòng cho mỗi câu hỏi, gồm câu hỏi (`flower:<id>` hoặc `article:<khóa bài>`), lựa chọn, một mã người bình chọn ngẫu nhiên và thời điểm.
- **Mã người bình chọn** là một UUID ngẫu nhiên. Trình duyệt chỉ tạo mã này ở lần bấm chọn đầu tiên, rồi giữ trong `localStorage['bloomora-voter']`. Lựa chọn của trình duyệt đó được nhớ trong `localStorage['bloomora-votes']` để nút hiện đúng trạng thái. Không có cookie.
- **Bảng đóng với API công khai**: bật RLS, không có policy, không cấp quyền cho `anon`. Người xem chỉ gọi được hai hàm:
  - `vote_counts(target)` trả về số đếm, ví dụ `{"grown": 12, "trying": 3}`.
  - `cast_vote(target, voter, choice)` ghi, đổi, hoặc rút lại (khi `choice` là null) câu trả lời, rồi trả về số đếm mới.

  Mã người bình chọn không bao giờ được trả ra ngoài, nên không ai sửa hay xóa được câu trả lời của người khác.
- **Phanh chống spam**: toàn site nhận tối đa 120 câu trả lời mới hoặc đổi trong một phút, quá mức đó thì trả HTTP 429. Người dùng thật không bao giờ chạm tới mức này. Muốn đổi thì sửa số `120` trong hàm `cast_vote` rồi chạy lại file SQL.
- **Chỉ tải khi cần**: số đếm chỉ được hỏi khi người xem cuộn tới gần khối bình chọn. Ai không cuộn tới thì trình duyệt không liên lạc với Supabase.
- **Khi Supabase không trả lời được** (bị chặn, mất mạng, project bị tạm dừng): khối bình chọn không hiện, phần còn lại của trang không bị ảnh hưởng.
- Trình duyệt gọi thẳng REST API của Supabase bằng `fetch`, không dùng thư viện `supabase-js`.

## Quyền riêng tư

Khi tính năng bật, trang **Giới thiệu** tự có thêm mục *Bình chọn ẩn danh* (`#community`) giải thích những điều sau, và mỗi khối bình chọn có link tới mục đó:

- Bloomora không lưu tên, email, tài khoản hay địa chỉ IP.
- Như mọi máy chủ web, Supabase thấy địa chỉ IP trong nhật ký kỹ thuật của họ.
- Câu trả lời không gắn với GoatCounter, và việc tắt thống kê không ảnh hưởng tới bình chọn (bình chọn là hành động người dùng tự bấm, không phải theo dõi).

## Dọn dẹp

```sql
-- Xóa một đợt spam (sửa lại khoảng thời gian)
delete from public.votes where updated_at between '2026-12-20 10:00+07' and '2026-12-20 10:05+07';

-- Làm lại từ đầu cho một câu hỏi
delete from public.votes where target = 'flower:sunflower';
```

Khi một lựa chọn về 0 (ví dụ sau khi làm lại từ đầu), các trình duyệt từng chọn nó sẽ tự bỏ trạng thái "đã chọn" ở lần tải trang sau. Nếu lựa chọn đó vẫn còn người khác chọn thì trình duyệt không biết câu trả lời của mình đã bị xóa, và nút vẫn hiện là đã chọn.

**Tắt hẳn**: xóa hai biến rồi deploy lại. Dữ liệu vẫn còn trong Supabase cho tới khi bạn xóa bảng hoặc xóa project.

## Giới hạn cần nói thẳng

- **Số đếm chỉ để tham khảo.** Không đăng nhập thì không chặn được người cố tình viết script, mỗi lần dùng một mã mới. Phanh 120 lần/phút chỉ làm chậm họ lại. Đừng dùng số này cho việc gì cần chính xác.
- **Người xóa dữ liệu trình duyệt** hoặc dùng máy khác sẽ được tính là người mới.
- Project gói Free có thể bị **tạm dừng** khi ít hoạt động trong khoảng một tuần. Trong lúc đó khối bình chọn tự ẩn. Mở dashboard và bấm *Restore* để chạy lại.
- Số đếm không xuất hiện trong ảnh OG hay HTML tĩnh, nên Google không thấy chúng.

## Kiểm thử

- `tests/unit/community-sql.test.ts` chạy chính file migration trong PGlite (Postgres chạy bằng WebAssembly) với các role `anon` và `authenticated` như trên Supabase. Test kiểm tra quyền truy cập bảng, việc đổi và rút câu trả lời, ràng buộc dữ liệu và phanh chống spam.
- `tests/unit/community.test.ts` kiểm tra cấu hình (kể cả việc từ chối secret key), các hàm gọi API và script trên trình duyệt.
- `tests/e2e/community.spec.ts` tự đóng vai database, nên e2e không bao giờ ghi vào project thật. Spec này chạy khi bản build có `PUBLIC_SUPABASE_URL`; khi không có, spec kiểm tra rằng trang không có khối bình chọn và không gọi tới Supabase. Giống GoatCounter, lệnh chạy e2e phải thấy đúng các biến mà bản build đã dùng.
