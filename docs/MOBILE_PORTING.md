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

iPhone 使用 Safari 主屏幕网页 App，安装方法见[项目首页](../README.md#iphone-添加到主屏幕)。在项目根目录安装依赖后执行 `npm run build:ios`，将 `dist/ios/` 的内容整体发布到 HTTPS 站点。本项目使用 GitHub Pages 的 `gh-pages` 分支根目录，更新源码后需另行发布构建产物。不要将 APK、签名文件或源码放进站点目录。

游戏使用相对路径，支持部署在子目录。首次联网时 Service Worker 缓存入口、地图及游戏资源。更新时先保存新版本，所有旧版窗口关闭后切换，以免中断正在进行的对局。电脑房间需使用下方 WSS 配置，手机互联网房间不依赖电脑。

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

## 真机检查清单

- [ ] **触控。** 棋盘已有单指拖动、双指捏合和点按选格。验证松开双指时不会误选格子、棋盘外的面板可正常滚动，以及长地名、卡牌目标和操作按钮在小屏幕上可触达。
- [ ] **安全区。** 在刘海屏、底部手势区和软键盘弹出时检查按钮，并核对 iOS 自动内边距与 CSS 是否重复留白。
- [ ] **离线启动。** 从主屏幕打开并确认「已可离线」，关闭游戏后开启飞行模式，再从图标进入 AI 对局。
- [ ] **联机。** 在 iPhone 和安卓间互换房主，核对邀请码、准备和掷骰同步。房主保持前台，客人短时切换网络后检查座位恢复。
- [ ] **横竖屏。** 旋转手机，确认棋盘、操作面板和弹窗可见。
