# Flight Companion

[English](README.md) | **简体中文** | [繁體中文](README.zh-Hant.md)

[![点个 Star 支持](https://img.shields.io/badge/%E7%82%B9%E4%B8%AA_Star_%E6%94%AF%E6%8C%81-f0b429?style=for-the-badge&logo=github&logoColor=1f2328)](https://github.com/Mikaela0127/offline-flight-companion)

> 本文译自英文版 [README.md](README.md)；两者如有出入，以英文版为准。

为没有椅背屏幕的航班准备的离线飞行信息应用，数据全部来自手机自带的传感器：GPS 地速、高度、航迹和位置、定位精度与时效、离线世界地图，以及指南针。运行时不需要网络，飞行模式下也能用。

<p align="center">
  <img src="docs/screenshots/main.png" width="240" alt="主画面：地速 907 km/h、GPS 高度 37,001 ft、航迹 0° N，上方是地图卡片">
  <img src="docs/screenshots/map.png" width="240" alt="全屏离线地图，显示亚速尔群岛以北的航迹">
  <img src="docs/screenshots/compass.png" width="240" alt="指南针卡片：手机朝向 8° N，表盘上标出 GPS 航迹">
</p>
<p align="center"><sub>在 Android 模拟器中模拟的巡航：位置、速度、高度和指南针数据由脚本输入，并非真实航班。</sub></p>

状态：原型。以 Android 为目标平台（侧载 APK）。iOS 可以构建为未签名的 iOS 模拟器版本（见 [iOS](#ios模拟器版本未签名)）；用 Xcode 签名的版本已在一台 iPhone 上测试过。两个平台都还没有在飞行中测试。

界面提供英文、简体中文和繁体中文。默认跟随手机的语言，也可以在“设置”中切换。

## 安装

1. 从 [Releases](https://github.com/Mikaela0127/offline-flight-companion/releases) 下载 APK。
2. 用发布说明里的 SHA-256 核对文件：macOS 用 `shasum -a 256 <apk>`，Linux 用 `sha256sum <apk>`，Windows 用 `certutil -hashfile <apk> SHA256`。
3. 在手机上打开它，并允许安装未知应用。

需要 64 位 ARM（arm64-v8a，近年的手机都是）的 Android 设备，安装包约 225 MB，因为里面包含世界地图。每个发布版都用同一张证书签名，证书的 SHA-256 是 `e083655dc804aad4fccb02c9749c6e3c2c847dd46367cd0a1d777055313ad5d5`（和文件的 SHA-256 不是同一个值；可用 Android SDK 的 `apksigner verify --print-certs <apk>` 查看）。只有证书相同时，更新才能覆盖安装旧版本。想自己构建，见 [Android APK](#android-apk独立版乘机用)。

## 显示内容

| 项目 | 数据来源 | 说明 |
|---|---|---|
| 地速（km/h、kt、mph） | `expo-location` `coords.speed`（m/s） | iOS 在数值无效时返回 `-1`，显示为 `—`。 |
| GPS 高度（ft、m、± 垂直精度） | `coords.altitude` | iOS：平均海平面以上。Android：WGS 84 椭球面以上（可能相差几十米）。 |
| 航迹（真北度数、方位） | `coords.heading` = GPS 对地航向 | 不是机头朝向。速度低于 1 m/s 时隐藏，因为此时的航向只是噪声。 |
| 手机朝向（指南针） | 本地模块 `modules/heading-sensor`：Android 读取旋转矢量传感器，iOS 读取 CoreMotion 的设备运动数据。没有该模块时（在它之前做的构建，或 iOS 模拟器）使用 `expo-location` 的 heading。`src/CompassCard.tsx`、`src/heading.ts` | 表盘上的北针随手机转动；绿色标记是平放手机顶部、或竖起手机背面所指的方向（iOS 上的 `expo-location` 后备只跟随顶部边缘）。有磁偏角（来自 `expo-location`）时显示真北，否则为磁北。会显示平台自身估计的精度（±°；iOS 上为 CLHeading 的估计），并在表盘上标出范围。Android 上磁场强度显示有干扰时还会发出警告。表盘上也标出 GPS 航迹：在飞机上，金属和电子设备会使磁力计偏转，所以 GPS 航迹才是可靠的移动方向。 |
| 位置 | 纬度／经度 | |
| 状态、上次定位距今时间、± 精度 | 定位时间戳 | 30 秒内为绿色；30 秒起为琥珀色“数据过时”；2 分钟起为红色“信号丢失”。过时的数字会变暗。 |
| 地图 | `src/FlightMap.tsx`，内置 Protomaps 世界地图瓦片（缩放 0-7，约 190 MB） | 卡片跟随当前位置；点按打开全屏地图：可拖动、双指缩放、旋转，缩放范围 0（全世界）到 10（一座大城市占满屏幕），“◎”重新居中。超过缩放 7 时只是放大，不会更详细。 |
| 设置（右上角 ⚙） | `src/SettingsScreen.tsx`、`src/settings.tsx`、`src/units.ts` | 语言（跟随系统／English／简体中文／繁體中文，见下文）、外观（跟随系统／浅色／深色；地图会在 Protomaps 浅色和深色样式间切换）、速度（km/h、kt、mph）、高度（ft、m；客舱高度也使用此单位）、坐标（十进制或度分秒）。通过 AsyncStorage 保存在设备上。 |
| 本次记录 | `src/flight.ts` | 首次定位耗时、定位在 30 秒内的时间占比、定位次数、最高速度和高度。 |
| 客舱高度（气压计） | `expo-sensors` `Barometer`（hPa）→ ISA 气压高度 | 次要信息并有标注：客舱有增压，得到的是客舱高度，不是飞机高度。iOS 仅限真机（模拟器没有）；许多 Android 手机都有。 |

应用启动前的缓存位置如果被系统重新发送，会变暗显示，也不算作首次定位。定位时效和本次记录的时间都按单调时钟上的接收时间计算，因此手机时钟不准（飞行模式下很常见）也不会把实时定位误判为过时。屏幕会保持常亮，因为手机锁屏后前台定位更新就会停止。

## 语言

“设置 → 语言”提供跟随系统（默认）、English、简体中文和繁體中文。跟随系统时会依次检查手机的首选语言（`expo-localization`），采用第一个应用支持的语言：繁体字的中文，或未标明简繁体时台湾、香港、澳门的中文（以及粤语），显示繁体中文；其他中文显示简体中文；英文显示英文。都不符合时，应用使用英文。

单位（km/h、kt、ft、m）、方位（N、NE…）、坐标和地图上的地名在所有语言中都保持原样：内置的地图样式和字体只支持拉丁字母。字符串都在 `src/i18n.ts` 中；新增语言只需在那里加一张字符串表。

## 运行

地图使用 MapLibre 的原生模块，所以应用无法在 Expo Go 中运行，需要原生构建。支持的目标平台是 Android；iOS 在 iOS 模拟器中运行：

```bash
npm install
scripts/build-apk.sh                 # 独立的 release APK，见下文
npx expo run:android                 # 或在已连接的手机上安装开发版
scripts/build-ios.sh                 # 未签名的 iOS 模拟器 release 构建，见下文
npx expo run:ios                     # 或在 iOS 模拟器中安装开发版
```

两个平台打包的是同一份离线地图（`plugins/withMapAssets.js`）。

## Android APK（独立版，乘机用）

```bash
scripts/build-apk.sh
# -> android/app/build/outputs/apk/release/app-release.apk
```

这个脚本只在本地运行（不用 EAS）。需要：

- JDK 17：`brew install openjdk@17`。
- Android SDK，包含 `platform-tools`、`platforms;android-37.0`、`build-tools;37.0.0`、`ndk;27.1.12297006` 和 `cmake;3.22.1`（`brew install --cask android-commandlinetools`，再用 `sdkmanager` 安装）。
- 设置 `ANDROID_HOME`，可以放在环境变量或 `scripts/local.env`（从 `scripts/local.env.example` 复制）。该文件也可以指定一个存放 SDK 的磁盘映像，脚本会在需要时挂载：适合 SDK 放在 exFAT 移动硬盘上的情况，因为 exFAT 没有 NDK 需要的符号链接和 Unix 权限。
- 离线地图：`scripts/fetch-map-data.sh` 会下载一份 Protomaps 世界底图版本，并把缩放 0-7（约 190 MB）提取到 `map-data/`；需要时构建脚本会自动运行它。

构建只包含 arm64-v8a，并把内存限制在 3 GB 的 Gradle heap 和两个 worker。发布版使用维护者的发布密钥签名，在 `scripts/local.env` 中指定（`RELEASE_KEYSTORE`、`RELEASE_KEY_ALIAS`、`RELEASE_CERT_SHA256`；见 `scripts/local.env.example`）。Gradle 完全接触不到这把密钥：构建完成后，`scripts/build-apk.sh` 用 `apksigner` 重新签名，密码从 macOS 钥匙串读取，经管道从标准输入传给 `apksigner`，不会写入文件、命令行或环境变量。没有发布密钥时，用构建机器自己的 `~/.android/debug.keystore` 签名（每台机器各不相同，侧载自己构建的版本没问题），绝不使用 React Native 模板自带的 debug 密钥：那把密钥在每个项目中都一样，是公开的。`scripts/build-apk.sh` 会显示签名证书的 SHA-256；若是模板密钥、签名者不止一个，或设置了 `RELEASE_CERT_SHA256` 而证书不符，构建就会失败。Android 只接受同一密钥签名的更新。这不是 Play 商店的发布版。

安装方式：把 APK 复制到手机上打开（允许“安装未知应用”），或开启 USB 调试后运行 `$ANDROID_HOME/platform-tools/adb install -r <apk>`。

## iOS（模拟器版本，未签名）

```bash
scripts/build-ios.sh
# -> ios/build/Build/Products/Release-iphonesimulator/FlightCompanion.app
xcrun simctl install booted ios/build/Build/Products/Release-iphonesimulator/FlightCompanion.app
xcrun simctl launch booted local.personal.flightcompanion
```

这个脚本只在本机运行（不用 EAS），为 iOS 模拟器构建 Release 版应用，并关闭代码签名：不需要 Apple ID、团队、证书或描述文件。需要：

- 带有 iOS 模拟器运行时的 Xcode；安装时需要一台已启动的模拟器（`open -a Simulator`）。
- CocoaPods：`brew install cocoapods`。脚本会在 UTF-8 语言环境下运行 `pod install`；第一次运行会下载 CocoaPods 规格库和 MapLibre 的 Swift 包。
- `map-data/` 中的离线地图，与 Android 相同（需要时脚本会运行 `scripts/fetch-map-data.sh`）。地图会以 `map/` 复制进应用，所以应用大小和 APK 差不多。

脚本依次运行 iOS 的 `expo prebuild`、`pod install` 和 `xcodebuild`，只构建本机的架构（设置 `IOS_SIM_ARCHS="arm64 x86_64"` 可同时构建两种）。设置 `NOSYNC=1`（在环境变量或 `scripts/local.env` 中）时，它和 `build-apk.sh` 一样把生成的文件夹放在 iCloud 云盘同步范围之外。

在模拟器中，可以通过“Features → Location”设置位置或路线。模拟器没有气压计，所以客舱高度卡片会显示没有气压计。

应用需要 iOS 17 或更新版本（`app.json` 中的 `ios.deploymentTarget`）。

### 安装到 iPhone

模拟器版本不能在 iPhone 上运行，应用需要用你自己的 Apple 账户签名。以下步骤已用免费账户（Personal Team）在一台 iPhone 上测试过：

1. 运行一次 `scripts/build-ios.sh`，它会生成 Xcode 项目并加入地图。
2. 打开 `ios/FlightCompanion.xcworkspace`，在 Xcode → Settings → Accounts 中添加你的 Apple 账户。
3. 选择 FlightCompanion target → Signing & Capabilities，选择你的团队，并填写自己的 Bundle Identifier。
4. Product → Scheme → Edit Scheme → Run，把 Build Configuration 设为 **Release**。默认的 Debug 版要从 Mac 上的开发服务器加载代码，离线时无法使用。
5. 在手机上开启开发者模式（设置 → 隐私与安全性），在 Xcode 中选择这台手机作为运行目标，然后运行。
6. 如果 iOS 拒绝打开应用，请在“设置 → 通用 → VPN 与设备管理”中信任你的账户。

使用免费账户时，应用 7 天后将无法打开，需要从 Xcode 重新运行一次，所以请在临近飞行时安装。再次运行 `scripts/build-ios.sh` 可能会重置团队、Bundle Identifier 和构建配置。

## 测试

```bash
npm test            # src/*.test.ts 的单元测试（node --test）
npm run typecheck
```

## 文件结构

- `App.tsx`：唯一的界面。
- `src/sensors.ts`：hooks，包括 GPS 监听（BestForNavigation，约 1 Hz）、气压计、朝向。
- `src/flight.ts`、`src/units.ts`、`src/heading.ts`、`src/i18n.ts`：纯逻辑，有单元测试：单位换算、原始字段的有效性、ISA 气压高度、本次记录统计、指南针计算、界面字符串和系统语言判断。
- `src/FlightMap.tsx`、`src/CompassCard.tsx`、`src/SettingsScreen.tsx`：各张卡片。
- `modules/heading-sensor/`：一个小型本地 Expo 模块，提供融合后的朝向及其精度估计：Android 上读取旋转矢量传感器，iOS 上读取 CoreMotion。
- `plugins/withMapAssets.js`、`scripts/`：地图打包（Android 和 iOS）、本地 APK 构建和 iOS 模拟器构建。

## 许可证

代码：MIT（见 `LICENSE`）。`src/map/` 中自动生成的地图样式来自 Protomaps，采用 BSD-3-Clause 许可；地图数据 © OpenStreetMap contributors，采用 ODbL 许可；Noto 字体采用 SIL Open Font License。详细内容和完整条款见 `THIRD_PARTY_NOTICES.md`。地图数据和字体在构建时下载，不包含在本仓库中。
