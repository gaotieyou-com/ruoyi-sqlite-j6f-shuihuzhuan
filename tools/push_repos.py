# -*- coding: utf-8 -*-
"""
梁山好汉图小程序：一键提交并推送到 Gitee（origin）与 GitHub（github）双仓库。

用法：
    python tools/push_repos.py                     # 自动提交未提交改动并推送双仓库
    python tools/push_repos.py -m "提交说明"        # 指定提交说明
    python tools/push_repos.py --push-only          # 不新建提交，仅推送当前分支

说明：
- 远程 origin  = https://gitee.com/autumn-23/ruoyi-sqlite-j6f-shuihuzhuan.git
- 远程 github  = https://github.com/gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git
- 统一使用 master 分支。
- 凭据由 Git Credential Manager（Windows 凭据管理器）自动提供，脚本不保存明文密码。
- 本机 github.com 存在 DNS 污染导致直连 HTTPS 超时/重置时，脚本自动探测可用 GitHub IP，
  在推送期间临时写入 hosts（推送完成或异常时均在 finally 中恢复原 hosts 并刷新 DNS 缓存）。
"""
import argparse
import datetime
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GITEE_URL = "https://gitee.com/autumn-23/ruoyi-sqlite-j6f-shuihuzhuan.git"
GITHUB_URL = "https://github.com/gaotieyou-com/ruoyi-sqlite-j6f-shuihuzhuan.git"
BRANCH = "master"
HOSTS_PATH = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32", "drivers", "etc", "hosts")
CANDIDATE_GH_IPS = [
    "140.82.113.3",
    "140.82.112.3",
    "140.82.114.3",
    "140.82.116.3",
    "140.82.121.3",
    "140.82.113.4",
    "140.82.112.4",
    "20.27.177.113",
    "20.205.243.166",
]

GIT_ENV = dict(os.environ, GIT_TERMINAL_PROMPT="0")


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
        raise RuntimeError("命令执行失败 (exit=%s): %s" % (p.returncode, " ".join(cmd)))
    return p.returncode, out, err


def ensure_remotes():
    code, out, _ = run(["git", "remote", "get-url", "origin"], check=False)
    if code != 0 or out != GITEE_URL:
        run(["git", "remote", "remove", "origin"], check=False)
        run(["git", "remote", "add", "origin", GITEE_URL])
    code, out, _ = run(["git", "remote", "get-url", "github"], check=False)
    if code != 0 or out != GITHUB_URL:
        run(["git", "remote", "remove", "github"], check=False)
        run(["git", "remote", "add", "github", GITHUB_URL])


def find_working_github_ip():
    # 先用默认解析试一次（若本机代理/VPN 已开或 DNS 正常，直接返回 None 表示无需改 hosts）
    code, out, _ = run(["curl.exe", "-sS", "-I", "-o", "NUL", "-w", "%{http_code}", "--connect-timeout", "4", "--max-time", "6", "https://github.com/"], check=False)
    if code == 0 and out.strip() in ("200", "301", "302"):
        return None
    for ip in CANDIDATE_GH_IPS:
        code, out, _ = run([
            "curl.exe", "-sS", "-I", "-o", "NUL", "-w", "%{http_code}",
            "--connect-timeout", "4", "--max-time", "6",
            "--resolve", "github.com:443:" + ip, "https://github.com/"
        ], check=False)
        if code == 0 and out.strip() in ("200", "301", "302"):
            print("[GitHub] 选定可用 IP:", ip, flush=True)
            return ip
    raise RuntimeError("未找到可直连的 github.com IP，请开启代理/VPN 后重试推送")


def push_github_with_dns_fix():
    ip = find_working_github_ip()
    if not ip:
        run(["git", "push", "github", BRANCH + ":" + BRANCH])
        return

    with open(HOSTS_PATH, "rb") as f:
        original = f.read()
    # 若已有 github.com 条目，为安全起见先恢复原 hosts，追加干净条目由 git 优先读取；
    # hosts 中同一域名多条记录时 Windows 解析器取第一条，因此需先去掉已有 github.com 行。
    lines = original.decode("utf-8", "ignore").splitlines()
    kept = []
    for line in lines:
        stripped = line.strip()
        if not stripped.startswith("#") and stripped.split() and len(stripped.split()) >= 2:
            if stripped.split()[1].lower() == "github.com":
                continue
        kept.append(line)
    modified = ("\r\n".join(kept).rstrip("\r\n") + "\r\n" + ip + " github.com # __temp_github_push__\r\n").encode("utf-8")
    try:
        with open(HOSTS_PATH, "wb") as f:
            f.write(modified)
        run(["ipconfig", "/flushdns"], check=False)
        run(["git", "ls-remote", "github"], check=True)
        run(["git", "push", "github", BRANCH + ":" + BRANCH])
    finally:
        with open(HOSTS_PATH, "wb") as f:
            f.write(original)
        run(["ipconfig", "/flushdns"], check=False)
        print("[GitHub] hosts 已恢复原样并刷新 DNS 缓存", flush=True)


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
    push_github_with_dns_fix()

    _, head, _ = run(["git", "rev-parse", "HEAD"])
    print("\n[完成] 双仓库推送成功！分支 master，提交：%s" % head.strip(), flush=True)
    print("  Gitee : " + GITEE_URL.replace(".git", ""))
    print("  GitHub: " + GITHUB_URL.replace(".git", ""))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("\n[推送失败] %s" % exc, file=sys.stderr, flush=True)
        sys.exit(1)
