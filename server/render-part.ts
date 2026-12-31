import { Headless } from './headless.ts';

/**
 * One of several that draw a film together. It opens the film once and then draws whatever stretch it is given, without sound.
 * See `Headless.render`.
 */
const h = await Headless.open(process.argv[2]);
process.on('message', (m: { from: number; to: number; out: string; height: number }) => {
  h.stretch(m.out, m.height, m, (done) => process.send!({ done })).then(() => process.send!({ ended: m.from }), (e: Error) => process.send!({ failed: e.message }));
});
process.on('disconnect', () => process.exit(0));
process.send!({ ready: true });
