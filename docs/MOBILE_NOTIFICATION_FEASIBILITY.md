# Nghiên cứu Khả thi Thông báo Khẩn cấp trên Thiết bị Di động (iOS & Android)

**Mã tài liệu:** `FAM-MOB-001`  
**Dự án:** Fire Alert Mobile System (`FAM`)  
**Giai đoạn:** Phase 0 – Project Initialization & Technical Research  
**Phụ trách:** UADF Frontend Engineer (`UADF-FE-001`)  
**Ngày cập nhật:** 2026-12-11  

> **Cảnh báo an toàn & giới hạn hệ thống (Bắt buộc):**  
> Ứng dụng di động (`FAM`) chỉ đóng vai trò là **kênh thông báo bổ trợ (supplementary notification channel)** nhằm tăng tốc độ tiếp cận thông tin cảnh báo cho cư dân, ban quản lý và lực lượng PCCC cơ sở. Ứng dụng **tuyệt đối không thay thế** và **không can thiệp** vào hệ thống báo cháy, phát hiện cháy, còi/đèn báo động hay hệ thống sơ tán đã được kiểm định (certified fire alarm systems).  
> Do các giới hạn cố hữu của hệ điều hành iOS/Android, mạng viễn thông và dịch vụ push (APNs/FCM), hệ thống **không bao giờ được cam kết 100% thiết bị sẽ nhận được thông báo, phát âm thanh hoặc rung** trong mọi tình huống.

## Quy ước phân loại trạng thái thông tin

Tài liệu áp dụng nghiêm ngặt các nhãn phân loại sau theo chuẩn UADF:
- **`VERIFIED` / `CONFIRMED`**: Hành vi hệ điều hành, chính sách Apple/Google hoặc nguyên tắc kỹ thuật đã được xác minh qua tài liệu chính thức của nền tảng hoặc yêu cầu đã chốt trong dự án.
- **`ASSUMED`**: Giả định kỹ thuật hoặc vận hành đang được sử dụng cho giai đoạn nghiên cứu, cần xác nhận lại với Stakeholders / Backend / Legal.
- **`PROPOSED`**: Phương án kiến trúc, UX hoặc biện pháp giảm thiểu được đề xuất; **chưa phải quyết định cuối cùng**.
- **`UNKNOWN`**: Thông tin chưa xác định được ở Phase 0 (ví dụ: kết quả xét duyệt Apple Critical Alerts, tỷ lệ phân bổ thiết bị OEM thực tế của cư dân, hạn mức ngân sách SMS/Voice).

---

## 1. Ma trận So sánh Khả thi iOS vs Android theo Trạng thái Thiết bị & Ứng dụng

Tất cả hành vi nền tảng dưới đây mang trạng thái **`VERIFIED`** theo cơ chế thiết kế hiện hành của iOS (iOS 15–18+) và Android (Android 10–15+), ngoại trừ các biến thể OEM được ghi chú rõ.

| # | Trạng thái thiết bị / ứng dụng | iOS (APNs + UserNotifications) | Android (FCM + NotificationManager) | Đánh giá rủi ro & Ghi chú thực tế |
|---|---|---|---|---|
| 1 | **Foreground application** (Ứng dụng đang mở trên màn hình) | APNs alert push chuyển vào `userNotificationCenter(_:willPresent:withCompletionHandler:)`. App có thể hiển thị banner/alert trong app, phát âm thanh báo động riêng (qua `AVAudioSession`) và rung (Haptics), đồng thời nhận sự kiện qua WebSocket/SSE nếu đang kết nối. | FCM `onMessageReceived()` chạy trực tiếp. App có thể hiển thị màn hình cảnh báo khẩn cấp (in-app alert/modal), phát âm thanh trên stream `USAGE_ALARM`, rung liên tục, và đồng bộ realtime qua WebSocket/SSE. | **Khả thi cao nhất.** Tuy nhiên trong thực tế, tỷ lệ người dùng đang mở sẵn app lúc có cháy rất thấp (`ASSUMED`). |
| 2 | **Background application** (Ứng dụng chạy nền / thu nhỏ) | **Alert Push (`apns-push-type: alert`)**: OS tự hiển thị notification banner/lock screen và phát âm thanh ngắn (≤ 30 giây). `NotificationServiceExtension` có thể chạy ngắn hạn để xử lý payload.<br>**Background/Silent Push (`content-available: 1`)**: Bị throttle mạnh, không đảm bảo thực thi ngay. | **FCM High-Priority Message**: Đánh thức thiết bị để hệ thống hiển thị Notification (nếu có `notification` payload) hoặc gọi `onMessageReceived()` (nếu là `data` payload) trong khoảng thời gian ngắn để tạo Notification Channel ưu tiên cao. | **Khả thi cao nếu cấu hình đúng.** Tránh dùng silent/data push không hiển thị UI vì sẽ bị OS hạ ưu tiên. |
| 3 | **Terminated (Force-quit / Killed)** (Người dùng vuốt tắt ứng dụng) | **Alert Push**: **Vẫn hiển thị được** do hệ điều hành iOS trực tiếp tiếp nhận từ APNs và hiển thị (không cần khởi chạy app).<br>**Background/Silent Push**: **Bị iOS chặn hoàn toàn** sau khi người dùng force-quit cho tới khi mở lại app. | **Stock Android**: FCM High-Priority vẫn có thể đánh thức `FirebaseMessagingService` hoặc hiển thị notification nếu app chưa bị "Force Stop" trong Settings.<br>**Force Stop từ Settings**: App vào trạng thái stopped, **không nhận được** broadcast/FCM cho tới khi người dùng mở lại.<br>**OEM (Xiaomi/Oppo/Vivo/Huawei)**: Thường đối xử vuốt tắt từ Recents gần giống Force Stop nếu chưa bật Auto-start. | **Rủi ro trung bình–cao trên Android OEM.** iOS ổn định hơn cho Alert Push khi app bị vuốt tắt, nhưng hoàn toàn không chạy được code nền tùy biến. |
| 4 | **Locked screen** (Màn hình đang khóa) | Alert Push đánh thức màn hình và hiển thị trên Lock Screen (nếu người dùng không tắt "Show on Lock Screen"). **Không hỗ trợ** Full-Screen Intent kiểu Android để bật giao diện tùy biến đè lên Lock Screen (trừ CallKit cho VoIP — bị cấm lạm dụng). | Notification hiển thị trên Lock Screen (`VISIBILITY_PUBLIC`). Có thể dùng **Full-Screen Intent** (`USE_FULL_SCREEN_INTENT`) để mở màn hình báo cháy đè lên Lock Screen **nhưng bị hạn chế nghiêm ngặt từ Android 14+ & Google Play Policy**. | Android có lợi thế về hiển thị khẩn cấp trên Lock Screen nhưng phụ thuộc cấp quyền người dùng & chính sách Play Store. |
| 5 | **Do Not Disturb (DND) / Focus Mode / Silent Mode** | - **Standard (`active`)**: Bị chặn bởi Focus/DND; tôn trọng nút gạt im lặng (Mute switch).<br>- **`time-sensitive`**: Vượt qua Focus/DND (nếu người dùng không tắt quyền Time Sensitive), **NHƯNG KHÔNG vượt qua nút gạt im lặng (Mute switch)**.<br>- **`critical` (Critical Alerts)**: Vượt qua cả Focus/DND **và** nút gạt im lặng, phát âm thanh ở mức âm lượng cấu hình — **BẮT BUỘC được Apple cấp entitlement và người dùng đồng ý**. | - **Notification Channel `IMPORTANCE_HIGH`**: Vẫn bị chặn bởi DND và tôn trọng chế độ Silent/Vibrate.<br>- **Bypass DND**: Cần người dùng bật "Override Do Not Disturb" cho Channel đó hoặc cấp quyền `ACCESS_NOTIFICATION_POLICY` (bị Google Play kiểm duyệt gắt).<br>- **Âm lượng Silent**: Phát qua `USAGE_ALARM` có thể kêu khi chuông tắt, nhưng phụ thuộc âm lượng Alarm của máy và hành vi từng OEM. | **Điểm nghẽn lớn nhất của thông báo báo cháy di động.** Không có cơ chế nào tự động vượt qua im lặng/DND mà không có phê duyệt từ Apple/Google và/hoặc thao tác cấp quyền từ người dùng. |
| 6 | **Notification permission denied / Provisional** | - **Denied**: OS loại bỏ hoàn toàn alert push, không hiển thị, không kêu, không rung.<br>- **Provisional (`provisional`)**: Chỉ giao âm thầm vào Notification Center ("Deliver Quietly"), không banner, không âm thanh, không rung. | - **Android 13+ (API 33+)**: Bắt buộc runtime permission `POST_NOTIFICATIONS`. Nếu từ chối, toàn bộ notification bị chặn.<br>- Người dùng cũng có thể tắt riêng từng Notification Channel hoặc tắt âm thanh của Channel trong Settings. | **Bắt buộc có cơ chế phát hiện trạng thái quyền** (`VERIFIED`) và cảnh báo rõ trên UI ứng dụng + báo về Backend để kích hoạt kênh fallback (`PROPOSED`). |
| 7 | **Network unavailable / Device offline** (Mất Wi-Fi & 4G/5G, Airplane Mode) | **Không thể nhận push.** APNs chỉ lưu giữ **tối đa 1 notification gần nhất** (coalescing) trong thời gian `apns-expiration` và giao khi thiết bị có mạng trở lại. | **Không thể nhận push.** FCM lưu trữ tối đa theo `ttl` (tối đa 28 ngày, mặc định 4 tuần; với báo cháy nên đặt `ttl` ngắn như 5–15 phút để tránh báo giả muộn `PROPOSED`), giao khi thiết bị online. | **Giới hạn vật lý/hạ tầng.** Khi cháy lớn, hạ tầng Wi-Fi tòa nhà hoặc trạm phát sóng có thể mất điện/nghẽn mạng. Push không hoạt động khi offline. |
| 8 | **Push service (APNs / FCM) unavailable or throttled** | APNs có thể gặp gián đoạn cục bộ hoặc throttle nếu gửi tần suất cao bất thường; Silent push bị giới hạn cứng bởi hệ thống ngân sách năng lượng (budget). | FCM có thể gặp độ trễ, gián đoạn vùng hoặc **tự động hạ cấp ưu tiên (deprioritization)** từ High xuống Normal nếu phát hiện app gửi nhiều High-Priority message mà không tạo notification hiển thị cho người dùng. | **Không có SLA 100% end-to-end từ APNs/FCM.** Phải tách biệt hoàn toàn giữa "đã gửi tới APNs/FCM" và "thiết bị đã nhận". |
| 9 | **Battery optimization / Low Power Mode / OEM Killers** | **Low Power Mode**: Tắt Background App Refresh, kéo dài chu kỳ fetch nền và trì hoãn Silent Push. **Alert Push** từ APNs nhìn chung vẫn được giao bình thường nhưng có thể chậm nhẹ khi hệ thống ưu tiên tiết kiệm pin. | **Doze Mode & App Standby Buckets**: Trì hoãn Normal-priority FCM và công việc nền. High-priority FCM được đánh thức Doze nhưng bị kiểm soát quota.<br>**OEM Killers (Xiaomi MIUI/HyperOS, Samsung OneUI Deep Sleep, Oppo ColorOS, Vivo FuntouchOS)**: Có thể đóng băng hoàn toàn app nền, chặn FCM nhận được cho tới khi người dùng đưa app vào danh sách ngoại lệ pin / Auto-start. | **Rủi ro phân mảnh nghiêm trọng trên Android tại thị trường Việt Nam** (nơi tỷ trọng Samsung, Xiaomi, Oppo, Vivo rất cao – `ASSUMED`). |

---

## 2. Phân tích Chuyên sâu nền tảng iOS

### 2.1. Cơ chế APNs & Interruption Levels (`VERIFIED`)

APNs phân biệt rõ các loại push và mức độ gián đoạn (từ iOS 15+):
- **Alert Push (`apns-push-type: alert`, `apns-priority: 10`)**: Giao ngay lập tức bởi OS, hiển thị UI hệ thống kể cả khi app đang ở background hoặc bị force-quit. Âm thanh custom đi kèm (`.wav`, `.caf`, `.aiff` đóng gói trong app bundle) bị giới hạn độ dài **tối đa 30 giây** (`VERIFIED`).
- **Background / Silent Push (`apns-push-type: background`, `content-available: 1`, `apns-priority: 5`)**: Không được phép dùng làm kênh chính cho báo cháy vì bị iOS throttle mạnh, bị chặn hoàn toàn khi người dùng force-quit và bị trì hoãn trong Low Power Mode.
- **So sánh Interruption Levels**:

| Interruption Level | Vượt Scheduled Summary? | Vượt Focus / DND? | Vượt nút gạt im lặng (Mute Switch)? | Yêu cầu Apple Entitlement? |
|---|---|---|---|---|
| `passive` | Không | Không | Không | Không |
| `active` (Mặc định) | Không | Không | Không | Không |
| `time-sensitive` | Có | Có (nếu user cho phép) | **Không** | Capability chuẩn (không cần xét duyệt riêng) |
| `critical` | Có | Có | **Có** (phát theo `volume` 0.0–1.0) | **Có** (`com.apple.developer.usernotifications.critical-alerts`) |

### 2.2. Apple Critical Alerts Entitlement (`VERIFIED` về quy trình, `UNKNOWN` về kết quả xét duyệt)

- **Yêu cầu phê duyệt của Apple**: Để sử dụng `critical`, tổ chức phát triển phải nộp hồ sơ xin cấp quyền `com.apple.developer.usernotifications.critical-alerts` trực tiếp qua Apple Developer Portal.
- **Tiêu chí xét duyệt**: Apple chỉ cấp cho các nhóm ứng dụng có rủi ro trực tiếp đến tính mạng, sức khỏe hoặc an toàn công cộng (Medical/Health, Public Safety, Home Security/Emergency Alarms). Hồ sơ phải giải trình chi tiết:
  1. Tại sao `time-sensitive` là không đủ (ví dụ: cháy xảy ra ban đêm khi cư dân bật Mute Switch / Sleep Focus).
  2. Nguồn kích hoạt sự kiện là đáng tin cậy (từ tủ báo cháy tòa nhà có xác thực, không phải spam/marketing).
  3. Minh chứng luồng vận hành thực tế (video/screenshots/tài liệu tích hợp).
- **Rủi ro bị từ chối (Rejection Risk – Cao nếu thiếu minh chứng vận hành)**:
  - Thời gian xét duyệt không cố định (thường từ vài ngày đến vài tuần, có thể yêu cầu bổ sung nhiều vòng).
  - Apple có thể từ chối nếu đánh giá ứng dụng chỉ là app quản lý tòa nhà/cư dân thông thường, thiếu chứng cứ liên kết với hệ thống an toàn thực tế hoặc lạm dụng Critical Alerts cho thông báo bảo trì/thử nghiệm không khẩn cấp.
- **Điều kiện phía người dùng**: Ngay cả khi Apple phê duyệt entitlement, người dùng **vẫn phải tự đồng ý (explicit opt-in)** ở hộp thoại xin quyền `.criticalAlert` và có thể thu hồi bất kỳ lúc nào trong iOS Settings.
- **Kịch bản dự phòng (Fallback) nếu KHÔNG được cấp Critical Alerts (`PROPOSED`)**:
  1. Sử dụng `interruption-level: time-sensitive` (vượt Focus/DND khi máy không bật Mute Switch) kèm custom alarm sound 30 giây có tần số dễ nhận biết.
  2. Kết hợp **nhắc lặp có kiểm soát (controlled escalation / repeat alert)** nếu người dùng chưa xác nhận (ví dụ: gửi thêm 1–2 lần cách nhau 30–60 giây cho sự kiện cháy đang hoạt động, nhưng phải cẩn trọng không để bị coi là spam).
  3. **Kích hoạt kênh fallback ngoài APNs** (cuộc gọi thoại tự động / SMS cho nhóm ưu tiên như Ban quản lý, bảo vệ, đội PCCC cơ sở hoặc cư dân đăng ký nhận gọi khẩn cấp).
  4. Truyền thông minh bạch trong app rằng thiết bị iOS sẽ **không phát tiếng nếu đang gạt nút Im lặng** khi chưa có Critical Alerts.

### 2.3. Ràng buộc Âm thanh & Rung trên iOS (`VERIFIED`)

- **Nút gạt im lặng (Ring/Silent Switch / Action Button Mute)**: Chặn hoàn toàn âm thanh của mọi notification thường và `time-sensitive`. Duy nhất `critical` (đã được Apple cấp quyền và user đồng ý) mới vượt qua được.
- **Âm lượng & thời lượng**: Âm thanh push của iOS không thể loop vô hạn khi app đang ở background/terminated; tối đa 30 giây cho mỗi notification. Nếu người dùng mở app (foreground), app mới có thể phát âm thanh báo động liên tục qua `AVAudioSession` (category `.playback`).
- **Lưu ý cấm lạm dụng VoIP Push (PushKit / CallKit)**: Không được phép dùng PushKit/CallKit để giả lập cuộc gọi báo cháy nếu ứng dụng không phải ứng dụng gọi thoại VoIP thực sự — Apple sẽ từ chối App Review hoặc khóa push (`VERIFIED`).

---

## 3. Phân tích Chuyên sâu nền tảng Android

### 3.1. FCM High-Priority & Notification Channels (`VERIFIED`)

- **FCM High-Priority (`android.priority = "HIGH"`)**:
  - Được thiết kế để đánh thức thiết bị khỏi Doze Mode và xử lý ngay lập tức.
  - **Cơ chế Deprioritization / Throttling của Google**: Nếu ứng dụng gửi tin nhắn High-Priority (đặc biệt là `data`-only message) mà **không tạo ra notification hiển thị ngay cho người dùng** trong `onMessageReceived()`, hệ thống Android/FCM sẽ tự động hạ cấp (deprioritize) các tin nhắn High-Priority tiếp theo về Normal Priority (bị trì hoãn trong Doze Mode).
  - **Khuyến nghị kỹ thuật (`PROPOSED`)**: Chỉ dùng `HIGH` priority cho sự kiện cháy/khẩn cấp thực sự và luôn đảm bảo hiển thị notification ngay lập tức khi nhận; toàn bộ thông báo thông thường (bảo trì, tin tức tòa nhà, đồng bộ ngầm) bắt buộc dùng `NORMAL` priority.
- **Notification Channels (Android 8.0+)**:
  - Phải tách riêng tối thiểu 2 kênh độc lập: `fire_emergency_alerts` (`IMPORTANCE_HIGH`, custom alarm sound dùng `AudioAttributes.USAGE_ALARM`, vibration pattern mạnh, `VISIBILITY_PUBLIC`, `setBypassDnd(true)` nếu có quyền) và `general_notifications` (`IMPORTANCE_DEFAULT`).
  - **Ràng buộc quan trọng**: Sau khi Notification Channel được tạo lần đầu, app **không thể tự ý thay đổi** mức độ ưu tiên, âm thanh hay chế độ rung của Channel bằng code; quyền kiểm soát thuộc về người dùng trong System Settings.
- **Bypass Do Not Disturb (DND)**:
  - Để vượt qua DND, người dùng phải tự bật "Override Do Not Disturb" trong phần cài đặt của Channel `fire_emergency_alerts`, hoặc cấp quyền `ACCESS_NOTIFICATION_POLICY` (`ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS`).
  - Việc xin `ACCESS_NOTIFICATION_POLICY` cũng chịu sự kiểm duyệt chặt của Google Play Policy nếu app không chứng minh được mục đích lõi hợp lệ.

### 3.2. Full-Screen Intent (`USE_FULL_SCREEN_INTENT`) từ Android 14+ & Google Play Policy (`VERIFIED`)

- **Thay đổi từ Android 14 (API 34+) và Google Play**:
  - Google Play chỉ cấp tự động quyền `USE_FULL_SCREEN_INTENT` cho các ứng dụng có chức năng lõi là **Calling (gọi điện/VoIP)** hoặc **Alarms (đồng hồ báo thức)**.
  - Khi khai báo `USE_FULL_SCREEN_INTENT` trong `AndroidManifest.xml`, đội ngũ phát triển bắt buộc phải nộp **Permissions Declaration** trên Google Play Console.
  - Nếu Google đánh giá ứng dụng báo cháy tòa nhà **không thuộc nhóm Calling/Alarm Clock**, Google Play có thể từ chối bản phát hành hoặc thu hồi quyền tự động khi cài mới trên Android 14+.
- **Cơ chế xử lý bắt buộc (Graceful Degradation – `PROPOSED`)**:
  1. Kiểm tra runtime qua `NotificationManager.canUseFullScreenIntent()` trên Android 14+.
  2. Nếu chưa có quyền, hiển thị màn hình hướng dẫn (in-app education) và điều hướng người dùng tới `Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT` để tự bật thủ công (chỉ khi Google Play cho phép khai báo permission này).
  3. Trường hợp Google Play không chấp thuận khai báo `USE_FULL_SCREEN_INTENT` (hoặc người dùng không bật), fallback sang **Heads-up Notification (`IMPORTANCE_HIGH`)** kèm âm thanh `USAGE_ALARM` và rung mạnh.

### 3.3. Exact Alarms, Foreground Service & Phân mảnh OEM (`VERIFIED`)

- **Exact Alarms (`SCHEDULE_EXACT_ALARM` / `USE_EXACT_ALARM`)**: Từ Android 13–14+, bị hạn chế tương tự nhóm Alarm/Calendar; không nên phụ thuộc Exact Alarms để nhận cảnh báo push từ server.
- **Foreground Service (FGS)**: Android 14+ yêu cầu khai báo `foregroundServiceType` tường minh và cấm tự ý khởi chạy FGS từ background trong hầu hết các trường hợp (chỉ có một số ngoại lệ hẹp như sau khi nhận FCM High-Priority ngắn hạn). Không thể chạy một Foreground Service ẩn 24/7 chỉ để giữ socket kết nối mà không gây hao pin nặng và bị người dùng/OS tắt.
- **Phân mảnh OEM (Xiaomi MIUI/HyperOS, Samsung OneUI, Oppo ColorOS, Vivo FuntouchOS, Huawei EMUI)**:
  - Các hãng này bổ sung lớp quản lý pin riêng (Auto-start, Deep Sleeping Apps, Battery Saver chế độ nghiêm ngặt) ngoài Doze chuẩn của Android.
  - Nếu người dùng không tắt tối ưu pin cho app (`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` — lưu ý Google Play kiểm duyệt chặt quyền này, nên ưu tiên hướng dẫn người dùng qua `ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS`) hoặc không bật Auto-start trên thiết bị Xiaomi/Oppo/Vivo, FCM có thể bị trễ hàng phút hoặc mất hẳn khi màn hình tắt lâu.

---

## 4. Đánh giá các Cơ chế Truyền tải Bổ trợ / Thay thế (Alternative & Supplementary Mechanisms)

Vì APNs/FCM đều là dịch vụ best-effort và phụ thuộc OS/mạng Internet, bảng sau đánh giá các kênh bổ trợ (`PROPOSED` để kiến trúc tổng thể cân nhắc):

| Cơ chế | Điều kiện hoạt động | Ưu điểm | Nhược điểm & Giới hạn thực tế | Vai trò đề xuất (`PROPOSED`) |
|---|---|---|---|---|
| **WebSocket / SSE** (Realtime in-app) | App đang ở **Foreground** và có mạng Internet | Độ trễ cực thấp (< 1–2 giây), chủ động cập nhật trạng thái sự cố (báo cháy → xác nhận → giải trừ), hỗ trợ ACK hai chiều ngay lập tức. | **Không hoạt động** khi app ở Background (sau vài chục giây trên iOS) hoặc Terminated. Giữ socket nền gây hao pin và bị OS ngắt. | **Kênh đồng bộ realtime khi app đang mở** (đặc biệt hữu ích cho màn hình trực của Ban quản lý / Admin Portal). |
| **SMS Fallback** (Tin nhắn văn bản) | Có sóng di động 2G/3G/4G/5G (không cần Wi-Fi/Data) | Vượt qua tình trạng mất Wi-Fi/4G data, hoạt động cả khi app bị gỡ, bị từ chối quyền notification hoặc bị OEM kill. | **Không đảm bảo độ trễ** (có thể trễ 5 giây – vài phút khi nghẽn mạng); **không vượt qua Mute/DND**; chi phí trên mỗi tin nhắn; dễ bị nhà mạng lọc/giới hạn TPS nếu gửi hàng loạt cho cả nghìn cư dân cùng lúc (`ASSUMED`). | **Kênh fallback bắt buộc cho nhóm phản ứng nhanh** (Ban quản lý, bảo vệ, PCCC cơ sở) và tùy chọn cho cư dân khi push lỗi/chưa ACK. |
| **Automated Voice Call (IVR / Outbound Call)** | Có sóng thoại di động / PSTN | **Khả năng đánh thức cao nhất** (chuông điện thoại gọi đến lặp liên tục, có thể thiết lập cho phép vượt DND nếu người dùng lưu số hotline vào danh bạ Favorites/Emergency Bypass). | Chi phí cao hơn SMS; giới hạn số cuộc gọi đồng thời (concurrent channels / CPS) của tổng đài; nếu gọi hàng loạt cho hàng trăm cư dân sẽ gây nghẽn hàng đợi. | **Kênh leo thang (escalation) ưu tiên cao** cho Ban quản lý, bảo vệ, trưởng tầng/đội PCCC cơ sở khi chưa ACK trong X giây (ví dụ 15–30s). |
| **Local Polling / Sync on Reconnect** | Khi thiết bị có mạng trở lại hoặc người dùng mở app | Đảm bảo người dùng không bỏ lỡ trạng thái cháy đang diễn ra (active incident) nếu push bị rơi hoặc thiết bị vừa bật lại sau khi offline. | Không có tác dụng cảnh báo tức thời khi đang offline/background. | **Cơ chế bắt buộc (Mandatory State Reconciliation)** mỗi khi app resume hoặc sự kiện network reconnect xảy ra. |

---

## 5. Phân biệt 3 Cấp độ Trạng thái Giao nhận Thông báo (`CONFIRMED` – Nguyên tắc thiết kế bắt buộc)

Trong toàn bộ hệ thống (Backend, Mobile, Admin Portal, Báo cáo vận hành và SLA), tuyệt đối **không được gộp chung** "đã gửi push" thành "người dùng đã nhận được cảnh báo". Phải tách bạch rõ 3 cấp độ độc lập:

```text
[1. Backend Notification Submission]
       │  Backend đẩy payload + device token vào hàng đợi / gọi API APNs/FCM
       ▼
[2. Push Service Acceptance (APNs / FCM)]
       │  APNs trả HTTP 200 (apns-id) hoặc FCM trả message_id
       │  ⚠️ CHỈ CÓ NGHĨA là Apple/Google đã tiếp nhận yêu cầu — CHƯA chắc thiết bị đã nhận!
       ▼
[3. Actual Device Receipt & User Acknowledgement (ACK)]
       ├── 3a. Device Receipt (Technical ACK): App / NotificationServiceExtension (iOS)
       │       hoặc FirebaseMessagingService (Android) gọi API xác nhận thiết bị đã nhận payload.
       │       (Lưu ý: iOS không luôn chạy extension nếu bị hạn chế năng lượng/mạng; Android có thể gửi tốt hơn khi woke up).
       └── 3b. User Acknowledgement (Human ACK): Người dùng mở thông báo / bấm nút "Tôi đã biết / Đang sơ tán / An toàn".
```

**Ý nghĩa vận hành (`PROPOSED`):**
- Dashboard của Ban quản lý phải hiển thị rõ từng chỉ số tách biệt: `Submitted` → `Accepted by Push Provider` → `Device Delivered (best-effort)` → `User Acknowledged`.
- Cơ chế leo thang (SMS / Voice Call fallback) cho nhân sự trực ban nên kích hoạt dựa trên việc **không có User ACK (hoặc Device Receipt)** sau ngưỡng thời gian định trước, thay vì dừng lại ở bước `Push Service Acceptance`.

---

## 6. Giới hạn Thực tế & Chiến lược Giảm thiểu Rủi ro (Mitigations)

### 6.1. Các giới hạn thực tế không thể loại bỏ hoàn toàn (`VERIFIED`)
1. **Thiết bị tắt nguồn, hết pin, chế độ máy bay hoặc mất sóng hoàn toàn**: Không có giải pháp phần mềm nào đánh thức được thiết bị.
2. **Người dùng từ chối quyền thông báo hoặc tắt Notification Channel**: Ứng dụng không được phép và không thể vượt quyền hệ điều hành.
3. **Nút gạt im lặng trên iOS (khi chưa có Critical Alerts) và DND trên Android (khi user chưa cấp ngoại lệ)**: Hệ điều hành sẽ chặn âm thanh.
4. **Độ trễ / mất gói từ APNs, FCM hoặc nhà mạng viễn thông**: Đây là hạ tầng bên thứ ba không có cam kết SLA tuyệt đối cho từng gói tin đơn lẻ.

### 6.2. Chiến lược giảm thiểu cụ thể (`PROPOSED`)
1. **Onboarding cấp quyền theo ngữ cảnh (Guided Safety Onboarding)**:
   - Không bật hộp thoại xin quyền ngay giây đầu tiên khi mở app; giải thích rõ mục đích an toàn trước khi gọi system prompt.
   - Xây dựng màn hình **"Kiểm tra Sức khỏe Cảnh báo" (Alert Readiness Check)** trong app, tự động kiểm tra và hiển thị trạng thái xanh/vàng/đỏ cho từng mục:
     - Quyền Notification (iOS/Android)
     - Quyền Critical Alerts / Time Sensitive (iOS)
     - Trạng thái Notification Channel `fire_emergency_alerts` & âm lượng (Android)
     - Trạng thái Battery Optimization & hướng dẫn theo từng hãng OEM (Samsung/Xiaomi/Oppo/Vivo)
     - Nút **"Gửi cảnh báo thử nghiệm" (Self-Test Alert)** để người dùng tự kiểm tra thực tế máy có đổ chuông/rung hay không.
2. **Quản lý vòng đời Push Token & Device Health Check định kỳ**:
   - Tự động làm mới và đồng bộ `device_token` (APNs/FCM) mỗi khi mở app hoặc khi `onNewToken` kích hoạt; xóa bỏ token lỗi (`Unregistered` / `InvalidToken` từ APNs/FCM).
   - Gửi kèm metadata trạng thái quyền (ví dụ: `notification_permission_status`, `critical_alert_granted`, `os_version`, `oem_manufacturer`, `last_active_at`) về Backend để Ban quản lý biết những thiết bị nào đang ở trạng thái "không sẵn sàng nhận cảnh báo" (`readiness_warning`).
3. **Chiến lược Fallback đa kênh theo phân tầng vai trò (Tiered Multi-Channel Escalation)**:
   - **Tầng 1 (Ban quản lý, bảo vệ, đội PCCC cơ sở)**: Push khẩn cấp + WebSocket (trên màn hình trực) → nếu chưa ACK sau 15–30 giây → tự động kích hoạt **Voice Call + SMS**.
   - **Tầng 2 (Cư dân)**: Push khẩn cấp (ưu tiên cao nhất được OS cho phép) + đồng bộ trạng thái active incident khi mở app; cân nhắc SMS bổ trợ nếu ngân sách và năng lực TPS nhà mạng cho phép (`UNKNOWN`).
4. **Truyền thông trung thực & Quản lý kỳ vọng người dùng (Honest UX & Legal Disclaimer)**:
   - Hiển thị rõ trong màn hình Onboarding, Settings và Điều khoản sử dụng: *"Ứng dụng là kênh cảnh báo bổ trợ, không thay thế còi/đèn báo cháy của tòa nhà. Khả năng phát âm thanh phụ thuộc vào cài đặt máy, kết nối mạng và giới hạn của hệ điều hành."*
   - **Tuyệt đối không** dùng ngôn ngữ quảng cáo kiểu *"Đảm bảo kêu 100% kể cả khi tắt tiếng"* trên giao diện nếu điều kiện OS không bảo đảm.

---

## 7. Cân nhắc Kiến trúc Nền tảng Mobile (`PROPOSED` – Chưa phải quyết định cuối cùng)

Phần này cung cấp so sánh trung lập để hỗ trợ tài liệu kiến trúc tổng thể (`SYSTEM_ARCHITECTURE_OPTIONS.md`) và `TECHNICAL_DECISION_REGISTER.md`. **Không chốt công nghệ ở Phase 0.**

| Tiêu chí | Option A: Native (Swift/iOS + Kotlin/Android) (`PROPOSED`) | Option B: Flutter (`PROPOSED`) | Option C: React Native (`PROPOSED`) |
|---|---|---|---|
| **Khả năng kiểm soát Critical Notifications & Native APIs** | **Tốt nhất.** Truy cập trực tiếp `UNUserNotificationCenter`, `NotificationServiceExtension` (Swift), `FirebaseMessagingService`, `NotificationChannel`, `USE_FULL_SCREEN_INTENT`, `AudioAttributes` (Kotlin) không qua lớp trung gian. | **Tốt (cần viết Native Platform Channel / Plugin).** Các plugin cộng đồng (`flutter_local_notifications`, `firebase_messaging`) hỗ trợ phần lớn tính năng cơ bản, nhưng với Critical Alerts, `NotificationServiceExtension`, Android 14 Full-Screen Intent và xử lý OEM edge cases vẫn **bắt buộc viết mã native Swift/Kotlin**. | **Khá–Tốt (cần Native Modules / Notifee).** Thư viện như Notifee hỗ trợ khá tốt, nhưng các luồng background/terminated phức tạp trên Android/iOS dễ gặp lỗi vòng đời JS runtime (headless JS) và vẫn cần mã native cho độ tin cậy cao. |
| **Độ ổn định khi App ở Background / Terminated** | **Cao nhất.** Không phải khởi động Dart VM hay JS Engine khi xử lý push nền, giảm nguy cơ bị OS kill vì vượt giới hạn bộ nhớ/thời gian (đặc biệt `NotificationServiceExtension` iOS bị giới hạn RAM rất chặt ~24MB). | **Trung bình–Cao** nếu toàn bộ logic xử lý push khẩn cấp & âm thanh được đặt ở lớp native (Swift/Kotlin) thay vì khởi chạy Dart isolate ở background. | **Trung bình** nếu phụ thuộc Headless JS; đạt mức **Cao** chỉ khi tách hoàn toàn phần nhận/hiển thị cảnh báo khẩn cấp xuống native Swift/Kotlin. |
| **Tốc độ phát triển & Chi phí đội ngũ** | Chi phí cao hơn (cần 2 codebase/2 chuyên môn iOS & Android riêng). | Tối ưu cho 1 đội ngũ phát triển UI chung cho iOS & Android. | Tối ưu nếu đội ngũ mạnh TypeScript/React (dùng chung kỹ năng với Web Admin Portal). |
| **Góc nhìn kỹ thuật cho bài toán Báo cháy** | Lựa chọn an toàn nhất về mặt kỹ thuật nếu ưu tiên tối đa độ tin cậy notification và ngân sách cho phép. | Khả thi tốt **với điều kiện** phần Critical Notification Handling (APNs Extension, FCM Service, Channel/Intent/Audio) được triển khai bằng **native Swift/Kotlin module** do đội ngũ kiểm soát trực tiếp. | Khả thi tương tự Flutter **với cùng điều kiện bắt buộc** đưa toàn bộ critical notification pipeline xuống native module, không dựa vào JS runtime khi app terminated. |

> **Nhận định sơ bộ (`PROPOSED`):** Dù chọn Native hay Cross-platform (Flutter/React Native), **lớp xử lý thông báo khẩn cấp (Critical Notification Layer)** nên được thiết kế ở tầng Native (Swift cho iOS, Kotlin cho Android) để tránh giới hạn RAM của iOS Notification Service Extension và tránh độ trễ/lỗi khởi động VM khi app Android bị đánh thức từ trạng thái terminated.

---

## 8. Câu hỏi Mở (Open Questions) & Rủi ro Chính cho Risk Register

### 8.1. Câu hỏi Mở cần làm rõ ở Phase 0/1 (`UNKNOWN`)
1. **Pháp nhân & hồ sơ Apple Critical Alerts**: Đơn vị nào (chủ đầu tư, công ty vận hành tòa nhà, hay đơn vị phát triển phần mềm) đứng tên tài khoản Apple Developer để nộp hồ sơ xin `com.apple.developer.usernotifications.critical-alerts`, và có sẵn tài liệu chứng minh tích hợp hệ thống báo cháy thực tế không?
2. **Phân nhóm người dùng nhận Fallback SMS/Voice**: Phạm vi nhận SMS và cuộc gọi tự động áp dụng cho nhóm nào (chỉ Ban quản lý/Bảo vệ/PCCC cơ sở, hay bao gồm cả toàn bộ cư dân)? Ngân sách dự kiến và hạn mức TPS/CPS của nhà cung cấp viễn thông tại Việt Nam là bao nhiêu?
3. **Chính sách Google Play với `USE_FULL_SCREEN_INTENT`**: Ứng dụng có chấp nhận fallback về Heads-up Notification + Alarm Audio trên Android 14+ nếu Google Play từ chối cấp tự động `USE_FULL_SCREEN_INTENT` không?
4. **Cơ cấu thiết bị mục tiêu**: Tỷ lệ phân bổ thực tế giữa iOS và các hãng Android (Samsung, Xiaomi, Oppo, Vivo, v.v.) và phiên bản OS tối thiểu cần hỗ trợ (ví dụ: iOS 15+, Android 10+) là gì?
5. **Quy định kiểm thử định kỳ (Fire Drill / Test Mode)**: Có cần chế độ diễn tập/kiểm thử tách biệt hoàn toàn về âm thanh và nhãn hiển thị (nhằm tránh làm người dùng tắt quyền thông báo do phiền nhiễu và tránh vi phạm chính sách lạm dụng Critical Alerts / FCM High Priority) không?

### 8.2. Rủi ro Chính đề xuất đưa vào `INITIAL_RISK_REGISTER.md`

| Mã đề xuất | Tên rủi ro | Mức độ ảnh hưởng | Khả năng xảy ra | Tóm tắt nguyên nhân & Biện pháp giảm thiểu đề xuất (`PROPOSED`) |
|---|---|---|---|---|
| `RISK-MOB-01` | **Apple từ chối hoặc kéo dài xét duyệt Critical Alerts Entitlement** | Cao | Trung bình–Cao | Apple xét duyệt rất chặt. **Giảm thiểu:** Nộp hồ sơ sớm ngay khi có prototype/tài liệu tích hợp; chuẩn bị sẵn phương án fallback `time-sensitive` + SMS/Voice Call cho nhóm trực ban. |
| `RISK-MOB-02` | **Google Play từ chối `USE_FULL_SCREEN_INTENT` hoặc quyền Bypass DND / Battery Optimization** | Trung bình–Cao | Trung bình–Cao | Chính sách Android 14+ chỉ ưu tiên Calling/Alarm Clock. **Giảm thiểu:** Thiết kế kiến trúc graceful degradation sang `IMPORTANCE_HIGH` heads-up notification + `USAGE_ALARM` và màn hình hướng dẫn người dùng tự bật quyền trong Settings. |
| `RISK-MOB-03` | **OEM Android (Xiaomi/Oppo/Vivo/Samsung) chặn/trì hoãn FCM khi chạy nền** | Cao | Cao | Cơ chế quản lý pin/Auto-start riêng của OEM đóng băng ứng dụng. **Giảm thiểu:** Tích hợp màn hình Alert Readiness Check nhận diện hãng máy và hướng dẫn cấu hình chi tiết; đo lường thực tế trên bộ thiết bị thật (real device matrix) ở Phase QA. |
| `RISK-MOB-04` | **FCM High-Priority bị Google hạ cấp (Deprioritization)** | Cao | Trung bình | Xảy ra nếu gửi High-Priority data message nhưng không hiển thị notification ngay. **Giảm thiểu:** Nghiêm cấm dùng High-Priority cho tin nhắn ngầm/thông thường; mọi High-Priority push bắt buộc hiển thị notification lập tức. |
| `RISK-MOB-05` | **Người dùng tắt quyền thông báo / gạt nút im lặng / thiết bị offline** | Cao | Cao | Hành vi tự nhiên của người dùng hoặc mất điện/mất mạng khi có cháy. **Giảm thiểu:** Cảnh báo trạng thái chưa sẵn sàng trong app, gửi device readiness status về Backend, áp dụng multi-channel fallback (SMS/Voice) cho lực lượng ứng trực và tuyên bố rõ vai trò bổ trợ của app. |
| `RISK-MOB-06` | **Nhầm lẫn giữa "Push Accepted" và "User Received" trên Dashboard** | Trung bình–Cao | Trung bình | Gây hiểu lầm rằng cư dân/bảo vệ đã nhận tin trong khi máy tắt/mất mạng. **Giảm thiểu:** Tách bạch 3 trạng thái (`Submitted` / `Provider Accepted` / `Device Receipt & User ACK`) trong hợp đồng API và giao diện Admin Portal. |
