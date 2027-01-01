import { Animated, Easing } from 'react-native';
import { timeOfDay, type Reaction } from './behavior';
import { poseValues } from './Puppet';
import type { Rig } from './rigs';

// TimingAnimation precomputes every frame. Keep out-of-range values seen on
// ARM translation from inflating the frame count or the next idle timer.
function motionSample(): number {
  const value = Math.random();
  return value >= 0 && value < 1 ? value : 0.5;
}

function frames(value: Animated.Value, ...steps: [target: number, duration: number][]) {
  return Animated.sequence(steps.map(([toValue, duration]) => Animated.timing(value, {
    toValue, duration, useNativeDriver: true, isInteraction: false, easing: Easing.inOut(Easing.sin),
  })));
}

export function createMotion(rig: Rig) {
  const pose = poseValues();
  const { breath, blink, nod, ear, stretch, lead, follow } = pose;
  let expression: Animated.CompositeAnimation | undefined;
  let breathing: Animated.CompositeAnimation | undefined;
  let alarm: ReturnType<typeof setTimeout>;
  const period = () => timeOfDay(new Date().getHours());

  function play(action: Reaction | 'idle') {
    if (action === 'idle' && expression) return;
    expression?.stop();
    const cuddle = action === 'hold' || action === 'stroke';
    const excited = action === 'again' || action === 'goal' || action === 'budget';
    const sleepy = period() === 'night';
    const speed = rig.tempo * (sleepy && !excited ? 1.25 : 1);
    const idle = action === 'idle';
    const tilt = idle ? (motionSample() - 0.4) * 0.85 : action === 'hold' ? -0.68 : excited ? 1 : 0.76;
    const pause = action === 'hold' ? 720 : cuddle ? 420 : idle && sleepy ? 240 : 60;
    const reach = idle ? motionSample() * (sleepy ? 0.32 : 0.62) : cuddle ? 0.78 : 1;
    const rebound = excited ? 1 : idle ? 0 : 0.32;
    const hold = cuddle ? pause : excited ? 85 : 195;
    // The wings beat in unison. Paws alternate and the loose scarf trails its owner.
    const lag = rig.lag;
    const animation = Animated.parallel([
      frames(stretch, [-0.48 * reach, 115 * speed], [reach, 210 * speed],
        [reach * 0.57, hold * speed], [-0.14 * reach, 300 * speed], [0, 205 * speed]),
      frames(lead, [0, 95 * speed], [reach, 235 * speed], [reach * 0.85, hold * speed],
        [reach * 0.15, 225 * speed], [reach * rebound, 150 * speed], [0, 310 * speed]),
      frames(follow, [0, (95 + lag) * speed], [reach, 240 * speed], [reach * 0.85, hold * speed],
        [reach * 0.16, 195 * speed], [reach * rebound, 170 * speed], [0, 330 * speed]),
      frames(blink, [1, 65 * speed], [1, pause * speed], [0, 120 * speed]),
      frames(nod, [-tilt * 0.23, 95 * speed], [tilt, 205 * speed],
        [tilt * 0.88, (cuddle ? pause : 160) * speed], [0, 365 * speed]),
      frames(ear, [0, 115 * speed], [idle ? 0.46 : 1, 140 * speed],
        [-0.28, 165 * speed], [excited ? 0.86 : 0.12, 145 * speed], [0, 290 * speed]),
    ]);
    expression = animation;
    animation.start(() => {
      if (expression === animation) expression = undefined;
    });
  }

  function idle() {
    const speed = period() === 'night' ? 1.28 : period() === 'morning' ? 0.85 : 1;
    const cycle = rig.tempo * speed * (1250 + motionSample() * 415);
    breathing = frames(breath, [0.76 + motionSample() * 0.24, cycle], [0, cycle * 1.28]);
    breathing.start(({ finished }) => { if (finished) idle(); });
  }

  function schedule(first = false) {
    const delay = first ? 1350 : 2100 + motionSample() * 3900;
    alarm = setTimeout(() => {
      play('idle');
      schedule();
    }, delay * rig.tempo);
  }

  return {
    pose,
    play,
    start() {
      idle();
      schedule(true);
      return () => {
        clearTimeout(alarm);
        breathing?.stop();
        expression?.stop();
        expression = undefined;
        for (const value of Object.values(pose)) value.setValue(0);
      };
    },
  };
}
