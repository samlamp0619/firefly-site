import os, sys
base = r"C:\harness_work_place\personal-website\deploy"
for f in ["Caddyfile", "samlamp.service", "deploy.sh", "backup.sh", "README.md"]:
    p = os.path.join(base, f)
    b = open(p, "rb").read()
    txt = b.decode("utf-8", errors="replace")
    bad = txt.count("\ufffd")
    crlf = b.count(b"\r\n")
    print("%-16s %6dB  CRLF=%-4d  bad_utf8=%d" % (f, len(b), crlf, bad))
    # 打印第一处含中文的行，确认没乱
    for line in txt.splitlines():
        if any("\u4e00" <= ch <= "\u9fff" for ch in line):
            print("   样本: " + line.strip()[:60])
            break
