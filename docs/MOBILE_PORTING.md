# Android 和 iOS 移植指南

[返回项目首页](../README.md)

## Android

客户端使用系统 WebView 加载 APK 内的静态资源。最低安装版本为 Android 8.0，需要支持 `structuredClone` 等现代网页功能的新版 WebView。手机开房和加入见[互联网联机](../README.md#手机互联网联机)。使用电脑服务器时，应用可直接通过 `ws://` 连接局域网房主，公网连接使用 `wss://`。地址填写见[项目首页](../README.md#局域网联机)。

### 生成 APK

在项目首页的 Node.js 环境基础上，安装 JDK 21、Android SDK Platform 35 和 Build Tools 35.0.0。将 `JAVA_HOME` 和 `ANDROID_HOME` 分别指向 JDK 和 SDK 根目录。在项目根目录执行以下命令，已安装依赖时跳过第一条。

```sh
npm ci
npm run build:android
```

输出为 `dist/monopoly.apk`，构建时自动验证签名和对齐。保留本机首次生成的 `apps/client/android/debug.keystore`，以便后续覆盖安装。

## iOS

[Capacitor 配置](../apps/client/capacitor.config.ts)用于 iOS 封装，需要 macOS 和 Xcode 26 或更高版本。先在项目根目录安装依赖并构建客户端。

```sh
npm install -w @monopoly/client @capacitor/core@8
npm install -D -w @monopoly/client @capacitor/cli@8
npm run build
```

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

## 联机地址和网络安全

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

### iOS ATS 与本地网络访问

日常使用设备信任的 `wss://` 端点，沿用 ATS 默认策略。若需在局域网内连接服务，在 App 目标的 `Info.plist` 提供 `NSLocalNetworkUsageDescription`，并在真机上授权访问本地网络。若调试构建必须连接明文端点，按目标系统在该构建的 `NSAppTransportSecurity` 下配置本地网络或指定测试地址的例外。切到日常构建时使用默认 ATS 配置。[Apple ATS 设置](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity) · [局域网 ATS 例外](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowslocalnetworking) · [局域网授权文案](https://developer.apple.com/documentation/bundleresources/information-property-list/nslocalnetworkusagedescription)

## 真机检查清单

- [ ] **触控。** 棋盘已有单指拖动、双指捏合和点按选格。验证松开双指时不会误选格子、棋盘外的面板可正常滚动，以及长地名、卡牌目标和操作按钮在小屏幕上可触达。
- [ ] **安全区。** 在刘海屏、底部手势区和软键盘弹出时检查按钮，并核对 iOS 自动内边距与 CSS 是否重复留白。
- [ ] **前后台切换。** iOS 封装时接入 `@capacitor/app` 的 `appStateChange`，回到前台时检查连接并复用 WebSocket 重连流程。按[联机时序](ARCHITECTURE.md#八人同步与重连)恢复原座位，收到新的 `state_sync` 后恢复操作。真机验证锁屏、切后台、切换 Wi-Fi 与蜂窝网络，以及凭证失效后能回到大厅。[Capacitor App 事件](https://capacitorjs.com/docs/v8/apis/app)
- [ ] **应用图标。** iOS 需准备至少 1024 × 1024 的图标源图。在客户端工作区安装 `@capacitor/assets` 后，按官方文件命名放入 `apps/client/assets` 并运行 `npx capacitor-assets generate`。检查 Android 和 iOS 主屏图标的实际裁切。[Capacitor 图标生成](https://capacitorjs.com/docs/v8/guides/splash-screens-and-icons)
- [ ] **横竖屏。** Android 支持横竖屏切换，iOS 在 App 目标设置 Supported Device Orientations。验证旋转、iPad 分屏和 Android 大屏上的棋盘与操作面板布局，系统可能在大屏或多任务模式下放宽锁定。[Capacitor 屏幕方向](https://capacitorjs.com/docs/v8/guides/screen-orientation)
