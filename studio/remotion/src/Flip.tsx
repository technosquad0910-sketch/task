import React from 'react';
import {AbsoluteFill, Freeze, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

// Вертикальный ролик «купил → прокачал → продал»: кадр/клип + неоновые ценники + караоке + итоговая таблица.
export type FWord = {w: string; s: number; e: number};
export type FlipScene = {
  image: string; video?: string; clipSeconds?: number; seconds: number;
  tag?: string; tagColor?: string; table?: boolean; words?: FWord[];
};
export type FlipProps = {scenes: FlipScene[]; title?: string; table?: string[][]};

const FONT = 'DejaVu Sans, Arial, sans-serif';
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

const Media: React.FC<{s: FlipScene; frames: number}> = ({s, frames}) => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  const zoom = interpolate(f, [0, 6], [1.18, 1.0], clamp) * (1 + 0.1 * f / frames);   // «удар» зумом + наезд
  const shake = Math.sin(f / 3.1) * 2 + Math.cos(f / 4.7) * 2;                          // лёгкая «ручная» камера
  const style: React.CSSProperties = {width: '100%', height: '100%', objectFit: 'cover',
    transform: `scale(${zoom}) translate(${shake}px, ${shake * 0.6}px)`};
  if (s.video && s.clipSeconds) {
    const rate = Math.max(0.6, Math.min(1, s.clipSeconds / s.seconds));                // растягиваем клип под реплику
    const playFrames = Math.floor((s.clipSeconds / rate) * fps) - 1;
    return (
      <>
        <Sequence durationInFrames={playFrames}><OffthreadVideo src={staticFile(s.video)} playbackRate={rate} muted style={style} /></Sequence>
        <Sequence from={playFrames}><Freeze frame={Math.floor(s.clipSeconds * fps) - 2}><OffthreadVideo src={staticFile(s.video)} muted style={style} /></Freeze></Sequence>
      </>
    );
  }
  return <Img src={staticFile(s.image)} style={style} />;
};

const PriceTag: React.FC<{text: string; color: string}> = ({text, color}) => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  const pop = spring({frame: f - 12, fps, config: {damping: 9, mass: 0.7}});
  const swing = Math.sin(f / 9) * 4 * Math.exp(-f / 90) + Math.sin(f / 20) * 1.5;
  const flicker = f % 47 < 2 ? 0.6 : 1;                                                 // «неоновое» мерцание
  const glow = `0 0 12px ${color}, 0 0 28px ${color}, 0 0 60px ${color}`;
  return (
    <div style={{position: 'absolute', top: 150, left: 0, right: 0, display: 'flex', justifyContent: 'center',
      transform: `scale(${pop}) rotate(${swing}deg)`, transformOrigin: '50% -150px', opacity: flicker}}>
      <div style={{position: 'absolute', top: -150, width: 4, height: 150, background: color, boxShadow: glow}} />
      <div style={{position: 'relative', padding: '26px 54px 26px 84px', borderRadius: 28, border: `6px solid ${color}`,
        background: 'rgba(10,0,25,0.72)', boxShadow: `${glow}, inset 0 0 24px ${color}`}}>
        <div style={{position: 'absolute', left: 30, top: '50%', width: 26, height: 26, marginTop: -13, borderRadius: '50%',
          border: `5px solid ${color}`, boxShadow: glow}} />
        <div style={{fontFamily: FONT, fontWeight: 900, fontSize: 66, color: 'white',
          textShadow: `0 0 10px ${color}, 0 0 24px ${color}`, whiteSpace: 'nowrap'}}>{text}</div>
      </div>
    </div>
  );
};

const Karaoke: React.FC<{words: FWord[]; t: number}> = ({words, t}) => {
  const chunks: FWord[][] = []; let cur: FWord[] = [];
  words.forEach((w) => { cur.push(w); if (cur.length >= 4 || (/[.,!?]$/.test(w.w) && cur.length >= 2)) { chunks.push(cur); cur = []; } });
  if (cur.length) chunks.push(cur);
  let ci = chunks.findIndex((c) => t < c[c.length - 1].e + 0.1); if (ci < 0) ci = chunks.length - 1;
  const line = chunks[ci] || [];
  return (
    <div style={{position: 'absolute', top: 1330, left: 60, right: 60, display: 'flex', flexWrap: 'wrap',
      justifyContent: 'center', gap: '6px 22px'}}>
      {line.map((w, k) => {
        const active = t >= w.s && t < w.e + 0.05;
        return <span key={k} style={{fontFamily: FONT, fontWeight: 900, fontSize: 84, lineHeight: 1.15,
          color: active ? '#ffe600' : 'white', WebkitTextStroke: '3px black', paintOrder: 'stroke',
          textShadow: '0 6px 0 rgba(0,0,0,0.9)', transform: `translateY(${active ? -6 : 0}px)`, display: 'inline-block'}}>
          {w.w.toUpperCase()}</span>;
      })}
    </div>
  );
};

const Table: React.FC<{rows: string[][]}> = ({rows}) => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  return (
    <div style={{position: 'absolute', top: 170, left: 40, right: 40, padding: '36px 40px', borderRadius: 36,
      background: 'rgba(5,15,35,0.78)', border: '4px solid #00e5ff', boxShadow: '0 0 30px #00e5ff, inset 0 0 30px rgba(0,229,255,0.3)'}}>
      {rows.map(([label, value], k) => {
        const start = (0.4 + k * 1.1) * fps; const p = spring({frame: f - start, fps, config: {damping: 12}});
        const last = k === rows.length - 1;
        const num = parseInt(value.replace(/[^0-9]/g, ''), 10) || 0;
        const shown = Math.round(num * interpolate(f, [start, start + 0.8 * fps], [0, 1], clamp));
        const txt = value.replace(/[0-9][0-9 ]*[0-9]|[0-9]/, shown.toLocaleString('ru-RU').replace(/ /g, ' '));
        const col = last ? '#00ff9c' : value.startsWith('−') ? '#ff5a7a' : value.startsWith('+') ? '#7dffb8' : 'white';
        return (
          <div key={k} style={{display: 'flex', justifyContent: 'space-between', padding: '18px 0', opacity: p,
            transform: `translateX(${(1 - p) * -80}px)`, borderTop: last ? '3px dashed rgba(255,255,255,0.4)' : undefined,
            marginTop: last ? 14 : 0}}>
            <span style={{fontFamily: FONT, fontSize: 52, fontWeight: 800, color: 'white', whiteSpace: 'nowrap'}}>{label}</span>
            <span style={{fontFamily: FONT, fontSize: last ? 60 : 54, fontWeight: 900, color: col, whiteSpace: 'nowrap',
              textShadow: last ? '0 0 20px #00ff9c' : undefined}}>{txt}</span>
          </div>
        );
      })}
    </div>
  );
};

const SceneView: React.FC<{s: FlipScene; frames: number; table?: string[][]}> = ({s, frames, table}) => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  const flash = interpolate(f, [0, 5], [0.85, 0], clamp);
  return (
    <AbsoluteFill style={{backgroundColor: 'black', overflow: 'hidden'}}>
      <Media s={s} frames={frames} />
      <AbsoluteFill style={{background: 'linear-gradient(rgba(0,0,0,0.35), transparent 25%, transparent 55%, rgba(0,0,0,0.55))'}} />
      {s.tag ? <PriceTag text={s.tag} color={s.tagColor || '#ff2d95'} /> : null}
      {s.table && table ? <Table rows={table} /> : null}
      {s.words && s.words.length ? <Karaoke words={s.words} t={f / fps} /> : null}
      <AbsoluteFill style={{background: 'white', opacity: flash}} />
    </AbsoluteFill>
  );
};

export const Flip: React.FC<FlipProps> = ({scenes, title, table}) => {
  const {fps} = useVideoConfig(); const frame = useCurrentFrame();
  let start = 0;
  const tIn = spring({frame, fps, config: {damping: 11}});
  const tOut = interpolate(frame, [2.6 * fps, 3.1 * fps], [1, 0], clamp);
  return (
    <AbsoluteFill style={{backgroundColor: 'black'}}>
      {scenes.map((s, i) => {
        const len = Math.round(s.seconds * fps); const from = start; start += len;
        return <Sequence key={i} from={from} durationInFrames={len}><SceneView s={s} frames={len} table={table} /></Sequence>;
      })}
      {title ? (
        <div style={{position: 'absolute', top: 110, left: 40, right: 40, textAlign: 'center', opacity: tOut,
          transform: `scale(${tIn})`}}>
          <span style={{fontFamily: FONT, fontWeight: 900, fontSize: 58, color: 'white', background: '#ff2d95', whiteSpace: 'nowrap',
            padding: '14px 30px', borderRadius: 20, boxShadow: '0 0 30px #ff2d95', boxDecorationBreak: 'clone'}}>{title}</span>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
