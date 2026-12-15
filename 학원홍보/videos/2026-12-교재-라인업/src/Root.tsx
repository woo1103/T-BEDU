import React from 'react';
import { Composition } from 'remotion';
import { Lineup, TOTAL } from './Lineup';
import { LineupEN, TOTAL_EN } from './LineupEN';

export const Root: React.FC = () => (
  <>
    <Composition id="Lineup" component={Lineup} durationInFrames={TOTAL} fps={30} width={1080} height={1920} />
    <Composition id="LineupEN" component={LineupEN} durationInFrames={TOTAL_EN} fps={30} width={1080} height={1920} />
  </>
);
