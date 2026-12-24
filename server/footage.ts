import { spawn, type ChildProcess } from 'node:child_process';

interface Sheet { getContext(kind: '2d'): { createImageData(w: number, h: number): { data: Uint8ClampedArray }; putImageData(d: unknown, x: number, y: number): void } }

/** A video read by ffmpeg one picture at a time, so that a long shot never has to fit in memory. */
export class Footage {
  readonly width: number; readonly height: number; readonly seconds: number;
  readonly picture: Sheet;
  private file: string;
  private reader: { process: ChildProcess; pictures: AsyncGenerator<Buffer>; next: number; fps: number } | null = null;
  private constructor(file: string, size: { width: number; height: number; seconds: number }, sheet: Sheet) { this.file = file; this.width = size.width; this.height = size.height; this.seconds = size.seconds; this.picture = sheet; }

  static async open(file: string, sheet: (w: number, h: number) => unknown): Promise<Footage> {
    // One decoded picture tells the size as it will be shown, whatever rotation the file asks for.
    const about = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation:format=duration', '-of', 'json', file]));
    const v = about.streams?.[0]; if (!v) throw new Error('there is no picture in this video');
    const turned = (v.side_data_list ?? []).some((d: { rotation?: number }) => Math.abs(d.rotation ?? 0) % 180 === 90), width = turned ? v.height : v.width, height = turned ? v.width : v.height;
    return new Footage(file, { width, height, seconds: Number(about.format?.duration) || 0 }, sheet(width, height) as Sheet);
  }

  /** Put the picture shown at `seconds` on the sheet. Going forward is quick; going back starts reading again. */
  async seek(seconds: number, fps: number) {
    const want = Math.max(0, Math.round(seconds * fps));
    if (!this.reader || this.reader.fps !== fps || want < this.reader.next - 1 || want > this.reader.next + 2 * fps) this.start(want, fps);
    const r = this.reader!; let last: Buffer | null = null;
    while (r.next <= want) { const { value, done } = await r.pictures.next(); if (done) { r.next = want + 1; break; } last = value; r.next++; }
    if (!last) return; // The same picture again, or the end of the video, whose last picture stays.
    const ctx = this.picture.getContext('2d'), data = ctx.createImageData(this.width, this.height); data.data.set(last); ctx.putImageData(data, 0, 0);
  }
  private start(at: number, fps: number) {
    this.close();
    const process = spawn('ffmpeg', ['-loglevel', 'error', '-ss', String(at / fps), '-i', this.file, '-an', '-r', String(fps), '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'] });
    process.on('error', () => {});
    this.reader = { process, pictures: frames(process, this.width * this.height * 4), next: at, fps };
  }
  /** SIGKILL, because an ffmpeg that waits for someone to read its next picture does not hear a polite request. */
  close() { this.reader?.process.stdout?.destroy(); this.reader?.process.kill('SIGKILL'); this.reader = null; }
}
export async function* frames(process: ChildProcess, size: number): AsyncGenerator<Buffer> {
  let parts: Buffer[] = [], have = 0;
  for await (const part of process.stdout! as AsyncIterable<Buffer>) {
    parts.push(part); have += part.length;
    if (have < size) continue;
    let all = Buffer.concat(parts, have);
    for (; all.length >= size; all = all.subarray(size)) yield all.subarray(0, size);
    parts = [all]; have = all.length;
  }
}
export function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] }); let text = '';
    p.on('error', () => reject(new Error('ffmpeg is needed to read a video, and it is not installed.'))); p.stdout.on('data', (d) => { text += d; });
    p.on('close', (code) => (code ? reject(new Error('the video could not be read')) : resolve(text)));
  });
}
