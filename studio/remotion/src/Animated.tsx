import React from 'react';
import {AbsoluteFill, Img, Sequence, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

// Мультяшная анимация: фон + персонаж-спрайт с действиями + караоке-субтитры.
export type Word = {w: string; s: number; e: number};
export type AnimScene = {
  image: string; seconds: number; caption?: string; color?: string;
  action?: 'wave' | 'hop' | 'splash' | 'duck' | 'butterfly' | 'rain' | 'clap' | 'sleep' | 'talk';
  speaker?: string;           // 'actor' — говорит персонаж (подпрыгивает в такт голосу)
  env?: number[]; words?: Word[];
};
export type AnimProps = {scenes: AnimScene[]; title?: string; actor: string; duck?: string; butterfly?: string; bpm?: number};

const FADE = 12;
const FONT = 'DejaVu Sans, Arial, sans-serif';
const GROUND = 960;   // линия «земли» (низ персонажа)
const H = 470;        // рост персонажа в px

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// --- частицы -----------------------------------------------------------------
const Rain: React.FC<{t: number}> = ({t}) => (
  <AbsoluteFill>
    {Array.from({length: 90}).map((_, k) => {
      const x = random(`rx${k}`) * 1920; const sp = 900 + random(`rs${k}`) * 500;
      const y = ((t * sp + random(`ry${k}`) * 1200) % 1300) - 150;
      return <div key={k} style={{position: 'absolute', left: x, top: y, width: 4, height: 38, borderRadius: 2,
        background: 'rgba(200,230,255,0.75)', transform: 'rotate(12deg)'}} />;
    })}
  </AbsoluteFill>
);

const Confetti: React.FC<{t: number}> = ({t}) => {
  const cols = ['#ff3b30', '#ffd60a', '#34c759', '#0a84ff', '#af52de', '#ff9500'];
  return (
    <AbsoluteFill>
      {Array.from({length: 70}).map((_, k) => {
        const x = random(`cx${k}`) * 1920 + Math.sin(t * 2 + k) * 40;
        const y = ((t * (200 + random(`cs${k}`) * 200) + random(`cy${k}`) * 1100) % 1200) - 100;
        return <div key={k} style={{position: 'absolute', left: x, top: y, width: 18, height: 10,
          background: cols[k % cols.length], transform: `rotate(${t * 300 + k * 40}deg)`, borderRadius: 3}} />;
      })}
    </AbsoluteFill>
  );
};

const Stars: React.FC<{t: number}> = ({t}) => (
  <AbsoluteFill>
    {Array.from({length: 40}).map((_, k) => {
      const o = 0.3 + 0.7 * Math.abs(Math.sin(t * (1 + random(`st${k}`) * 2) + k));
      return <div key={k} style={{position: 'absolute', left: random(`sx${k}`) * 1920, top: random(`sy${k}`) * 420,
        fontSize: 18 + random(`sz${k}`) * 22, color: '#fff7c2', opacity: o}}>✦</div>;
    })}
  </AbsoluteFill>
);

const Splash: React.FC<{t: number; x: number; period: number}> = ({t, x, period}) => {
  const p = (t % period) / period; // брызги на каждом «плюхе»
  return (
    <>
      {[0, 1, 2].map((r) => {
        const rp = (p + r / 3) % 1;
        return <div key={`r${r}`} style={{position: 'absolute', left: x - 180 * rp - 40, top: GROUND - 30 - 40 * rp,
          width: 360 * rp + 80, height: 80 * rp + 20, borderRadius: '50%', border: '5px solid rgba(255,255,255,0.8)',
          opacity: 1 - rp}} />;
      })}
      {Array.from({length: 14}).map((_, k) => {
        const a = Math.PI * (0.1 + 0.8 * random(`sa${k}`)); const v = 300 + random(`sv${k}`) * 300;
        const dx = Math.cos(a) * v * p * (random(`sd${k}`) > 0.5 ? 1 : -1); const dy = -Math.sin(a) * v * p + 900 * p * p;
        return <div key={k} style={{position: 'absolute', left: x + dx, top: GROUND - 40 + dy, width: 16, height: 16,
          borderRadius: '50%', background: 'rgba(170,220,255,0.95)', opacity: 1 - p}} />;
      })}
    </>
  );
};

// --- персонаж ------------------------------------------------------------------
type Pose = {x: number; y: number; sx: number; sy: number; rot: number; flip: boolean};

const pose = (action: string, t: number, beat: number, talk: number): Pose => {
  let x = 960, y = 0, sx = 1, sy = 1, rot = 0, flip = false;
  const breathe = Math.sin(t * Math.PI * 1.6) * 0.02;
  sy += breathe; sx -= breathe;
  const hopCycle = (period: number, height: number, travel: number[]) => {
    const p = (t % period) / period; const idx = Math.floor(t / period);
    const air = 0.68;
    const from = travel[idx % travel.length], to = travel[(idx + 1) % travel.length];
    if (p < air) {
      const q = p / air;
      y = -Math.sin(Math.PI * q) * height;
      x = from + (to - from) * q;
      const st = Math.sin(Math.PI * q) * 0.1; sy += st; sx -= st;   // вытягивается в прыжке
      rot = (to - from) * 0.02 * Math.cos(Math.PI * q);
    } else {
      const q = (p - air) / (1 - air);
      const sq = Math.sin(Math.PI * q) * 0.22; sy -= sq; sx += sq;  // сплющивается при приземлении
      x = to;
    }
    flip = to < from;
  };
  switch (action) {
    case 'hop': hopCycle(beat * 2, 260, [760, 1160, 960, 1260, 860]); break;
    case 'rain': hopCycle(beat * 2, 120, [900, 1020]); break;
    case 'splash': hopCycle(beat * 2, 90, [960, 960]); y += 40; break;
    case 'clap': {
      const p = (t % beat) / beat; const pulse = Math.max(0, 1 - p * 4) * 0.12;
      sx += pulse; sy -= pulse * 0.6; rot = Math.sin(t * Math.PI * 2) * 5; break;
    }
    case 'wave': rot = Math.sin(t * Math.PI * 2 * 1.2) * 9; y = -Math.abs(Math.sin(t * Math.PI * 1.2)) * 30; break;
    case 'duck': x = 640; rot = Math.sin(t * Math.PI * 2 * 1.2) * 8; break;
    case 'butterfly': x = 820; rot = Math.sin(t * Math.PI * 2 * 0.8) * 7; y = -Math.abs(Math.sin(t * Math.PI * 1.6)) * 25; break;
    case 'sleep': rot = -9; sy += Math.sin(t * Math.PI * 0.6) * 0.04; sx -= Math.sin(t * Math.PI * 0.6) * 0.03; y = 20; break;
    default: break;
  }
  // «говорит»: подпрыгивает и покачивается в такт голосу
  y -= talk * 30; sy += talk * 0.07; sx -= talk * 0.03; rot += talk * Math.sin(t * 20) * 3;
  return {x, y, sx, sy, rot, flip};
};

const Character: React.FC<{src: string; p: Pose; height?: number}> = ({src, p, height = H}) => (
  <>
    <div style={{position: 'absolute', left: p.x - 150 * (1 + p.y / 600), top: GROUND - 22, width: 300 * (1 + p.y / 600),
      height: 44, borderRadius: '50%', background: 'rgba(0,0,0,0.28)', filter: 'blur(6px)'}} />
    <Img src={staticFile(src)} style={{position: 'absolute', height, left: p.x, top: GROUND + p.y - height,
      transformOrigin: '50% 100%',
      transform: `translateX(-50%) scale(${p.flip ? -p.sx : p.sx}, ${p.sy}) rotate(${p.rot}deg)`,
      filter: 'drop-shadow(0 8px 10px rgba(0,0,0,0.25))'}} />
  </>
);

// --- караоке-субтитры ----------------------------------------------------------
const Karaoke: React.FC<{words: Word[]; t: number; color: string}> = ({words, t, color}) => {
  // делим на строки по ~6 слов, показываем ту, что звучит сейчас
  const chunks: Word[][] = [];
  let curChunk: Word[] = [];
  words.forEach((w) => {
    curChunk.push(w);
    if (curChunk.length >= 7 || (/[.,!?]$/.test(w.w) && curChunk.length >= 3)) { chunks.push(curChunk); curChunk = []; }
  });
  if (curChunk.length) chunks.push(curChunk);
  let cur = chunks.findIndex((c) => t < c[c.length - 1].e + 0.15);
  if (cur < 0) cur = chunks.length - 1;
  const line = chunks[cur] || [];
  return (
    <div style={{position: 'absolute', bottom: 40, left: 0, right: 0, display: 'flex', justifyContent: 'center'}}>
      <div style={{background: 'rgba(0,0,0,0.45)', borderRadius: 40, padding: '14px 36px', display: 'flex', gap: 30}}>
        {line.map((w, k) => {
          const active = t >= w.s && t < w.e + 0.05; const done = t >= w.e;
          const pop = active ? 1 + 0.1 * Math.sin(Math.min(1, (t - w.s) / Math.max(0.05, w.e - w.s)) * Math.PI) : 1;
          return <span key={k} style={{fontFamily: FONT, fontSize: 64, fontWeight: 900,
            color: active ? color : done ? '#ffffff' : 'rgba(255,255,255,0.55)',
            WebkitTextStroke: active ? '2px white' : undefined, display: 'inline-block',
            transform: `scale(${pop}) translateY(${active ? -8 : 0}px)`, textShadow: '0 4px 10px rgba(0,0,0,0.5)'}}>{w.w}</span>;
        })}
      </div>
    </div>
  );
};

// --- сцена ---------------------------------------------------------------------
const SceneView: React.FC<{scene: AnimScene; props: AnimProps; frames: number; offset: number; first: boolean}> =
  ({scene, props, frames, offset, first}) => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  const t = f / fps; const ta = (f - offset) / fps;           // ta — время относительно начала реплики
  const beat = 60 / (props.bpm || 112);
  const env = scene.env || []; const ei = Math.round(ta * fps);
  const talk = scene.speaker === 'actor' && ei >= 0 && ei < env.length ? env[ei] : 0;
  const action = scene.action || 'wave';
  const p = pose(action, t, beat, talk);
  const enter = spring({frame: f - (first ? 0 : FADE / 2), fps, config: {damping: 12}});
  p.sy *= enter; p.sx *= 0.6 + 0.4 * enter;
  const fadeIn = first ? 1 : interpolate(f, [0, FADE], [0, 1], clamp);
  const zoom = 1.05 + 0.06 * (f / frames);
  const night = action === 'sleep';
  return (
    <AbsoluteFill style={{opacity: fadeIn, overflow: 'hidden', backgroundColor: 'black'}}>
      <Img src={staticFile(scene.image)} style={{width: '100%', height: '100%', objectFit: 'cover',
        transform: `scale(${zoom}) translateX(${Math.sin(t * 0.3) * 15}px)`}} />
      {night ? <AbsoluteFill style={{background: 'rgba(15,10,60,0.45)'}} /> : null}
      {night ? <Stars t={t} /> : null}
      {action === 'rain' ? <AbsoluteFill style={{background: 'rgba(40,60,90,0.25)'}} /> : null}
      {action === 'splash' ? <Splash t={t} x={p.x} period={beat * 2} /> : null}
      {action === 'duck' && props.duck ? (() => {
        const dx = interpolate(t, [0, 2.2], [2200, 1330], clamp);
        const bob = Math.sin(t * Math.PI * 2) * 10;
        return <Character src={props.duck} height={400}
          p={{x: dx, y: bob + 30, sx: 1, sy: 1 + Math.sin(t * Math.PI * 4) * 0.02, rot: Math.sin(t * Math.PI * 2) * 5, flip: true}} />;
      })() : null}
      <Character src={props.actor} p={p} />
      {action === 'butterfly' && props.butterfly ? (() => {
        const bx = 1250 + Math.sin(t * Math.PI * 2 * 0.25) * 420; const by = 330 + Math.sin(t * Math.PI * 2 * 0.5) * 140;
        const flap = 0.35 + 0.65 * Math.abs(Math.cos(t * Math.PI * 2 * 3));
        return <Img src={staticFile(props.butterfly)} style={{position: 'absolute', left: bx - 110, top: by - 90, width: 220,
          transform: `scaleX(${flap}) rotate(${Math.sin(t * 3) * 15}deg)`}} />;
      })() : null}
      {action === 'rain' ? <Rain t={t} /> : null}
      {action === 'clap' ? <Confetti t={t} /> : null}
      {night ? [0, 1, 2].map((k) => {
        const q = ((t * 0.5 + k / 3) % 1);
        return <div key={k} style={{position: 'absolute', left: p.x + 120 + q * 120, top: GROUND - H - 40 - q * 260,
          fontFamily: FONT, fontWeight: 900, fontSize: 50 + q * 50, color: 'white', opacity: Math.sin(q * Math.PI)}}>Z</div>;
      }) : null}
      {scene.words && scene.words.length ? <Karaoke words={scene.words} t={ta} color={scene.color || '#ffd60a'} /> : null}
    </AbsoluteFill>
  );
};

export const Animated: React.FC<AnimProps> = (props) => {
  const {fps} = useVideoConfig(); const frame = useCurrentFrame();
  let start = 0;
  const titleIn = spring({frame, fps, config: {damping: 10}});
  const titleOut = interpolate(frame, [70, 90], [1, 0], clamp);
  return (
    <AbsoluteFill style={{backgroundColor: 'black'}}>
      {props.scenes.map((s, i) => {
        const len = Math.round(s.seconds * fps);
        const off = i > 0 ? FADE : 0;
        const from = start - off; start += len;
        return (
          <Sequence key={i} from={from} durationInFrames={len + off}>
            <SceneView scene={s} props={props} frames={len + off} offset={off} first={i === 0} />
          </Sequence>
        );
      })}
      {props.title ? (
        <AbsoluteFill style={{justifyContent: 'flex-start', alignItems: 'center', paddingTop: 70, opacity: titleOut}}>
          <div style={{fontFamily: FONT, fontSize: 110, fontWeight: 900, color: '#ffd60a', WebkitTextStroke: '5px #1b7a2b',
            textShadow: '0 10px 30px rgba(0,0,0,0.5)', transform: `scale(${titleIn}) rotate(${Math.sin(frame / 8) * 3}deg)`}}>
            {props.title}</div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
