import React from 'react';
import {Composition} from 'remotion';
import {Slideshow, SlideshowProps} from './Slideshow';

const FPS = 30;
const defaults: SlideshowProps = {scenes: [], title: ''};

export const RemotionRoot: React.FC = () => (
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
);
