# 梁山好汉图小程序 — 本地 Git 与双仓库提交记录

## 本地仓库位置
`C:\Users\86187\Desktop\AI工具\分享全家桶\梁山好汉图`

- 分支：`master`
- 远程 `origin`（Gitee）：https://gitee.com/autumn-23/ruoyi-sqlite-j6f-shuihuzhuan.git
- 远程 `github`（GitHub）：https://github.com/gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git

## 下次如何提交（任选其一）
1. **双击一键脚本**：直接双击本目录下的 `推送双仓库.bat`。
   - 自动执行 `git add -A`、如有改动自动 `git commit`（默认提交说明为当前时间），然后依次推送 Gitee 和 GitHub。
2. **命令行指定提交说明**：
   ```bat
   D:\Python310\python.exe -B tools\push_repos.py -m "本次修改说明"
   ```
3. **仅推送已有提交不新建 commit**：
   ```bat
   D:\Python310\python.exe -B tools\push_repos.py --push-only
   ```

## 注意事项
- `ruoyi-sqlite-j6f-plus/` 是嵌套在目录内的**另一个独立后台 Git 仓库**，已在 `.gitignore` 中排除，绝不会被带进本小程序仓库；`project.private.config.json`（微信私有配置）同样忽略不上传。
- 推送凭据使用 Windows 凭据管理器中已保存的 Gitee / GitHub（`gaotieyou-com`）凭据，本地脚本不记录明文密码。
- 本机直连 GitHub 时 `github.com` 会被 DNS 污染解析到异常 IP（如 `20.6.7.17`）导致 HTTPS 超时/重置。推送脚本会自动探测当前可用的 GitHub IP，仅在推送期间临时写入系统 hosts 并在结束（无论成功失败）后恢复原 hosts、刷新 DNS 缓存，不会留下过期 IP 记录。
