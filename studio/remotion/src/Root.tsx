import React from 'react';
import {Composition} from 'remotion';
import {Slideshow, SlideshowProps} from './Slideshow';
import {Animated, AnimProps} from './Animated';
import {Flip, FlipProps} from './Flip';

const FPS = 30;
const defaults: SlideshowProps = {scenes: [], title: ''};

export const RemotionRoot: React.FC = () => (
  <>
  <Composition
    id="Slideshow"
    component={Slideshow}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={FPS * 5}
    defaultProps={defaults}
    calculateMetadata={({props}) => ({
      durationInFrames: Math.max(
        FPS,
        Math.round(props.scenes.reduce((s, sc) => s + sc.seconds, 0) * FPS)
      ),
    })}
  />

  <Composition
    id="Animated"
    component={Animated}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={FPS * 5}
    defaultProps={{scenes: [], actor: ''} as AnimProps}
    calculateMetadata={({props}) => ({
      durationInFrames: Math.max(FPS, Math.round(props.scenes.reduce((s, sc) => s + sc.seconds, 0) * FPS)),
    })}
  />
  <Composition
    id="Flip"
    component={Flip}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={FPS * 5}
    defaultProps={{scenes: []} as FlipProps}
    calculateMetadata={({props}) => ({
      durationInFrames: Math.max(FPS, Math.round(props.scenes.reduce((s, sc) => s + sc.seconds, 0) * FPS)),
    })}
  />
  </>
);
