# 邮箱注册和授权码

先在 Cloudflare Pages 项目 jiujiu-english 的 Preview 环境验证。正式环境另建数据库和密钥，避免测试家庭进入正式库。预览环境共享绑定，只有可信分支才能部署到有密钥的环境。

1. 在 Cloudflare D1 新建数据库，在控制台执行 scripts/accounts.sql。把这个数据库绑定到 Pages，变量名用 DB。
2. 在 Resend 验证自有发信域名，创建仅限该域名发送的 API Key。把它作为加密变量 RESEND_API_KEY 保存。普通变量 MAIL_FROM 填该域名下的发信地址。
3. 生成独立随机密钥（本地运行 `openssl rand -hex 32`），保存为加密变量 OTP_SECRET。密钥只填服务后台。
4. 设置 EMAIL_AUTH 为 1 并重新部署。先在 fix-mobile-bugs 分支地址测试真实收信、登录、旧数据导入、管理员发码、绑定、换设备和退出。未设置开关时仍使用旧登录。关闭后重新部署可回退，云端记录保留，旧版本不会同步。
5. 上线前备份 D1 并告知家庭保留原设备记录和授权码。家长首次验证邮箱后在「我的」填码，一码一个账号，授权没有期限。旧记录仅在空账号确认导入时上传。家长 PIN 保留在当前设备。切换设备前确认「我的」显示已同步。

本地检查可运行 `node scripts/test-accounts.mjs`。加 `--mobile` 可用 Playwright 模拟两台设备。测试用 SQLite 和模拟邮件，不连接真实账号库。
