# Chiến dịch cân bằng (balance campaign)

Mục tiêu: đo xem **kỹ năng** (skill) và **khả năng nhân vật** (ability) nào quá mạnh / quá yếu, bằng bot Khó (Hard, `tycoon-bots/strategic.js`: ném xúc xắc theo lực, luôn trả tiền ra khỏi Côn Đảo, tự đánh giá và dùng kỹ năng) ở **mọi ghế**, kỹ năng **ngẫu nhiên** (2 kỹ năng/ghế, bỏ kỹ năng ẩn, kỹ năng đội chỉ ở chế độ đội, không trùng trong một ghế) và nhân vật **ngẫu nhiên**.

Bàn chơi: hex Solo (2-6 người), square Solo (2-4), hex Team 4, hex Team 6 (thêm `--square-team4` để chơi cả square Team 4).

Chạy trong **terminal của bạn** (không phải trong sandbox của agent), ở thư mục gốc repo, **sau khi ENG-9, V5d, V5e đã merge**. Công cụ ghi lại commit sha và hằng số `POWER sd` vào báo cáo và cảnh báo nếu cây làm việc bẩn. Không cần cài gói nào.

## 1. Quy trình theo "wave" (có điểm dừng để trợ lý xem)

Giai đoạn 1 (hồi quy trên 20000 ván/bàn) chạy một mạch. Giai đoạn 2 (so sánh cặp cho vài kỹ năng "sát ngưỡng") chạy **từng wave** (400 cặp cho mỗi kỹ năng và bàn); sau mỗi wave dừng lại, ghi báo cáo tạm cho trợ lý đọc, rồi chỉnh (nếu cần) và chạy tiếp.

```zsh
cd /Users/I764716/Workspace/ncd/games

# 0) (tuỳ chọn) xem kế hoạch + thời gian, không chơi ván nào (~1 phút)
scripts/balance-campaign.sh dry-run full

# 1) chạy thử: 2000 ván/bàn, ~10-15 phút, cuối cùng in tốc độ đo được và dự báo thời gian chạy thật
scripts/balance-campaign.sh pilot --id pilot1

# 2) chạy thật: giai đoạn 1 + wave 1 của giai đoạn 2, rồi DỪNG (mã thoát 5 là bình thường)
scripts/balance-campaign.sh full --id camp1 --pause-after-wave 1
#    -> in ra: "nhắn cho trợ lý: đọc .../campaign-camp1/interim-wave1.md"

# 3) nhắn trợ lý: "đọc balance/runs/campaign-camp1/interim-wave1.md". Trợ lý có thể đề xuất chỉnh (xem mục 2). Rồi chạy wave tiếp:
scripts/balance-campaign.sh continue --id camp1 --pause-after-wave 1
#    hoặc chạy hết các wave còn lại, không dừng nữa:
scripts/balance-campaign.sh continue --id camp1 --no-pause

# 4) Nếu thấy đủ rồi (ở bất kỳ wave nào) thì chạy:
scripts/balance-campaign.sh finalize --id camp1
#    rồi nhắn trợ lý đọc balance/runs/campaign-camp1/report.md
```

Các lệnh khác: `status --id camp1` (tiến độ, ở terminal khác), `analyze --id camp1` (tạo lại báo cáo từ dữ liệu hiện có, không đóng chiến dịch), `resume --id camp1` (giống `continue`, dùng sau Ctrl-C), `stage2 --id camp1` (chạy giai đoạn 2 nếu bạn đã chạy `full --stage1-only`). Không đặt `--id` thì lệnh lấy chiến dịch mới nhất.

Tuỳ chọn hay dùng: `--jobs N` (mặc định số nhân - 2), `--boards hex-solo,square-solo,hex-team4,hex-team6`, `--games N` (ván/bàn giai đoạn 1, mặc định 20000), `--pairs N` (trần số cặp mỗi kỹ năng và bàn, mặc định 2000, tối đa hợp lý 2500), `--edge-max N` (số kỹ năng sát ngưỡng mỗi bàn, mặc định 3), **`--stage2-boards`** (mặc định `hex-solo,square-solo,hex-team4`; hex-team6 là bàn chậm nhất, 1-1.2 giây/ván, và square-team4 chỉ chạy khi bạn yêu cầu, ví dụ `--stage2-boards hex-solo,hex-team6`), `--round-pairs N` (kích thước wave, mặc định 400), `--stop-half-width 0.02`, `--no-early-stop`, `--seed N`, `--sanity N`, `--chunk N`, `--counterfactual swap|remove`. Biến môi trường: `BC_NICE=10` (ưu tiên thấp để máy vẫn dùng được), `BC_NO_CAFFEINATE=1` (cho phép máy ngủ).

**Dừng sớm tự động:** sau mỗi wave, kỹ năng nào ở bàn nào có khoảng tin cậy của lift cặp nằm hoàn toàn trên +4 pp, hoàn toàn dưới +1 pp, hoặc nửa độ rộng <= 2 pp thì dừng, các ca rõ ràng chỉ tốn vài phút. Nếu mọi luồng đều đã chắc thì không dừng chờ nữa mà chạy thẳng tới báo cáo.

## 2. Chỉnh giữa các wave (`tune`)

Không mất việc đã làm. Trợ lý (hoặc bạn) có thể đổi:

```zsh
# danh sách kỹ năng ứng viên (board:skill, hoặc chỉ skill = mọi bàn của giai đoạn 2)
scripts/balance-campaign.sh tune --id camp1 --add-skill hex-solo:thoikhong,square-solo:mailo --drop-skill hex-team4:tauhoa
# ngưỡng, trần, số cặp
scripts/balance-campaign.sh tune --id camp1 --pairs 2500 --edge-max 4 --stop-half-width 0.015
# đo trực tiếp một kỹ năng hoặc khả năng nhân vật đã chỉnh (file ứng viên D15, chỉ đổi giá trị): bắt đầu một EPOCH mới
scripts/balance-campaign.sh tune --id camp1 --candidate balance/config/candidates/cankhon-recharge-10.json   # kỹ năng
scripts/balance-campaign.sh tune --id camp1 --candidate balance/config/candidates/banker-rate-15.json        # khả năng nhân vật (BANKER_RATE)
scripts/balance-campaign.sh tune --id camp1 --clear-candidates                                                 # quay lại giá trị gốc
# tuỳ chọn bot
scripts/balance-campaign.sh tune --id camp1 --bot-weights '{"horizon":6}'
```

Các cờ `tune` cũng dùng được trực tiếp với `continue`. Mỗi wave mang `epoch` = băm của {commit, hash code, file ứng viên, trọng số bot, chế độ counterfactual}. Đổi file ứng viên / trọng số bot / code => epoch mới (in rõ "NEW EPOCH"), các wave của epoch mới bắt đầu lại từ cặp số 0 (cùng ván với epoch gốc nên so sánh được) và **không bao giờ cộng gộp với epoch khác**; báo cáo liệt kê từng epoch riêng, bảng chính chỉ dùng epoch gốc. Chỉ đổi danh sách kỹ năng, trần, ngưỡng thì vẫn cùng epoch. Epoch mới chỉ được tạo sau khi giai đoạn 1 xong. Sửa code engine/bot giữa chừng thì phải thêm `--force` (cảnh báo to, epoch mới); mặc định bị từ chối.

## 3. Thời gian dự kiến (máy này, 12 nhân, 10 jobs, đo bằng probe 20-30 ván/bàn)

Giây/ván: hex Solo ~0.8-0.9, square Solo ~0.2, hex Team 4 ~0.45, hex Team 6 ~1.25.

| Phần | Thời gian |
|---|---|
| pilot (2000 ván/bàn + sanity) | ~10-15 phút |
| giai đoạn 1 + sanity (20000 ván/bàn, 4 bàn) | ~1h50-2h |
| **một wave** giai đoạn 2 (3 kỹ năng x 3 bàn x 400 cặp) | ~7-10 phút |
| giai đoạn 2 tối đa (5 wave, không dừng sớm) | <= ~36 phút (đã tính 3 bàn mặc định) |
| tổng tối đa | ~2h30 |

Số chính xác hơn nằm ở cuối lần `pilot` ("Projected FULL run ...") và trong `report.md`. Thêm hex-team6 vào giai đoạn 2 tốn thêm khoảng 15 phút cho 3 kỹ năng.

## 4. Kết quả

`balance/runs/campaign-<id>/` (git bỏ qua): `report.md` (đọc cái này), `report.json`, `skills.csv`, `characters.csv`, `interim-wave<N>.md/.json`, `manifest.json`, `plan2.json`, `stage2-status.json`, `chunks/` (dữ liệu thô, mỗi ván một dòng tóm tắt, không có trace), `timing.jsonl`, `campaign.log`.

Đầu `report.md`: cấu hình để tái lập (commit sha, seed, trọng số bot, POWER sd, số ván, thời gian), rồi **mục "Balanced?"**: tiêu chí và kết quả `cân bằng: có/chưa` cho kỹ năng và nhân vật của từng bàn: mọi lift điểm nằm trong +-3 pp quanh trung bình, không có CI cận dưới > trung bình +4 pp hay cận trên < trung bình -1 pp, độ lệch chuẩn các lift <= 2.5 pp, kèm danh sách "offenders". Mỗi bàn có bảng kỹ năng (phán quyết `quá mạnh / mạnh / ổn / yếu / có hại / không đo được / bot hạn chế`, lift hồi quy, lift cặp, cột **"Độ chắc"**: `đã chắc` = đã quyết định có biên, `tạm` = ước lượng điểm nghiêng về một phía nhưng CI còn cắt ngưỡng, `chưa đủ dữ liệu`), bảng nhân vật (cùng nhãn phán quyết, tỉ lệ ván khả năng nhân vật có kích hoạt, gợi ý hằng số cần chỉnh kèm file ứng viên có sẵn), tương tác nhân vật x kỹ năng mạnh nhất, thiên lệch ghế, và khối sanity (Hard so với máy thường, hành động bị từ chối phải bằng 0, độ dài ván, tỉ lệ phá sản).

## 5. Gửi lại cho trợ lý

Sau mỗi wave: `nhắn: đọc balance/runs/campaign-<id>/interim-wave<N>.md`. Khi xong hoặc khi thấy đủ: `finalize` rồi `nhắn: đọc balance/runs/campaign-<id>/report.md`.

`finalize` làm báo cáo cuối từ dữ liệu hiện có (giai đoạn 2 dở dang vẫn được, mức tin cậy thực tế nằm ở cột "Độ chắc") và **đóng chiến dịch** (file `DONE`). Muốn chạy thêm wave sau đó phải thêm `--reopen`: `continue --id camp1 --reopen`.

## 6. Dừng và chạy tiếp

Ctrl-C an toàn: mỗi chunk (200 ván, hoặc 100 cặp ở giai đoạn 2) là một file ghi nguyên tử; chỉ mất các chunk đang chạy dở (vài phút mỗi tiến trình). `continue`/`resume` bỏ qua chunk đã xong và cho kết quả giống hệt chạy một mạch (seed cố định). Không chạy hai lệnh cùng `--id` cùng lúc (khoá `run.lock`).

## 7. Giới hạn đã biết

- Số liệu là **cách chơi của bot**, không phải người thật.
- (V5f) Điều Khiển và Khóa Kỹ Năng từng có usage 0% trong pilot1 (bot không nhận ra đối thủ là Khó trong harness chiến dịch; ngưỡng Khóa Kỹ Năng không bao giờ đạt). Đã sửa: pilot lại (300 ván mỗi bàn, chỉ hex-solo và hex-team4) cho usage 90-98%, cả hai không còn bị gắn `không đo được` vì usage. Tăng Giá Thuê / Trộm Thẻ / Phản Đòn (21-72%) là usage thấp hợp lý (phụ thuộc vị trí), không phải lỗi bot; bàn nào dưới 40% vẫn bị gắn nhãn. Pilot cũ (pilot1) cần chạy lại.
- Hoãn Nợ (`hoanno`) luôn gắn `không đo được / bot hạn chế`: bot Khó đã có luật riêng (V5e) nhưng ở Team dùng dưới 40% số ván (ít khi có nợ). Bot không tính phối hợp nhân vật - kỹ năng; mục tương tác chỉ là dấu hiệu từ dữ liệu ngẫu nhiên.
- Kỹ năng bị động không bị loại vì tỉ lệ dùng thấp; cột "Used by" của chúng là tỉ lệ kích hoạt.
- Lift hồi quy = chênh lệch tỉ lệ thắng so với một ghế giữ kỹ năng (hoặc nhân vật) trung bình, nên cộng lại bằng 0. Lift cặp mặc định dùng `swap` (cùng thang). Gợi ý chỉnh nhân vật giả định "tăng giá trị = mạnh hơn" (trừ vài hằng số được đánh dấu "chưa rõ hướng"); luôn kiểm tra file ứng viên bằng `node balance/validate.js` (D15: chỉ đổi giá trị, giữ hướng).
- Nhìn 20+ kỹ năng và 32 nhân vật cùng lúc: cỡ 1/20 khoảng tin cậy 95% lệch do ngẫu nhiên; độ lệch chuẩn dùng cho "cân bằng" gồm cả nhiễu lấy mẫu, nên chạy ngắn thường cho "chưa".
- Chạy bằng Node đồng bộ (không dùng Worker).

## 8. Xử lý sự cố

- **Ổ đĩa sắp đầy** (`less than 3 GB free`): công cụ tự dừng, dữ liệu đã xong còn nguyên; dọn ổ đĩa rồi `continue`. (Cả chiến dịch ~50-100 MB.)
- **Máy nóng / chậm**: Ctrl-C rồi `continue --jobs 4`, hoặc `BC_NICE=19`.
- **Máy ngủ**: mặc định đã dùng `caffeinate`; cắm sạc.
- **`already running`**: nếu chắc không có tiến trình nào (máy vừa sập), xoá `balance/runs/campaign-<id>/run.lock`.
- **`the code changed`**: xem mục 2 (`--force` mở epoch mới) hoặc chạy chiến dịch mới.
- **`closed with finalize`**: thêm `--reopen`.
- **`worker error ...`**: xem `campaign.log` và gửi cho trợ lý; chunk xong trước đó còn nguyên.
- **Thử nhanh**: `scripts/balance-campaign.sh pilot --games 200 --boards hex-solo --sanity 20 --id quick` (~1 phút).
