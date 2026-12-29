# -*- coding: utf-8 -*-
"""
梁山好汉图小程序：一键提交并推送到 Gitee（origin）与 GitHub（github）双仓库。

用法：
    python tools/push_repos.py                     # 自动提交未提交改动并推送双仓库
    python tools/push_repos.py -m "提交说明"        # 指定提交说明
    python tools/push_repos.py --push-only          # 不新建提交，仅推送当前分支

远程与认证说明：
- 远程 origin：
  - fetch/push 均为 https://gitee.com/autumn-23/ruoyi-sqlite-j6f-shuihuzhuan.git
  - 凭据由 Git Credential Manager（Windows 凭据管理器）自动提供
- 远程 github：
  - fetch：https://github.com/gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git
  - push  ：git@github-shuihu:gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git
  - 说明：本机访问 github.com 的 HTTPS 存在 DNS 污染与连接重置，因此 push 走 SSH 22 端口。
    使用仓库级 Deploy Key（写权限，仅授权本仓库），专用私钥位于
    C:\\Users\\86187\\.ssh\\shuihu_deploy_ed25519，SSH 别名配置在 C:\\Users\\86187\\.ssh\\config 的
    `Host github-shuihu` 段（不影响本机其它 GitHub 仓库）。这样以后直接 `git push github` 也走 SSH。
"""
import argparse
import datetime
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GITEE_URL = "https://gitee.com/autumn-23/ruoyi-sqlite-j6f-shuihuzhuan.git"
GITHUB_HTTPS_URL = "https://github.com/gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git"
GITHUB_SSH_PUSH_URL = "git@github-shuihu:gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git"
BRANCH = "master"
SSH_EXE = r"C:\Windows\System32\OpenSSH\ssh.exe"
SSH_KEY = r"C:\Users\86187\.ssh\shuihu_deploy_ed25519"


def get_git_env():
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    # 指定专用私钥与 BatchMode，防止非交互环境弹出密码提示卡死
    env["GIT_SSH_COMMAND"] = '"%s" -i "%s" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=10' % (SSH_EXE, SSH_KEY)
    return env


GIT_ENV = get_git_env()


def run(cmd, check=True, cwd=ROOT):
    print("[RUN]", " ".join(cmd), flush=True)
    p = subprocess.run(cmd, cwd=cwd, env=GIT_ENV, text=True, capture_output=True)
    out = (p.stdout or "").strip()
    err = (p.stderr or "").strip()
    if out:
        print(out, flush=True)
    if err:
        print(err, flush=True)
    if check and p.returncode != 0:
        raise RuntimeError("命令执行失败 (exit=%s): %s\n%s" % (p.returncode, " ".join(cmd), err))
    return p.returncode, out, err


def ensure_remotes():
    code, out, _ = run(["git", "remote", "get-url", "origin"], check=False)
    if code != 0 or out.strip() != GITEE_URL:
        run(["git", "remote", "remove", "origin"], check=False)
        run(["git", "remote", "add", "origin", GITEE_URL])

    code, out, _ = run(["git", "remote", "get-url", "github"], check=False)
    if code != 0 or out.strip() != GITHUB_HTTPS_URL:
        run(["git", "remote", "remove", "github"], check=False)
        run(["git", "remote", "add", "github", GITHUB_HTTPS_URL])
    # 保持 fetch 地址为官方 https，push 走稳定的 SSH 别名通道
    run(["git", "remote", "set-url", "--push", "github", GITHUB_SSH_PUSH_URL])

    if not os.path.isfile(SSH_KEY):
        raise RuntimeError("缺少 GitHub 推送专用 SSH 私钥: " + SSH_KEY)


def main():
    ap = argparse.ArgumentParser(description="推送梁山好汉图到 Gitee 与 GitHub")
    ap.add_argument("-m", "--message", default="", help="提交说明（默认自动生成时间戳说明）")
    ap.add_argument("--push-only", action="store_true", help="不创建新提交，直接推送")
    args = ap.parse_args()

    if not os.path.isdir(os.path.join(ROOT, ".git")):
        raise RuntimeError("未找到 .git 仓库目录: " + ROOT)

    ensure_remotes()
    run(["git", "checkout", BRANCH])

    if not args.push_only:
        run(["git", "add", "-A"])
        code, _, _ = run(["git", "diff", "--cached", "--quiet"], check=False)
        if code != 0:
            msg = args.message.strip() if args.message else ("update: " + datetime.datetime.now().strftime("%Y-%m-%d %H:%M"))
            run(["git", "commit", "-m", msg])
        else:
            print("[Git] 没有新的未提交改动，跳过 commit", flush=True)

    # 保护检查：绝不允许把嵌套后台仓库加入提交
    _, tracked, _ = run(["git", "ls-files"])
    bad = [line for line in tracked.splitlines() if line.startswith("ruoyi-sqlite-j6f-plus/")]
    if bad:
        raise RuntimeError("检测到嵌套后台仓库文件被纳入跟踪，已终止推送")

    run(["git", "push", "origin", BRANCH + ":" + BRANCH])
    run(["git", "push", "github", BRANCH + ":" + BRANCH])

    _, head, _ = run(["git", "rev-parse", "HEAD"])
    print("\n[完成] 双仓库推送成功！分支 master，提交：%s" % head.strip(), flush=True)
    print("  Gitee : https://gitee.com/autumn-23/ruoyi-sqlite-j6f-shuihuzhuan")
    print("  GitHub: https://github.com/gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("\n[推送失败] %s" % exc, file=sys.stderr, flush=True)
        sys.exit(1)
