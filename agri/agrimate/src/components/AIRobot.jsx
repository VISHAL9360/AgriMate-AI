import AgriBot3D from './ui3d/AgriBot3D';

export default function AIRobot({ size = 96, state = 'idle' }) {
  return <AgriBot3D size={size} state={state} />;
}
