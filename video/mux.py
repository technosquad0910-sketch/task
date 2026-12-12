import json, os, re, subprocess
D=os.path.dirname(os.path.abspath(__file__)); os.makedirs(f'{D}/out',exist_ok=True)
data=json.load(open(f'{D}/work/shots.json'))
def ts(t):
    h=int(t//3600); m=int(t%3600//60); s=t%60; return f'{h}:{m:02d}:{s:05.2f}'
def chunks(text,maxw=6):
    words=text.split(); out=[]; cur=[]
    for w in words:
        cur.append(w)
        if len(cur)>=maxw or re.search(r'[.!?…:]$',w): out.append(' '.join(cur)); cur=[]
    if cur: out.append(' '.join(cur))
    return out
COL={'max':'&H00FFFFFF','seller':'&H00FFD27A','alien':'&H0066FF66'}
def ass(lang,fmt):
    W,H=(1280,720) if fmt=='land' else (720,1280)
    fs=44 if fmt=='land' else 50; mv=48 if fmt=='land' else 300
    hdr=f"[Script Info]\nScriptType: v4.00+\nPlayResX: {W}\nPlayResY: {H}\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\n"
    for n,c in COL.items():
        hdr+=f"Style: {n},DejaVu Sans,{fs},{c},&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,4,1,2,40,40,{mv},1\n"
    hdr+=f"Style: card,DejaVu Sans,{int(fs*1.5)},&H0000E1FF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,5,2,5,40,40,40,1\n"
    hdr+="\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n"
    ev=''
    for sh in data['shots']:
        txt=sh[lang]; dur=sh['vo_'+lang]
        if sh['who'] and txt:
            ch=chunks(txt); tot=sum(len(c) for c in ch); t=sh['start']+.3
            for c in ch:
                d=dur*len(c)/tot
                ev+=f"Dialogue: 0,{ts(t)},{ts(t+d)},{sh['who']},,0,0,0,,{c}\n"; t+=d
        if sh['id']==25:
            card=("To be continued...\\NEpisode 2: What I Won on Mars" if lang=='en' else "Продолжение следует...\\NСерия 2: Что я выиграл на Марсе")
            ev+=f"Dialogue: 1,{ts(sh['start']+2.0)},{ts(sh['start']+sh['dur'])},card,,0,0,0,,{{\\fad(400,300)}}{card}\n"
    p=f'{D}/work/sub_{lang}_{fmt}.ass'; open(p,'w').write(hdr+ev); return p
names={('en','land'):'EN_16x9',('en','port'):'EN_9x16',('ru','land'):'RU_16x9',('ru','port'):'RU_9x16'}
import sys
only=sys.argv[1:] 
for (lang,fmt),nm in names.items():
    if only and f'{lang}_{fmt}' not in only: continue
    sub=ass(lang,fmt); out=f'{D}/out/Max_to_Mars_Ep1_{nm}_v2.mp4'
    vf=f"ass={sub}:fontsdir=/usr/share/fonts/truetype/dejavu"
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'{D}/work/video_{fmt}.mp4','-i',f'{D}/work/audio_{lang}.wav','-vf',vf,'-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',out],check=True)
    print('ok',out)
