import React from 'react';
import {AbsoluteFill, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

export type Scene = {image: string; seconds: number; caption?: string; color?: string;
  count?: number; item?: string; digit?: string};

// Режим счёта: большая цифра + N карточек с предметом, появляются по одной под счёт
const CountBoard: React.FC<{scene: Scene; frames: number}> = ({scene, frames}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const n = scene.count || 0;
  const start = 1.4 * fps;                        // после «Цифра N!»
  const step = Math.min(0.62 * fps, (frames - start - 1.5 * fps) / Math.max(n, 1));
  const cols = n <= 5 ? n : Math.ceil(n / 2);
  const card = n <= 3 ? 300 : n <= 5 ? 230 : 190;
  const dPop = spring({frame: f - 4, fps, config: {damping: 9}});
  return (
    <AbsoluteFill style={{flexDirection: 'row', alignItems: 'center', padding: '0 80px 120px 80px'}}>
      <div style={{width: 520, textAlign: 'center', fontSize: 420, fontWeight: 900, lineHeight: 1,
        fontFamily: 'DejaVu Sans, Arial, sans-serif', color: scene.color || '#ffd60a',
        WebkitTextStroke: '10px white', textShadow: '0 12px 40px rgba(0,0,0,0.6)',
        transform: `scale(${dPop})`}}>{scene.digit}</div>
      <div style={{flex: 1, display: 'grid', gridTemplateColumns: `repeat(${cols}, ${card}px)`, gap: 28,
        justifyContent: 'center'}}>
        {Array.from({length: n}).map((_, k) => {
          const s = spring({frame: f - start - k * step, fps, config: {damping: 10, mass: 0.6}});
          return (
            <div key={k} style={{width: card, height: card, borderRadius: 36, background: 'white',
              boxShadow: '0 10px 30px rgba(0,0,0,0.35)', overflow: 'hidden', position: 'relative',
              transform: `scale(${s}) rotate(${(1 - s) * -20}deg)`}}>
              <Img src={staticFile(scene.item!)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
              <div style={{position: 'absolute', top: 8, left: 14, fontSize: card * 0.2, fontWeight: 900,
                fontFamily: 'DejaVu Sans, Arial, sans-serif', color: scene.color || '#333',
                WebkitTextStroke: '2px white'}}>{k + 1}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
export type SlideshowProps = {scenes: Scene[]; title?: string};

const FADE = 15; // кадров на кроссфейд

const SceneView: React.FC<{scene: Scene; index: number; frames: number}> = ({scene, index, frames}) => {
  const f = useCurrentFrame();
  const t = f / frames;
  // чередуем направления движения камеры
  const dir = index % 4;
  const scale = dir % 2 === 0 ? 1.0 + 0.15 * t : 1.15 - 0.15 * t;
  const x = (dir < 2 ? -1 : 1) * 40 * (t - 0.5);
  const y = (dir === 1 || dir === 2 ? 1 : -1) * 20 * (t - 0.5);
  const opacity = interpolate(f, [0, FADE, frames - FADE, frames], [0, 1, 1, index === -1 ? 0 : 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const capIn = interpolate(f, [FADE, FADE + 12], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{opacity, backgroundColor: 'black'}}>
      <Img src={staticFile(scene.image)} style={{
        width: '100%', height: '100%', objectFit: 'cover',
        transform: `scale(${scale}) translate(${x}px, ${y}px)`,
      }} />
      <AbsoluteFill style={{background: scene.count ? 'rgba(0,0,0,0.35)' : 'linear-gradient(transparent 60%, rgba(0,0,0,0.75))'}} />
      {scene.count ? <CountBoard scene={scene} frames={frames} /> : null}
      {scene.caption ? (
        <div style={{
          position: 'absolute', bottom: 80, left: 120, right: 120, textAlign: 'center',
          color: scene.color || 'white', fontSize: 64, fontWeight: 800,
          WebkitTextStroke: scene.color && scene.color !== 'white' ? '2px white' : undefined, fontFamily: 'DejaVu Sans, Arial, sans-serif',
          textShadow: '0 4px 16px rgba(0,0,0,0.9)', opacity: capIn,
          transform: `translateY(${(1 - capIn) * 30}px)`,
        }}>{scene.caption}</div>
      ) : null}
    </AbsoluteFill>
  );
};

export const Slideshow: React.FC<SlideshowProps> = ({scenes, title}) => {
  const {fps} = useVideoConfig();
  const frame = useCurrentFrame();
  let start = 0;
  const titleOpacity = interpolate(frame, [0, 10, 60, 80], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{backgroundColor: 'black'}}>
      {scenes.map((s, i) => {
        const len = Math.round(s.seconds * fps);
        const from = Math.max(0, start - (i > 0 ? FADE : 0));
        const dur = len + (i > 0 ? FADE : 0);
        start += len;
        return (
          <Sequence key={i} from={from} durationInFrames={dur}>
            <SceneView scene={s} index={i} frames={dur} />
          </Sequence>
        );
      })}
      {title ? (
        <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', opacity: titleOpacity}}>
          <div style={{color: 'white', fontSize: 96, fontWeight: 800, fontFamily: 'DejaVu Sans, Arial, sans-serif',
            textShadow: '0 6px 24px rgba(0,0,0,0.9)', textAlign: 'center', padding: 80}}>{title}</div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
