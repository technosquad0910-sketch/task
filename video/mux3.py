import json, os, subprocess, re, sys
EP=int(sys.argv[1]); LANG=sys.argv[2]
D=os.path.dirname(os.path.abspath(__file__)); W3=f'{D}/work3/ep{EP}_{LANG}'; os.makedirs(f'{D}/out',exist_ok=True)
data=json.load(open(f'{W3}/shots.json'))
def ts(t):
    h=int(t//3600); m=int(t%3600//60); s=t%60; return f'{h}:{m:02d}:{s:05.2f}'
hdr="""[Script Info]
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280

[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: w,DejaVu Sans,82,&H00FFFFFF,&H000000FF,&H00000000,&H90000000,1,0,0,0,100,100,0,0,1,7,3,5,30,30,0,1
Style: hk,DejaVu Sans,82,&H0088FF39,&H000000FF,&H00000000,&H90000000,1,0,0,0,100,100,0,0,1,7,3,5,30,30,0,1
Style: card,DejaVu Sans,110,&H0000E1FF,&H000000FF,&H00000000,&H90000000,1,0,0,0,100,100,0,0,1,8,3,5,30,30,0,1

[Events]
Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
"""
ev=''
for sh in data['shots']:
    if not sh['who'] or not sh['text']: continue
    words=sh['text'].split(); tot=sum(len(w) for w in words); t=sh['start']+.3; dur=sh['vo']
    st='hk' if (sh['who']=='hacker') else 'w'
    for w in words:
        d=dur*len(w)/tot; w2=re.sub(r'[«»“”]','',w).upper()
        ev+=f"Dialogue: 0,{ts(t)},{ts(t+d)},{st},,0,0,0,,{{\\pos(360,820)\\fscx70\\fscy70\\t(0,90,\\fscx100\\fscy100)}}{w2}\n"; t+=d
last=data['shots'][-1]
card={(1,'en'):'PART 2?',(1,'ru'):'ЧАСТЬ 2?',(2,'en'):'PART 3?',(2,'ru'):'ЧАСТЬ 3?'}[(EP,LANG)]
ev+=f"Dialogue: 1,{ts(last['start']+last['dur']-1.9)},{ts(last['start']+last['dur'])},card,,0,0,0,,{{\\pos(360,1000)\\fad(300,200)}}{card}\n"
open(f'{W3}/sub.ass','w').write(hdr+ev)
out=f'{D}/out/Hacker_vs_Hacker_Ep{EP}_{LANG.upper()}.mp4'
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'{W3}/video.mp4','-i',f'{W3}/audio.wav','-vf',f"ass={W3}/sub.ass:fontsdir=/usr/share/fonts/truetype/dejavu",'-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-r','24','-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',out],check=True)
print('ok',out)
