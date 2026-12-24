# 3D source

Website ko chalane ke liye ye folder zaroori **nahi** hai — bani hui files `public/assets/` mein hain.
Sirf 3D badalna ho tab:

```bash
cd store/src3d
npm install
npm run build     # hero.js + models.js → public/assets/hero3d.js
npm run art       # product artwork dobara banao (Python playwright + pillow aur Chrome chahiye)
```

| File | Kaam |
| --- | --- |
| `models.js` | Saare 3D objects (price tag, coin, headphones…) |
| `hero.js` | Home page ka live 3D (jhoolte tags, mouse/touch, scroll) |
| `studio.js`, `render.py` | Models ki WebP photos + WhatsApp share photo (`og.jpg`) |

## Product ki artwork badalni ho
- **Sabse aasaan:** Admin → Products mein us product ki photo upload karo. Photo ho to wahi dikhti hai.
- Ya `public/assets/art/<naam>.webp` ko apni (Higgsfield waghera se bani) **transparent background** wali 4:3 photo se badlo.
  Kaunsa product kaunsi file leta hai: `public/assets/common.js` mein `ART` list.
