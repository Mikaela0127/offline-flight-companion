# Flight Companion

[English](README.md) | [简体中文](README.zh-Hans.md) | **繁體中文**

[![點個 Star 支持](https://img.shields.io/badge/%E9%BB%9E%E5%80%8B_Star_%E6%94%AF%E6%8C%81-f0b429?style=for-the-badge&logo=github&logoColor=1f2328)](https://github.com/Mikaela0127/offline-flight-companion)

> 本文件譯自英文版 [README.md](README.md)；兩者如有出入，以英文版為準。

給沒有椅背螢幕的航班用的離線飛行資訊 App，資料全部來自手機本身的感測器：GPS 地速、高度、航跡與位置、定位精度與時效、離線世界地圖，以及指南針。執行時不需要網路，飛航模式下也能用。

<p align="center">
  <img src="docs/screenshots/main.png" width="240" alt="主畫面：地速 907 km/h、GPS 高度 37,001 ft、航跡 0° N，上方是地圖卡片">
  <img src="docs/screenshots/map.png" width="240" alt="全螢幕離線地圖，顯示亞速群島以北的航跡">
  <img src="docs/screenshots/compass.png" width="240" alt="指南針卡片：手機朝向 8° N，錶盤上標出 GPS 航跡">
</p>
<p align="center"><sub>在 Android 模擬器中模擬的巡航：位置、速度、高度和指南針資料由腳本輸入，並非真實航班。</sub></p>

狀態：原型。以 Android 為目標平台（側載 APK）。iOS 可以建置為未簽署的 iOS 模擬器版本（見 [iOS](#ios模擬器版本未簽署)）；用 Xcode 簽署的版本已在一台 iPhone 上測試過。兩個平台都還沒有在飛行中測試。

介面提供英文、簡體中文和繁體中文。預設跟隨手機的語言，也可以在「設定」中切換。

## 安裝

1. 從 [Releases](https://github.com/Mikaela0127/offline-flight-companion/releases) 下載 APK。
2. 用發布說明中的 SHA-256 核對檔案：macOS 用 `shasum -a 256 <apk>`，Linux 用 `sha256sum <apk>`，Windows 用 `certutil -hashfile <apk> SHA256`。
3. 在手機上開啟它，並允許安裝不明應用程式。

需要 64 位元 ARM（arm64-v8a，近年的手機都是）的 Android 裝置，安裝檔約 225 MB，因為裡面包含世界地圖。每個發布版都用同一張憑證簽署，憑證的 SHA-256 是 `e083655dc804aad4fccb02c9749c6e3c2c847dd46367cd0a1d777055313ad5d5`（和檔案的 SHA-256 不是同一個值；可用 Android SDK 的 `apksigner verify --print-certs <apk>` 查看）。只有憑證相同時，更新才能覆蓋安裝舊版本。想自己建置，見 [Android APK](#android-apk獨立版搭機用)。

## 顯示內容

| 項目 | 資料來源 | 說明 |
|---|---|---|
| 地速（km/h、kt、mph） | `expo-location` `coords.speed`（m/s） | iOS 在數值無效時回傳 `-1`，顯示為 `—`。 |
| GPS 高度（ft、m、± 垂直精度） | `coords.altitude` | iOS：平均海平面以上。Android：WGS 84 橢球面以上（可能相差數十公尺）。 |
| 航跡（真北度數、方位） | `coords.heading` = GPS 對地航向 | 不是機頭朝向。速度低於 1 m/s 時隱藏，因為此時的航向只是雜訊。 |
| 手機朝向（指南針） | 本機模組 `modules/heading-sensor`：Android 讀取旋轉向量感測器，iOS 讀取 CoreMotion 的裝置動態資料。沒有該模組時（在它之前做的建置，或 iOS 模擬器）使用 `expo-location` 的 heading。`src/CompassCard.tsx`、`src/heading.ts` | 錶盤上的北針會隨手機轉動；綠色標記是平放手機頂部、或直立手機背面所指的方向（iOS 上的 `expo-location` 備援只跟隨頂部邊緣）。有磁偏角（取自 `expo-location`）時顯示真北，否則為磁北。會顯示平台自己估計的精度（±°；iOS 上為 CLHeading 的估計），並在錶盤上標出範圍。Android 上磁場強度顯示有干擾時還會提出警告。錶盤上也標出 GPS 航跡：在飛機上，金屬和電子裝置會讓磁力計偏轉，所以 GPS 航跡才是可靠的移動方向。 |
| 位置 | 緯度／經度 | |
| 狀態、上次定位距今時間、± 精度 | 定位時間戳記 | 30 秒內為綠色；30 秒起為琥珀色「資料過時」；2 分鐘起為紅色「訊號中斷」。過時的數字會變暗。 |
| 地圖 | `src/FlightMap.tsx`，內建 Protomaps 世界圖磚（縮放 0-7，約 190 MB） | 卡片會跟隨目前位置；點一下開啟全螢幕地圖：可拖曳、雙指縮放、旋轉，縮放範圍 0（全世界）到 10（一座大城市佔滿螢幕），「◎」重新置中。超過縮放 7 時只是放大，不會更詳細。 |
| 設定（右上角 ⚙） | `src/SettingsScreen.tsx`、`src/settings.tsx`、`src/units.ts` | 語言（系統預設／English／简体中文／繁體中文，見下文）、外觀（系統預設／淺色／深色；地圖會在 Protomaps 淺色與深色樣式間切換）、速度（km/h、kt、mph）、高度（ft、m；客艙高度也使用此單位）、座標（十進位或度分秒）。以 AsyncStorage 儲存在裝置上。 |
| 本次紀錄 | `src/flight.ts` | 首次定位耗時、定位在 30 秒內的時間佔比、定位次數、最高速度與高度。 |
| 客艙高度（氣壓計） | `expo-sensors` `Barometer`（hPa）→ ISA 氣壓高度 | 次要資訊並有標示：客艙有加壓，得到的是客艙高度，不是飛機高度。iOS 僅限實機（模擬器沒有）；許多 Android 手機都有。 |

App 啟動前的快取位置若被系統重送，會變暗顯示，也不算作首次定位。定位時效和本次紀錄的時間都以單調時鐘上的接收時間計算，因此手機時鐘不準（飛航模式下常見）也不會把即時定位誤判為過時。螢幕會保持常亮，因為手機鎖定後前景定位更新就會停止。

## 語言

「設定 → 語言」提供系統預設（預設值）、English、简体中文和繁體中文。系統預設會依序檢查手機的偏好語言（`expo-localization`），採用第一個 App 支援的語言：繁體字的中文，或沒有標明簡繁體時台灣、香港、澳門的中文（以及粵語），顯示繁體中文；其他中文顯示簡體中文；英文顯示英文。都不符合時，App 使用英文。

單位（km/h、kt、ft、m）、方位（N、NE…）、座標和地圖上的地名在所有語言中都維持原樣：內建的地圖樣式和字型只支援拉丁字母。字串都在 `src/i18n.ts`；新增語言只需在那裡多加一張字串表。

## 執行

地圖使用 MapLibre 的原生模組，所以 App 無法在 Expo Go 中執行，需要原生建置。支援的目標平台是 Android；iOS 在 iOS 模擬器中執行：

```bash
npm install
scripts/build-apk.sh                 # 獨立的 release APK，見下文
npx expo run:android                 # 或在已連接的手機上安裝開發版
scripts/build-ios.sh                 # 未簽署的 iOS 模擬器 release 建置，見下文
npx expo run:ios                     # 或在 iOS 模擬器中安裝開發版
```

兩個平台打包的是同一份離線地圖（`plugins/withMapAssets.js`）。

## Android APK（獨立版，搭機用）

```bash
scripts/build-apk.sh
# -> android/app/build/outputs/apk/release/app-release.apk
```

這個腳本只在本機執行（不用 EAS）。需要：

- JDK 17：`brew install openjdk@17`。
- Android SDK，包含 `platform-tools`、`platforms;android-37.0`、`build-tools;37.0.0`、`ndk;27.1.12297006` 和 `cmake;3.22.1`（`brew install --cask android-commandlinetools`，再用 `sdkmanager` 安裝）。
- 設定 `ANDROID_HOME`，可以放在環境變數或 `scripts/local.env`（從 `scripts/local.env.example` 複製）。該檔案也可以指定一個存放 SDK 的磁碟映像檔，腳本會在需要時掛載：適合 SDK 放在 exFAT 外接硬碟的情況，因為 exFAT 沒有 NDK 需要的符號連結和 Unix 權限。
- 離線地圖：`scripts/fetch-map-data.sh` 會下載一份 Protomaps 世界底圖版本，並把縮放 0-7（約 190 MB）擷取到 `map-data/`；需要時建置腳本會自動執行它。

建置只包含 arm64-v8a，並把記憶體限制在 3 GB 的 Gradle heap 和兩個 worker。發布版使用維護者的發布金鑰簽署，在 `scripts/local.env` 中指定（`RELEASE_KEYSTORE`、`RELEASE_KEY_ALIAS`、`RELEASE_CERT_SHA256`；見 `scripts/local.env.example`）。Gradle 完全接觸不到這把金鑰：建置完成後，`scripts/build-apk.sh` 用 `apksigner` 重新簽署，密碼從 macOS 鑰匙圈讀取，經管線從標準輸入傳給 `apksigner`，不會寫入檔案、命令列或環境變數。沒有發布金鑰時，用建置機器自己的 `~/.android/debug.keystore` 簽署（每台機器各不相同，側載自己建置的版本沒問題），絕不使用 React Native 範本附帶的 debug 金鑰：那把金鑰在每個專案中都一樣，是公開的。`scripts/build-apk.sh` 會顯示簽署憑證的 SHA-256；若是範本金鑰、簽署者不只一個，或設定了 `RELEASE_CERT_SHA256` 而憑證不符，建置就會失敗。Android 只接受同一把金鑰簽署的更新。這不是 Play 商店的發布版。

安裝方式：把 APK 複製到手機上開啟（允許「安裝不明應用程式」），或開啟 USB 偵錯後執行 `$ANDROID_HOME/platform-tools/adb install -r <apk>`。

## iOS（模擬器版本，未簽署）

```bash
scripts/build-ios.sh
# -> ios/build/Build/Products/Release-iphonesimulator/FlightCompanion.app
xcrun simctl install booted ios/build/Build/Products/Release-iphonesimulator/FlightCompanion.app
xcrun simctl launch booted local.personal.flightcompanion
```

這個腳本只在本機執行（不用 EAS），為 iOS 模擬器建置 Release 版 App，並關閉程式碼簽署：不需要 Apple ID、團隊、憑證或佈建描述檔。需要：

- 含 iOS 模擬器執行環境的 Xcode；安裝時需要一台已啟動的模擬器（`open -a Simulator`）。
- CocoaPods：`brew install cocoapods`。腳本會在 UTF-8 語系下執行 `pod install`；第一次執行會下載 CocoaPods 規格庫和 MapLibre 的 Swift 套件。
- `map-data/` 中的離線地圖，和 Android 相同（需要時腳本會執行 `scripts/fetch-map-data.sh`）。地圖會以 `map/` 複製進 App，所以 App 大小和 APK 差不多。

腳本依序執行 iOS 的 `expo prebuild`、`pod install` 和 `xcodebuild`，只建置本機的架構（設定 `IOS_SIM_ARCHS="arm64 x86_64"` 可同時建置兩種）。設定 `NOSYNC=1`（在環境變數或 `scripts/local.env` 中）時，它和 `build-apk.sh` 一樣把產生的資料夾放在 iCloud 雲碟同步範圍之外。

在模擬器中，可以從「Features → Location」設定位置或路線。模擬器沒有氣壓計，所以客艙高度卡片會顯示沒有氣壓計。

App 需要 iOS 17 或更新版本（`app.json` 中的 `ios.deploymentTarget`）。

### 安裝到 iPhone

模擬器版本不能在 iPhone 上執行，App 需要用你自己的 Apple 帳號簽署。以下步驟已用免費帳號（Personal Team）在一台 iPhone 上測試過：

1. 執行一次 `scripts/build-ios.sh`，它會產生 Xcode 專案並加入地圖。
2. 開啟 `ios/FlightCompanion.xcworkspace`，在 Xcode → Settings → Accounts 中加入你的 Apple 帳號。
3. 選擇 FlightCompanion target → Signing & Capabilities，選擇你的團隊，並填寫自己的 Bundle Identifier。
4. Product → Scheme → Edit Scheme → Run，把 Build Configuration 設為 **Release**。預設的 Debug 版要從 Mac 上的開發伺服器載入程式碼，離線時無法使用。
5. 在手機上開啟開發者模式（設定 → 隱私權與安全性），在 Xcode 中選擇這台手機作為執行目標，然後執行。
6. 如果 iOS 拒絕開啟 App，請在「設定 → 一般 → VPN 與裝置管理」中信任你的帳號。

使用免費帳號時，App 會在 7 天後無法開啟，需要從 Xcode 重新執行一次，所以請在接近飛行時安裝。再次執行 `scripts/build-ios.sh` 可能會重設團隊、Bundle Identifier 和建置設定。

## 測試

```bash
npm test            # src/*.test.ts 的單元測試（node --test）
npm run typecheck
```

## 檔案結構

- `App.tsx`：唯一的畫面。
- `src/sensors.ts`：hooks，包括 GPS 監看（BestForNavigation，約 1 Hz）、氣壓計、朝向。
- `src/flight.ts`、`src/units.ts`、`src/heading.ts`、`src/i18n.ts`：純邏輯，有單元測試：單位換算、原始欄位的有效性、ISA 氣壓高度、本次紀錄統計、指南針計算、介面字串與系統語言判斷。
- `src/FlightMap.tsx`、`src/CompassCard.tsx`、`src/SettingsScreen.tsx`：各張卡片。
- `modules/heading-sensor/`：一個小型本機 Expo 模組，提供融合後的朝向及其精度估計：Android 上讀取旋轉向量感測器，iOS 上讀取 CoreMotion。
- `plugins/withMapAssets.js`、`scripts/`：地圖打包（Android 與 iOS）、本機 APK 建置與 iOS 模擬器建置。

## 授權

程式碼：MIT（見 `LICENSE`）。`src/map/` 中自動產生的地圖樣式來自 Protomaps，採 BSD-3-Clause 授權；地圖資料 © OpenStreetMap contributors，採 ODbL 授權；Noto 字型採 SIL Open Font License。詳細內容與完整條款見 `THIRD_PARTY_NOTICES.md`。地圖資料和字型在建置時下載，不包含在本 repository 中。
