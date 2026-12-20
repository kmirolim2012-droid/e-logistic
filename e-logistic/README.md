# E-Logistic (Netlify uchun)

Tuzilma:
- public/            → sayt (index.html, style.css, script.js)
- netlify/functions/api.mjs → server (hamma foydalanuvchilar uchun umumiy baza: Netlify Blobs)
- netlify.toml, package.json

## Netlify'ga joylash (2 usuldan biri)
**A) GitHub orqali (tavsiya):**
1. GitHub'da yangi repository oching va shu papkadagi hamma narsani yuklang.
2. Netlify → Add new site → Import from Git → shu repository. Sozlamalar avtomatik (netlify.toml).
3. Deploy tugagach sayt tayyor. Kirish: admin / admin123 (darhol parolni o‘zgartiring!).

**B) Terminal orqali:**
    npm i -g netlify-cli
    npm install
    netlify deploy --prod

Mahalliy sinash: `npx netlify dev` (http://localhost:8888).
Muhim: papkani Netlify Drop (sudrab tashlash) bilan yuklasangiz server ishlamaydi.
