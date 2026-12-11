# Android 和 iOS 移植指南

[返回项目首页](../README.md)

[Capacitor 配置](../apps/client/capacitor.config.ts)将 `apps/client/dist` 内的前端资源打包进应用。游戏服务端单独运行，手机在大厅填写服务器地址。Android 和 iOS 原生工程在首次移植时生成。

## 1. 准备工具与前端资源

| 平台 | 所需工具 |
| --- | --- |
| 共用 | Node.js 22.12 或更高，npm 10 或更高。以下步骤以 Capacitor 8 为例，各 `@capacitor/*` 平台包和 CLI 使用同一主版本。 |
| Android | Android Studio 2025.2.1 或更高，按生成工程的 `compileSdkVersion` 安装对应 Android SDK。 |
| iOS | macOS、Xcode 26 或更高及 Xcode 命令行工具。通过 `xcode-select --install` 安装命令行工具，使用 Xcode 的签名团队运行真机或导出 IPA。 |

在项目根目录执行以下命令。已安装项目依赖时可跳过 `npm ci`。首次接入时添加 Capacitor 依赖，再生成静态资源。

```sh
npm ci
npm install -w @monopoly/client @capacitor/core@8
npm install -D -w @monopoly/client @capacitor/cli@8
npm run build
```

确认 `apps/client/dist/index.html` 存在。原生平台的 `npx cap` 命令均在 `apps/client` 下执行，以便 CLI 读取本项目的配置。改动前端后，在项目根目录重新构建，再到客户端目录执行 `npx cap sync android` 或 `npx cap sync ios`。 [Capacitor 安装](https://capacitorjs.com/docs/v8/getting-started) · [工具版本要求](https://capacitorjs.com/docs/v8/getting-started/environment-setup)

## 2. Android · APK 与 AAB

从项目根目录执行。已有 `apps/client/android` 工程时跳过依赖安装和 `cap add`。

```sh
npm install -w @monopoly/client @capacitor/android@8
cd apps/client
npx cap add android
npx cap sync android
npx cap open android
```

连接开启 USB 调试的手机，或在 Android Studio 中创建模拟器。用 IDE 的 **Run** 按钮启动，也可在 `apps/client` 执行 `npx cap run android`。

| 产物 | 构建方式 | 输出 |
| --- | --- | --- |
| 调试 APK | 在 `apps/client/android` 执行 `./gradlew.bat assembleDebug`（Windows PowerShell）或 `./gradlew assembleDebug`（macOS/Linux） | `app/build/outputs/apk/debug/app-debug.apk`，可用 `adb install -r` 安装 |
| 签名 APK 或 AAB | 在 Android Studio 选择 **Build → Generate Signed Bundle / APK**，选择 APK 或 Android App Bundle，选取本地签名密钥并生成 `release` | 向导显示输出目录。APK 可直接安装，AAB 用于生成各设备对应的 APK |

[Gradle 命令行构建](https://developer.android.com/build/building-cmdline) · [Android 签名构建](https://developer.android.com/build/build-for-release)

## 3. iOS · IPA

在 Mac 的项目根目录执行。已有 `apps/client/ios` 工程时跳过依赖安装和 `cap add`。Capacitor 8 新建的 iOS 工程默认使用 Swift Package Manager。

```sh
npm install -w @monopoly/client @capacitor/ios@8
cd apps/client
npx cap add ios
npx cap sync ios
npx cap open ios
```

1. 在 Xcode 的 App 目标中打开 **Signing & Capabilities**，选择自己的 Team 并确认 Bundle Identifier 与 Capacitor 的 `appId` 一致。
2. 选择模拟器或已连接的 iPhone，通过 **Product → Run** 进行测试。也可在客户端目录执行 `npx cap run ios`。
3. 导出 IPA 时，选择通用 iOS 真机目标，执行 **Product → Archive**。在 Organizer 中选中归档，进入 **Distribute App**，按签名配置选择 **Debugging** 或 **Release Testing** 并导出。导出目录内的 `.ipa` 可安装到描述文件中登记的设备。 [Xcode 注册设备与导出 IPA](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices)

已配置团队和签名时，也可在客户端目录用下列命令导出调试 IPA，将 `YOUR_TEAM_ID` 换成实际团队 ID。以 CLI 打印的路径为准。 [Capacitor 打包命令](https://capacitorjs.com/docs/v8/cli/commands/build)

```sh
npx cap build ios --xcode-team-id YOUR_TEAM_ID --xcode-export-method debugging
```

## 4. 联机地址和网络安全

### 公网 WSS

在服务主机上构建项目并执行 `node apps/server/dist/index.js`。Nginx 与服务端同机时，将域名解析到主机并配置设备信任的 TLS 证书。公开入口使用 443 端口，3001 端口留给同机反向代理。下面以 `play.example.com` 为例，把 `map` 和 `server` 放在 Nginx 的 `http` 块内，并替换实际域名和证书路径。

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name play.example.com;
    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 10m;
    }
}
```

执行 `nginx -t` 检查配置，成功后执行 `nginx -s reload`。先在手机用浏览器访问 `https://play.example.com/health`，检查证书和服务是否正常，再在大厅填写 `wss://play.example.com`，用两台设备验证创建房间和加入。反向代理须转发 WebSocket Upgrade，空闲连接受代理超时限制。[Nginx WebSocket 代理](https://nginx.org/en/docs/http/websocket.html)

### Android Network Security Config

日常使用 `wss://`，保留配置中的 HTTPS WebView，并关闭明文连接和混合内容。原生工程如配置了 `android:networkSecurityConfig`，其 XML 可在 `base-config` 使用 `cleartextTrafficPermitted="false"`。

只在局域网调试构建中连接 `ws://<IP>:3001` 时，可临时将 `server.cleartext` 设为 `true`，并检查调试构建的 Network Security Config 是否允许测试地址。HTTPS WebView 还有混合内容限制，可在该调试配置中临时改用 `server.androidScheme: 'http'`，随后执行 `npx cap sync android`。切回日常构建时恢复默认配置并重新同步。[Capacitor WebView 配置](https://capacitorjs.com/docs/v8/config) · [Android 网络安全配置](https://developer.android.com/privacy-and-security/security-config)

### iOS ATS 与本地网络访问

日常使用设备信任的 `wss://` 端点，沿用 ATS 默认策略。若需在局域网内连接服务，在 App 目标的 `Info.plist` 提供 `NSLocalNetworkUsageDescription`，并在真机上授权访问本地网络。若调试构建必须连接明文端点，按目标系统在该构建的 `NSAppTransportSecurity` 下配置本地网络或指定测试地址的例外。切到日常构建时使用默认 ATS 配置。[Apple ATS 设置](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity) · [局域网 ATS 例外](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowslocalnetworking) · [局域网授权文案](https://developer.apple.com/documentation/bundleresources/information-property-list/nslocalnetworkusagedescription)

## 5. 真机检查清单

- [ ] **触控。** 棋盘已有单指拖动、双指捏合和点按选格。验证松开双指时不会误选格子、棋盘外的面板可正常滚动，以及长地名、卡牌目标和操作按钮在小屏幕上可触达。
- [ ] **安全区。** 移植时在 `apps/client/index.html` 的 viewport 元信息中加入 `viewport-fit=cover`，沿用样式中的 `env(safe-area-inset-*)`。在刘海屏、底部手势区和软键盘弹出时检查按钮，并核对 iOS 自动内边距与 CSS 是否重复留白。
- [ ] **前后台切换。** 接入 `@capacitor/app` 的 `appStateChange`，回到前台时检查连接并复用 WebSocket 重连流程。按[联机时序](ARCHITECTURE.md#八人同步与重连)恢复原座位，收到新的 `state_sync` 后恢复操作。真机验证锁屏、切后台、切换 Wi-Fi 与蜂窝网络，以及凭证失效后能回到大厅。[Capacitor App 事件](https://capacitorjs.com/docs/v8/apis/app)
- [ ] **应用图标。** 准备至少 1024 × 1024 的图标源图。在客户端工作区安装 `@capacitor/assets` 后，按官方文件命名放入 `apps/client/assets` 并运行 `npx capacitor-assets generate`。检查 Android 自适应图标与 iOS 主屏图标的实际裁切。[Capacitor 图标生成](https://capacitorjs.com/docs/v8/guides/splash-screens-and-icons)
- [ ] **横竖屏。** 在真机确认首版采用固定横屏或固定竖屏后，Android 在主 Activity 设置 `android:screenOrientation`，iOS 在 App 目标设置 Supported Device Orientations。验证旋转、iPad 分屏和 Android 大屏上的棋盘与操作面板布局，系统可能在大屏或多任务模式下放宽锁定。[Capacitor 屏幕方向](https://capacitorjs.com/docs/v8/guides/screen-orientation)
