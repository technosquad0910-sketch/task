const { chromium } = require('playwright');
const out = process.argv[2];
const tags = [
 ["tag_01_hovli","Hovli (6 sotix)","$85,000"],
 ["tag_02_poydevor","Monolit poydevor","$18,000"],
 ["tag_03_travertin","Italiya travertini","$40,000"],
 ["tag_04_cherepitsa","Mis cherepitsa","$15,000"],
 ["tag_05_oynalar","Bronlangan oynalar","$22,000"],
 ["tag_06_basseyn","Basseyn + yoritish","$35,000"],
 ["tag_07_marmar","Statuario marmar","$28,000"],
 ["tag_08_qandil","Oltin qandil","$12,000"],
 ["tag_09_aqlli_uy","Aqlli uy","$10,000"],
 ["tag_10_kinozal","Kinozal","$15,000"],
 ["tag_11_hammom","Hammom + sauna","$14,000"],
 ["tag_12_bog","Bog' + so'ri + tandir","$9,000"],
 ["tag_13_qozon","Oltin qozon","$5,000"],
 ["tag_14_darvoza","Bronza darvoza","$7,000"],
];
const labels=[["loc_mirobod","Mirobod · kvartira"],["loc_qibray","Qibray · kottej"],["loc_yunusobod","Yunusobod · taunxaus"],["loc_eski_shahar","Eski shahar · hovli"],["name_jasur_aka","Jasur aka"]];
const css=`body{margin:0;background:transparent;font-family:'DejaVu Sans',Arial,sans-serif}
.tag{display:inline-flex;align-items:center;gap:22px;padding:26px 40px 26px 30px;margin:30px;border:3px solid #5ff6ff;border-radius:18px;
background:rgba(8,20,30,.72);box-shadow:0 0 18px #5ff6ff,0 0 40px rgba(95,246,255,.55),inset 0 0 18px rgba(95,246,255,.35);color:#fff}
.hole{width:22px;height:22px;border-radius:50%;border:3px solid #5ff6ff;box-shadow:0 0 10px #5ff6ff}
.t{font-size:40px;font-weight:600;text-shadow:0 0 8px rgba(255,255,255,.6)} .p{font-size:58px;font-weight:800;color:#b6fbff;text-shadow:0 0 14px #5ff6ff}
.lab{display:inline-block;margin:30px;padding:18px 34px;border-left:6px solid #ff4fd8;background:rgba(10,10,20,.7);color:#fff;font-size:46px;font-weight:700;
box-shadow:0 0 22px rgba(255,79,216,.6);text-shadow:0 0 8px #ff4fd8}
.big{display:inline-block;margin:40px;font-size:150px;font-weight:900;color:#3dff6e;text-shadow:0 0 18px #3dff6e,0 0 50px #19c447,0 4px 0 #062}
table.tb{margin:30px;border:3px solid #5ff6ff;border-radius:20px;background:rgba(6,18,28,.8);box-shadow:0 0 22px #5ff6ff,inset 0 0 22px rgba(95,246,255,.3);
color:#e8feff;font-size:40px;border-collapse:separate;padding:24px 34px}
.tb td{padding:10px 14px}.tb td:last-child{text-align:right;font-weight:700}.neg{color:#ff6b7d}.pos{color:#5dff8a}.sum td{border-top:2px solid #5ff6ff;font-size:46px;color:#fff;padding-top:20px}`;
(async()=>{const b=await chromium.launch();const pg=await b.newPage({viewport:{width:1200,height:1200}});
async function shot(name,html){await pg.setContent(`<style>${css}.w{display:inline-block;padding:40px}</style><body><div class="w">${html}</div></body>`);const el=await pg.$('body > *');await el.screenshot({path:`${out}/${name}.png`,omitBackground:true});}
for(const [n,t,p] of tags) await shot(n,`<div class="tag"><div class="hole"></div><div><div class="t">${t}:</div><div class="p">${p}</div></div></div>`);
for(const [n,t] of labels) await shot(n,`<div class="lab">${t}</div>`);
await shot("big_420000",`<div class="big">$420,000</div>`);
const r=(a,b,c)=>`<tr><td>${a}</td><td class="${c||''}">${b}</td></tr>`;
await shot("table_xarajat",`<table class="tb">${r("Hovli (6 sotix)","-$85,000","neg")}${r("Poydevor + fasad","-$58,000","neg")}${r("Tom + oynalar","-$37,000","neg")}${r("Basseyn + marmar","-$63,000","neg")}${r("Qandil + aqlli uy + kino","-$37,000","neg")}${r("Hammom + bog' + qozon","-$28,000","neg")}${r("Darvoza","-$7,000","neg")}<tr class="sum"><td>Jami xarajat:</td><td class="neg">-$315,000</td></tr></table>`);
await shot("table_balans",`<table class="tb">${r("Boshlang'ich balans:","$350,000")}${r("Jami xarajat:","-$315,000","neg")}${r("Sotildi:","+$420,000","pos")}${r("Sof foyda:","+$105,000","pos")}<tr class="sum"><td>Yangi balans:</td><td class="pos">$455,000</td></tr></table>`);
await b.close();})();
