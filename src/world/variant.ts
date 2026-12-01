import type { Tune } from '../config/tune';
import { applyMeadowVariants } from '../dev/meadow-variants';

/**
 * The meadow switches, all on by default. look=classic turns them all off together (and the grass
 * back to cards), look=meadow all on; each one can still be set on its own: that wins.
 */
export const MEADOW = ['sun', 'lens', 'flowers', 'green', 'rocks'] as const;

/**
 * "thick=off, other=1" -> { thick: 'off', other: '1' }. look=meadow also reads as every switch
 * of MEADOW set to 'on', and look=classic as every one set to 'off' and grass=cards, unless that
 * switch is given its own setting.
 */
export function parseVariants(search: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name) out[name] = setting;
    }
  }
  if (out.look === 'meadow') for (const name of MEADOW) out[name] ??= 'on';
  if (out.look === 'classic') {
    for (const name of MEADOW) out[name] ??= 'off';
    out.grass ??= 'cards';
  }
  return out;
}

/**
 * Looks that can be switched from the address bar, for comparing two versions side by side:
 *   ?variant=look=classic the look before the meadow: every switch below off, the card grass, the first hint's line as it was
 *   ?variant=thick=off   the grass painted flat on the soil (sheet.thickness 0)
 *   ?variant=thick=on    sheets of paper with an edge, a side and a shadow (sheet.thickness 1)
 *   ?variant=grass=paint the flat painted grass instead of the blade grass (grass.kind; also =shell, =tufts, =cards, =blades)
 *   ?variant=cut=mow     cut by mowing a band instead of drawing a closed loop (cut.mode; also =loop)
 *   ?variant=look=soft   the second colour grade: softer soil, quieter grass grades, aubergine sheep faces (look.kind; also =now)
 *   ?variant=sun=off     no clear sun: no long shadows, no cloud shadows, grass one colour in sun and shade (sun.on; also =on)
 *   ?variant=lens=off    the farther camera without the tilt-shift blur and the vignette (lens.on; also =on)
 *   ?variant=flowers=off, green=off, rocks=off   see src/dev/meadow-variants.ts
 *   ?variant=sheep=v1    the first sheep: a wool body of many small bumps, a small dark head (sheepLook2.on off; =v2 is the default)
 *   ?variant=hand=old    a held sheep follows the hand on the old softer spring (grab.snappy off; =new is the default)
 *   ?variant=roll=v5     a flung sheep tumbles as in the fifth version: a ball that slips, twisting straight onto its feet (grab.throwGrip, throwGetUp and flingSkid off)
 *   ?variant=fling=skid6 the sixth version: sitting on its rump, its front comes down only once it has stopped
 *   ?variant=fling=skid5 the fifth version: pressed much deeper as it lands, and the rump brake waits and gets up slowly
 *   ?variant=fling=skid4 the face brake and the rump brake as in the fourth version: a short slide, getting up as they stop
 *   ?variant=fling=skid3 a thrown sheep as in the third version: light in the air (it falls slowly, with a little way up), let go more slowly
 *   ?variant=fling=skid2 a thrown sheep as in the second version: lighter, landing at the speed it flew, gliding out of its slide, tumbling like a braked wheel
 *   ?variant=fling=skid1 the face brake and the getting up after a tumble as they were first made
 *   ?variant=fling=roll  a sheep flung along its own length tumbles head over heels (grab.flingSkid 0; =skid is the default: it lands on its face and brakes with it)
 *   ?variant=tap=toss    a click on a sheep throws it up as before (grab.tapPat 0; =pat is the default: a click pats its head and does not pick it up)
 *   ?variant=head=old    a held sheep's head, ears and legs go with its body as one piece, and shaken with no wool it shakes its head (grab.headLag 0; =new is the default)
 *   ?variant=stand=shake a thrown sheep shakes itself a little once it is on its feet again, as before (grab.rollWobble 0.7; the default: it does not)
 *   ?variant=lambhop=quick a walking lamb hops on the old timing: as often as before, each hop short at its slower pace (level1.lambHopLong / lambHopAir 1)
 *   ?variant=lambhop=pause the old quick hop in the air, then a longer rest on its feet before the next (level1.lambHopAir 1)
 *   ?variant=drop=shake  a sheep put down out of the hand wobbles once as it is pleased, as before (sheepMotion.dropShake 0.5; the default: no wobble)
 *   ?variant=hold=big    a held sheep stays bigger for as long as it is in the hand (grab.holdBounce 1; the default: one small bounce as it is picked up, then its own size)
 *   ?variant=tilt=old    a held sheep swings on the old pendulum, not with its speed (grab.tiltFollow 0); =wide tilts up to 1.05 (grab.tiltMax)
 *   ?variant=feel=prev   the held sheep as in the first version: stiffer follow, a quick small tilt, no growing or stretching
 *   ?variant=feel=v4     the fourth version: grows to 1.22 picked up, rights itself quicker, falls then rolls a separate turn
 *   ?variant=feel=v3     the third version: softer follow with no speed cap, quicker righting, no carrying on or rolling when let go
 *   ?variant=feel=v2     the second version's tilt: in the sheep's own axes, gain 0.09, up to 1.05 rad
 *   ?variant=wool=old    wool a shake takes off pops out round the sheep as before, not thrown the way it swung (wool.shakeFling off)
 *   ?variant=look=meadow all of the meadow switches on at once (MEADOW; the default now)
 */
export function applyVariants(tune: Tune, search: string): void {
  const v = parseVariants(search);
  if (v.thick === 'off') tune.set('sheet.thickness', 0);
  else if (v.thick === 'on') tune.set('sheet.thickness', 1);
  if (v.grass === 'paint' || v.grass === 'tufts' || v.grass === 'shell' || v.grass === 'cards' || v.grass === 'blades') tune.set('grass.kind', v.grass);
  if (v.cut === 'loop' || v.cut === 'mow') tune.set('cut.mode', v.cut);
  if (v.look === 'now' || v.look === 'soft') tune.set('look.kind', v.look);
  // look=classic: the first hint's line as it was, the player's own line (guide.demoWidth / demoRim).
  if (v.look === 'classic') {
    tune.set('guide.demoWidth', 1);
    tune.set('guide.demoRim', tune.get('cut.overRim'));
  }
  if (v.sun === 'on' || v.sun === 'off') tune.set('sun.on', v.sun === 'on');
  if (v.lens === 'on' || v.lens === 'off') tune.set('lens.on', v.lens === 'on');
  if (v.sheep === 'v2' || v.sheep === 'v1') tune.set('sheepLook2.on', v.sheep === 'v2');
  if (v.hand === 'old' || v.hand === 'new') tune.set('grab.snappy', v.hand === 'new');
  if (v.head === 'old' || v.head === 'new') tune.set('grab.headLag', v.head === 'new' ? 1 : 0);
  if (v.tap === 'pat' || v.tap === 'toss') tune.set('grab.tapPat', v.tap === 'pat' ? 1 : 0);
  if (v.fling === 'skid' || v.fling === 'roll') tune.set('grab.flingSkid', v.fling === 'skid' ? 1 : 0);
  // fling=skid6 (and the versions before it): sitting, its front comes down only once it has stopped.
  if (v.fling === 'skid6' || v.fling === 'skid5' || v.fling === 'skid4' || v.fling === 'skid3' || v.fling === 'skid2' || v.fling === 'skid1' || v.roll === 'v5') tune.set('grab.skidSitDrop', 0);
  // fling=skid5 (and the versions before it): pressed deep as it lands (the presses pile up), and
  // sitting on its rump it waits and gets up as slowly as on its face.
  if (v.fling === 'skid5' || v.fling === 'skid4' || v.fling === 'skid3' || v.fling === 'skid2' || v.fling === 'skid1' || v.roll === 'v5') {
    tune.set('grab.throwPressCap', 0);
    tune.set('grab.throwJolt', 1);
    tune.set('grab.skidHitSquash', 0.22);
    tune.set('grab.throwHitSquash', 0.36);
    tune.set('grab.skidSitHold', 0.3);
    tune.set('grab.skidSitRise', 7);
  }
  // fling=skid4 (and the versions before it): the two brakes get up as they stop. Pressed deeper
  // as they land, a shorter slide, the end in the air coming down with the speed, up at once.
  if (v.fling === 'skid4' || v.fling === 'skid3' || v.fling === 'skid2' || v.fling === 'skid1' || v.roll === 'v5') {
    tune.set('grab.skidStay', 0);
    tune.set('grab.skidGrip', 0.35);
    tune.set('grab.skidHitSquash', 0.36);
    tune.set('grab.skidFollowFrom', 0.6);
    tune.set('grab.skidHold', 0);
    tune.set('grab.skidBowTime', 0.08);
    tune.set('grab.skidBow', 0.22);
  }
  // fling=skid3 (and the versions before it): light. It falls slowly, with a little way up and the
  // air slowing it, comes up off the ground more, and is let go more slowly.
  if (v.fling === 'skid3' || v.fling === 'skid2' || v.fling === 'skid1' || v.roll === 'v5') {
    tune.set('grab.throwGravity', 26);
    tune.set('grab.throwUp', 0.2);
    tune.set('grab.throwDrag', 0.25);
    tune.set('grab.skidBounce', 0.2);
    tune.set('grab.throwBounce', 0.35);
    tune.set('grab.throwCarry', 0.13);
    tune.set('grab.throwMost', 7);
    tune.set('grab.throwHitSquash', 0.24);
    tune.set('grab.skidHitSquash', 0.24);
    tune.set('grab.throwHang', 0);
    tune.set('grab.skidGrip', 0.45);
    tune.set('grab.throwRoll', 5);
  }
  // fling=skid2 (and the versions before it): no weight to it. It falls with grab.gravity, lands at
  // the speed it flew, glides out the last of its slide, and tumbles like a wheel with a brake on.
  if (v.fling === 'skid2' || v.fling === 'skid1' || v.roll === 'v5') {
    tune.set('grab.throwGravity', tune.get('grab.gravity'));
    tune.set('grab.throwDrag', 0);
    tune.set('grab.throwHitGrip', 0);
    tune.set('grab.skidGrip', 0);
    tune.set('grab.skidBounce', 0);
    tune.set('grab.skidBumpEvery', 0);
    tune.set('grab.skidTail', 0.3);
    tune.set('grab.throwHeave', 0);
    tune.set('grab.throwHitLoss', 0);
  }
  // fling=skid1: the first version of the face brake (a dead stop, the rear held up after it, face
  // dragging behind when flung tail first) and of getting up after a tumble (lying, a kick, over at once).
  if (v.fling === 'skid1') {
    tune.set('grab.flingSkid', 1);
    tune.set('grab.skidFollow', 0);
    tune.set('grab.skidTail', 0);
    tune.set('grab.skidFriction', 14);
    tune.set('grab.skidHold', 0.22);
    tune.set('grab.skidBowTime', 0.26);
    tune.set('grab.skidSit', 0);
    tune.set('grab.throwRight', 0);
    tune.set('grab.rollWobble', 0.7);
  }
  // roll=v5: the throw of the fifth version (a ball that slips, straight onto its feet, head over heels along its length too).
  if (v.roll === 'v5') {
    tune.set('grab.flingSkid', 0);
    tune.set('grab.throwGrip', 0);
    tune.set('grab.throwGetUp', 0);
    tune.set('grab.throwRight', 0);
    tune.set('grab.rollWobble', 0.7);
  }
  if (v.hold === 'big') tune.set('grab.holdBounce', 1);
  if (v.drop === 'shake') tune.set('sheepMotion.dropShake', 0.5);
  if (v.lambhop === 'quick') {
    tune.set('level1.lambHopLong', 1);
    tune.set('level1.lambHopAir', 1);
  } else if (v.lambhop === 'pause') tune.set('level1.lambHopAir', 1);
  if (v.stand === 'shake') tune.set('grab.rollWobble', 0.7);
  if (v.tilt === 'old') tune.set('grab.tiltFollow', 0);
  if (v.tilt === 'wide') tune.set('grab.tiltMax', 1.05);
  // feel=v2: the tilt of the second version (lean in its own axes, big and quick).
  // feel=v4: the fourth version's pick-up size, righting, and its fall then separate roll.
  if (v.feel === 'v4') {
    tune.set('grab.holdSize', 1.22);
    tune.set('grab.tiltOut', 40);
    tune.set('grab.tiltOutDamping', 0.7);
    tune.set('grab.tiltBack', 10);
    tune.set('grab.tiltBackDamping', 0.4);
    tune.set('grab.throwOn', 0);
  }
  // feel=v3: the third version's follow (softer, no speed cap) and quicker righting.
  if (v.feel === 'v3') {
    tune.set('grab.throwOn', 0);
    tune.set('grab.holdSize', 1.22);
    tune.set('grab.tiltOut', 40);
    tune.set('grab.tiltOutDamping', 0.7);
    tune.set('grab.handFollow', 36);
    tune.set('grab.handFollowDamping', 0.42);
    tune.set('grab.handMaxSpeed', 1000);
    tune.set('grab.tiltBack', 16);
    tune.set('grab.tiltBackDamping', 0.4);
    tune.set('grab.tiltFlip', 0);
    tune.set('grab.flingCarry', 0);
    tune.set('grab.rollFrom', 1000);
  }
  if (v.feel === 'v2') {
    tune.set('grab.tiltFollow', 2);
    tune.set('grab.tiltGain', 0.09);
    tune.set('grab.tiltMax', 1.05);
    tune.set('grab.tiltOut', 30);
    tune.set('grab.tiltOutDamping', 0.5);
  }
  // feel=prev: the hand as it was in the first version (stiffer follow, quick small tilt, no growing).
  if (v.feel === 'prev') {
    tune.set('grab.handFollow', 42.5);
    tune.set('grab.handFollowDamping', 0.59);
    tune.set('grab.liftFollow', tune.get('grab.follow'));
    tune.set('grab.liftDamping', tune.get('grab.followDamping'));
    tune.set('grab.tiltFollow', 1);
    tune.set('grab.tiltGain', 0.0375);
    tune.set('grab.tiltMax', 0.55);
    tune.set('grab.holdBounce', 0);
    tune.set('grab.holdStretch', 0);
  }
  if (v.wool === 'old' || v.wool === 'new') tune.set('wool.shakeFling', v.wool === 'new');
  // flowers, green and rocks (look=meadow included: parseVariants has filled them in).
  applyMeadowVariants(tune, search);
}
