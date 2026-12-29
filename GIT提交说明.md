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
- **Gitee 推送**：使用 Windows 凭据管理器中已保存的凭据，走 HTTPS，无需额外操作。
- **GitHub 推送走 SSH（重要）**：本机直连 `github.com` 的 HTTPS 存在 DNS 污染与连接重置，因此本仓库已配置为：
  - `github` 的 fetch 地址仍为官方 `https://github.com/gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git`；
  - `github` 的 push 地址为 `git@github-shuihu:gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git`（通过 `git config remote.github.pushurl` 设置，也可查看 `git remote -v`）。
  - 认证使用**仓库级 Deploy Key（写权限，仅限本仓库）**：私钥文件 `C:\Users\86187\.ssh\shuihu_deploy_ed25519`，公钥已添加到 GitHub 仓库的 Settings → Deploy keys（名称 `local-pc-shuihu-push`）。SSH 别名 `github-shuihu` 配置在 `C:\Users\86187\.ssh\config` 末尾独立段落中，不影响本机其它 GitHub 仓库。
  - 因此在当前目录直接执行 `git push github master` 同样可用，无需代理或改 hosts。
