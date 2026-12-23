declare module 'gifenc' {
  export function GIFEncoder(options?: { auto?: boolean }): { writeFrame(index: Uint8Array, width: number, height: number, options?: { palette?: number[][]; delay?: number; transparent?: boolean; repeat?: number }): void; finish(): void; bytes(): Uint8Array };
  export function quantize(rgba: Uint8Array | Uint8ClampedArray, colors: number, options?: Record<string, unknown>): number[][];
  export function applyPalette(rgba: Uint8Array | Uint8ClampedArray, palette: number[][], format?: string): Uint8Array;
}
